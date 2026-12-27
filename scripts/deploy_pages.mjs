#!/usr/bin/env node
/**
 * Publish the built dist/ directory to the gh-pages branch of the current origin.
 *
 * Usage:
 *   pnpm build
 *   pnpm deploy:pages
 *
 * Requires a configured git remote "origin" and push access. The script never
 * touches the working tree or main branch; it builds a temporary orphan commit.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
if (!fs.existsSync(path.join(dist, "index.html"))) {
  console.error("dist/index.html not found. Run `pnpm build` first.");
  process.exit(1);
}

const git = (args, opts = {}) => execFileSync("git", args, { cwd: root, encoding: "utf8", ...opts }).trim();
let remote;
try {
  remote = git(["remote", "get-url", "origin"]);
} catch {
  console.error("No git remote `origin` configured. Create the GitHub repository and add a remote first.");
  process.exit(1);
}
let name = "";
let email = "";
let proxy = "";
try { name = git(["config", "user.name"]); } catch {}
try { email = git(["config", "user.email"]); } catch {}
try { proxy = git(["config", "--get", "http.proxy"]); } catch {}
if (!name || !email) {
  name = name || "github-pages";
  email = email || "github-pages@users.noreply.github.com";
}
const stamp = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ri-atlas-pages-"));
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: name,
  GIT_AUTHOR_EMAIL: email,
  GIT_COMMITTER_NAME: name,
  GIT_COMMITTER_EMAIL: email,
  ...(proxy ? { HTTP_PROXY: proxy, HTTPS_PROXY: proxy, http_proxy: proxy, https_proxy: proxy } : {}),
};
try {
  console.log("Copying dist/ to a clean temporary directory…");
  fs.cpSync(dist, tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, ".nojekyll"), "");
  const run = (args) => execFileSync("git", args, { cwd: tmp, stdio: "inherit", env });
  run(["init", "-q", "-b", "gh-pages"]);
  run(["add", "-A"]);
  run(["commit", "-q", "-m", "Deploy static site " + stamp]);
  run(["remote", "add", "origin", remote]);
  console.log("Pushing dist/ to origin gh-pages…");
  run(["push", "--force", "-q", "origin", "gh-pages"]);
  console.log("Published to gh-pages (" + stamp + ").");
  console.log("Enable GitHub Pages once with source = gh-pages / (root) if it is not already enabled.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
