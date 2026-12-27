import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const PORT = 5199;
const BASE = "http://127.0.0.1:" + PORT;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error("No Chrome/Edge browser found. Set CHROME_PATH.");

const server = spawn(process.execPath, ["scripts/serve.mjs"], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d.toString()));
server.stderr.on("data", (d) => (serverLog += d.toString()));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE + "/");
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Static server did not start: " + serverLog);
}

let browser;
let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log("  PASS  " + name);
  } catch (err) {
    console.error("  FAIL  " + name);
    throw err;
  }
}

const errors = [];
function watch(page) {
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console: " + msg.text()); });
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
}

try {
  await waitForServer();
  browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  watch(page);

  await page.goto(BASE + "/#/overview", { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1100);
  const count = async () => (await page.locator(".filter-result__main strong").innerText()).trim();

  await check("overview: 582 RI events, 582 markers, fonts loaded", async () => {
    assert.equal(await page.locator("h1").first().innerText().then((s) => s.replace(/\s+/g, "")), "西北太平洋台风快速增强事件查询工具");
    assert.equal(await count(), "582");
    assert.equal(await page.locator(".map-markers > g[transform]").count(), 582);
    assert.equal(await page.locator(".export-btn__count").innerText(), "582");
    assert.equal(await page.evaluate(() => document.fonts.check("700 32px \"Noto Serif SC\"")), true);
    assert.equal(await page.locator(".kpi__value").first().innerText().then((s) => s.replace(/\s+/g, " ").trim()), "582 次");
  });

  await check("map: hover RI marker, click to select, open dossier, Esc closes", async () => {
    await page.evaluate(() => document.querySelector(".map-surface").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(450);
    const target = await page.evaluate(() => {
      const s = document.querySelector(".map-surface").getBoundingClientRect();
      const list = Array.from(document.querySelectorAll(".map-markers > g[transform]")).map((el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }).filter((p) => p.x > s.x + 220 && p.x < s.x + s.width - 90 && p.y > s.y + 120 && p.y < s.y + s.height - 90);
      return list[Math.floor(list.length / 2)];
    });
    await page.mouse.move(target.x, target.y);
    await page.waitForTimeout(350);
    const tip = (await page.locator(".map-tip").innerText()).replace(/\n/g, " ");
    assert.match(tip, /RI EVENT/);
    assert.match(tip, /风速/);
    assert.match(tip, /增幅/);
    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(450);
    assert.equal(await page.locator(".map-selected").count(), 1);
    await page.locator(".map-selected__cta").click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator(".event-drawer").count(), 1);
    assert.match(await page.locator(".event-drawer").innerText(), /事件档案/);
    assert.match(await page.locator(".event-drawer").innerText(), /海表温度/);
    assert.ok((await page.locator(".profile-wrap circle").count()) >= 2);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    assert.equal(await page.locator(".event-drawer").count(), 0);
    await page.locator(".map-selected__close").click();
    await page.waitForTimeout(250);
    assert.equal(await page.locator(".map-selected").count(), 0);
  });

  await check("map: track point hover, density layer, zoom and reset", async () => {
    const point = await page.evaluate(() => {
      for (const path of Array.from(document.querySelectorAll(".track--bg")).slice(0, 100)) {
        const nums = (path.getAttribute("d") || "").split(/[^0-9.\-]+/).filter(Boolean).map(Number);
        const m = path.getScreenCTM(); if (!m) continue;
        for (let i = 0; i + 1 < nums.length; i += 2) {
          const x = m.a * nums[i] + m.c * nums[i + 1] + m.e; const y = m.b * nums[i] + m.d * nums[i + 1] + m.f;
          if (x > 650 && x < 1310 && y > 260 && y < 720) return { x, y };
        }
      }
      return null;
    });
    assert.ok(point, "track vertex candidate found");
    await page.mouse.move(point.x, point.y);
    await page.waitForTimeout(250);
    let gotPoint = false;
    if (await page.locator(".map-tip--point").count()) gotPoint = true;
    if (!gotPoint) {
      // try a few more vertices if the first one sits under an RI marker / overlay
      const points = await page.evaluate(() => {
        const out = [];
        for (const path of Array.from(document.querySelectorAll(".track--bg")).slice(0, 80)) {
          const nums = (path.getAttribute("d") || "").split(/[^0-9.\-]+/).filter(Boolean).map(Number);
          const m = path.getScreenCTM(); if (!m) continue;
          for (let i = 0; i + 1 < nums.length; i += 2) {
            const x = m.a * nums[i] + m.c * nums[i + 1] + m.e; const y = m.b * nums[i] + m.d * nums[i + 1] + m.f;
            if (x > 650 && x < 1310 && y > 260 && y < 720) out.push({ x, y });
          }
        }
        return out.filter((_, i) => i % 7 === 0).slice(0, 60);
      });
      for (const p of points) {
        await page.mouse.move(p.x, p.y);
        await page.waitForTimeout(90);
        if (await page.locator(".map-tip--point").count()) { gotPoint = true; break; }
      }
    }
    assert.ok(gotPoint, "path vertex hover shows TRACK POINT tooltip");
    assert.match((await page.locator(".map-tip--point").innerText()).replace(/\n/g, " "), /位置/);
    await page.mouse.move(10, 10);
    await page.locator(".segmented__btn", { hasText: "密度" }).click();
    await page.waitForTimeout(450);
    assert.ok((await page.locator(".map-svg rect[rx=\"1.6\"]").count()) > 50);
    assert.match(await page.locator(".map-legend").innerText(), /RI 事件密度/);
    const cell = await page.evaluate(() => { const els = Array.from(document.querySelectorAll(".map-svg rect[rx=\"1.6\"]")); const el = els[Math.floor(els.length * 0.65)]; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.move(cell.x, cell.y);
    await page.waitForTimeout(350);
    assert.match((await page.locator(".map-tip").innerText()).replace(/\n/g, " "), /RI DENSITY/);
    await page.mouse.move(10, 10);
    await page.locator(".segmented__btn", { hasText: "路径" }).click();
    await page.waitForTimeout(300);
    await page.locator(".map-zoom button[aria-label=\"放大地图\"]").click();
    await page.waitForTimeout(350);
    assert.match(await page.locator(".map-svg > g[clip-path] > g[transform]").getAttribute("transform"), /scale\(1\.45\)/);
    await page.locator(".map-zoom button[aria-label=\"重置地图视图\"]").click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".map-svg > g[clip-path] > g[transform]").getAttribute("transform"), "translate(0 0) scale(1)");
  });

  await check("filters: threshold, search, CSV export, reset, SID lookup", async () => {
    await page.locator(".preset-pill", { hasText: "40" }).click();
    await page.waitForTimeout(350);
    assert.equal(await count(), "352");
    await page.locator(".filter-reset").click();
    await page.waitForTimeout(400);
    await page.locator("#storm-search-input").fill("hagibis");
    await page.waitForTimeout(350);
    const opt = page.locator(".storm-option", { hasText: "2019" }).first();
    await opt.click();
    await page.waitForTimeout(550);
    assert.equal(await count(), "1");
    assert.match(await page.locator("#storm-search-input").inputValue(), /HAGIBIS/);
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".export-btn").click()]);
    const csv = fs.readFileSync(await download.path(), "utf8");
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /24h增幅_kt/);
    assert.match(lines[1], /HAGIBIS,2019278N16165,2019/);
    assert.equal(download.suggestedFilename(), "WNP_RI_events_1980-2025_thr30kt.csv");
    await page.locator(".storm-search__clear").click();
    await page.waitForTimeout(350);
    await page.locator(".filter-reset").click();
    await page.waitForTimeout(400);
    assert.equal(await count(), "582");
    await page.locator("#storm-search-input").fill("2013306N07162");
    await page.waitForTimeout(350);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    assert.match(await page.locator("#storm-search-input").inputValue(), /HAIYAN/);
    assert.equal(await count(), "1");
    await page.locator(".filter-reset").click();
    await page.waitForTimeout(400);
  });

  await check("events page: sort, paginate, open dossier", async () => {
    await page.locator(".side-nav__item", { hasText: "事件明细" }).click();
    await page.waitForTimeout(800);
    assert.equal(await page.locator(".event-row").count(), 10);
    await page.locator(".sort-btn", { hasText: "24 h 增幅" }).click();
    await page.waitForTimeout(300);
    assert.match(await page.locator(".event-row").first().innerText(), /\+100/);
    await page.locator(".page-btn", { hasText: /^2$/ }).click();
    await page.waitForTimeout(300);
    assert.match(await page.locator(".pagination__info").innerText(), /第 11–20 条/);
    await page.locator(".event-row").first().click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator(".event-drawer").count(), 1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".event-drawer").count(), 0);
  });

  await check("stats page: four charts render and annual hover works", async () => {
    await page.locator(".side-nav__item", { hasText: "统计分析" }).click();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".annual-card .bar-col").count(), 46);
    assert.equal(await page.locator(".monthly-card .bar-col").count(), 12);
    assert.ok((await page.locator(".spatial-map rect[rx=\"1.4\"]").count()) > 30);
    assert.ok((await page.locator(".sankey-flows path").count()) > 5);
    const bar = await page.locator(".annual-card .bar-col.is-peak").boundingBox();
    await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height * 0.5);
    await page.waitForTimeout(300);
    assert.match((await page.locator(".chart-tip").innerText()).replace(/\n/g, " "), /2015 年/);
    await page.mouse.move(10, 10);
  });

  await check("compare page: RI vs non-RI metrics, env insight, chart hover", async () => {
    await page.locator(".side-nav__item", { hasText: "RI 对比" }).click();
    await page.waitForTimeout(1100);
    assert.match(await page.locator(".compare-share-card__value").innerText(), /8\.0%/);
    assert.match((await page.locator(".env-insight").innerText()).replace(/\n/g, " "), /SST 偏高 0\.5/);
    const bar = await page.locator(".initial-rate-card .bar-col.is-peak").boundingBox();
    await page.locator(".initial-rate-card").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    const bar2 = await page.locator(".initial-rate-card .bar-col.is-peak").boundingBox();
    await page.mouse.move(bar2.x + bar2.width / 2, bar2.y + bar2.height * 0.5);
    await page.waitForTimeout(300);
    assert.match((await page.locator(".chart-tip").innerText()).replace(/\n/g, " "), /60–69 kt/);
    await page.mouse.move(10, 10);
  });

  await check("method page: data ledger and published docs links resolve", async () => {
    await page.locator(".side-nav__item", { hasText: "数据方法" }).click();
    await page.waitForTimeout(800);
    assert.match(await page.locator(".method-ledger").innerText(), /54,516/);
    const hrefs = await page.locator(".repro-links a").evaluateAll((els) => els.map((el) => el.getAttribute("href")));
    assert.equal(hrefs.length, 3);
    for (const href of hrefs) {
      const res = await page.request.get(BASE + "/" + href.replace(/^\.\//, ""));
      assert.equal(res.status(), 200, href);
    }
  });

  await context.close();

  await check("mobile: no overflow, drawer nav, event cards, filters usable", async () => {
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const mp = await mctx.newPage();
    watch(mp);
    await mp.goto(BASE + "/#/overview", { waitUntil: "networkidle", timeout: 60000 });
    await mp.waitForTimeout(1000);
    const metrics = async () => mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    assert.deepEqual(await metrics(), { sw: 390, iw: 390 });
    assert.equal(await mp.locator(".topbar__menu").isVisible(), true);
    await mp.locator(".topbar__menu").click();
    await mp.waitForTimeout(450);
    assert.match(await mp.locator(".sidebar").getAttribute("class"), /is-open/);
    await mp.locator(".side-nav__item", { hasText: "事件明细" }).click();
    await mp.waitForTimeout(800);
    assert.deepEqual(await metrics(), { sw: 390, iw: 390 });
    assert.equal(await mp.locator(".event-mobile-card").count(), 10);
    assert.equal(await mp.locator(".event-table").isVisible(), false);
    await mp.locator(".event-mobile-card").first().click();
    await mp.waitForTimeout(450);
    assert.equal(await mp.locator(".event-drawer").count(), 1);
    await mp.keyboard.press("Escape");
    await mp.waitForTimeout(300);
    await mp.locator(".topbar__menu").click();
    await mp.waitForTimeout(400);
    await mp.locator(".side-nav__item", { hasText: "统计分析" }).click();
    await mp.waitForTimeout(900);
    assert.deepEqual(await metrics(), { sw: 390, iw: 390 });
    await mp.locator(".topbar__menu").click();
    await mp.waitForTimeout(400);
    await mp.locator(".side-nav__item", { hasText: "RI 对比" }).click();
    await mp.waitForTimeout(900);
    assert.deepEqual(await metrics(), { sw: 390, iw: 390 });
    await mp.locator(".topbar__menu").click();
    await mp.waitForTimeout(400);
    await mp.locator(".side-nav__item", { hasText: "数据方法" }).click();
    await mp.waitForTimeout(900);
    assert.deepEqual(await metrics(), { sw: 390, iw: 390 });
    await mctx.close();
  });

  assert.deepEqual(errors, [], "browser console/page errors: " + errors.join(" | "));
  console.log("\nAll " + passed + " checks passed with no browser errors.");
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
