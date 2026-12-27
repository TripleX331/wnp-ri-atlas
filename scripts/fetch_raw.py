#!/usr/bin/env python3
"""Download raw inputs used by scripts/build_tracks.py and scripts/build_basemap.py.

Raw inputs are intentionally not tracked in Git (see .gitignore). Run this once
before regenerating data:

    python scripts/fetch_raw.py

Files:
  * IBTrACS v04r01 WP points shapefile zip (NOAA NCEI, ~15.8 MB)
  * Natural Earth 1:50m land + admin-0 countries GeoJSON (v5.1.2, pinned)
"""
from __future__ import annotations
import argparse
import hashlib
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"

# Pinned Natural Earth v5.1.2 via jsDelivr (same files used for basemap.json).
FILES = [
    {
        "name": "IBTrACS.WP.points.zip",
        "url": "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/shapefile/IBTrACS.WP.list.v04r01.points.zip",
        "sha256": "e45812e13e141c3d0815ea320e3da3b2da11b2abad2eebcd9fb2eb99855e081e",
        "strict_hash": False,  # NOAA may refresh v04r01 files in place; warn instead of failing.
        "note": "IBTrACS v04r01 WP points (observed file timestamp 2026-12-24).",
    },
    {
        "name": "ne_50m_land.geojson",
        "url": "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_50m_land.geojson",
        "sha256": "e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b",
        "strict_hash": True,
        "note": "Natural Earth 1:50m land (public domain).",
    },
    {
        "name": "ne_50m_admin_0_countries.geojson",
        "url": "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_50m_admin_0_countries.geojson",
        "sha256": "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb",
        "strict_hash": True,
        "note": "Natural Earth 1:50m admin-0 countries (public domain).",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, dest: Path, expected_size: int | None = None, attempts: int = 4) -> None:
    tmp = dest.with_suffix(dest.suffix + ".part")
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            print(f"  GET {url} (attempt {attempt}/{attempts})")
            req = urllib.request.Request(url, headers={"User-Agent": "RI-ATLAS-data-fetch/1.0"})
            with urllib.request.urlopen(req, timeout=90) as resp, tmp.open("wb") as out:
                total = 0
                while True:
                    chunk = resp.read(512 * 1024)
                    if not chunk:
                        break
                    out.write(chunk)
                    total += len(chunk)
                    if expected_size:
                        pct = min(100, total * 100 // expected_size)
                        sys.stdout.write(f"\r    {total / 1048576:6.1f} / {expected_size / 1048576:.1f} MB ({pct:3d}%)")
                        sys.stdout.flush()
            print()
            tmp.replace(dest)
            return
        except Exception as exc:  # network hiccup: retry with backoff
            last_error = exc
            print(f"  WARN attempt {attempt} failed: {exc}")
            if tmp.exists():
                tmp.unlink()
            time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {url}: {last_error}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--force", action="store_true", help="Re-download even when a valid cached file exists.")
    ap.add_argument("--allow-changed-ibtracs", action="store_true", help="Accept an IBTrACS zip whose SHA-256 differs from the recorded 2026-12-24 file.")
    args = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    sizes = {
        "IBTrACS.WP.points.zip": 15_830_112,
        "ne_50m_land.geojson": 1_636_166,
        "ne_50m_admin_0_countries.geojson": 3_083_490,
    }
    failed = False
    for meta in FILES:
        dest = RAW / meta["name"]
        expected = meta["sha256"].lower()
        if dest.exists() and not args.force:
            actual = sha256_file(dest)
            if actual == expected:
                print(f"[OK] cached  {meta["name"]}  ({dest.stat().st_size:,} bytes, SHA-256 verified)")
                continue
            if not meta["strict_hash"]:
                print(f"[WARN] cached {meta["name"]} has a different SHA-256 ({actual[:16]}…); keeping existing file.")
                continue
            print(f"[WARN] cached {meta["name"]} hash mismatch; re-downloading.")
        try:
            download(meta["url"], dest, sizes.get(meta["name"]))
        except Exception as exc:
            print(f"[ERROR] {meta["name"]}: {exc}")
            failed = True
            continue
        actual = sha256_file(dest)
        if actual == expected:
            print(f"[OK] {meta["name"]}  ({dest.stat().st_size:,} bytes, SHA-256 verified)")
        elif meta["strict_hash"] or not args.allow_changed_ibtracs:
            print(f"[WARN] {meta["name"]} SHA-256 differs from the pinned/recorded file.")
            print(f"       expected {expected}")
            print(f"       actual   {actual}")
            if meta["name"] == "IBTrACS.WP.points.zip":
                print("       NOAA may have refreshed the v04r01 file; pass --allow-changed-ibtracs to use it (results may differ slightly).")
            dest.unlink()
            failed = True
        else:
            print(f"[WARN] using {meta["name"]} with changed SHA-256 (allowed).")
    if failed:
        raise SystemExit(1)
    print("\nRaw inputs are ready under data/raw/. Next: python scripts/build_tracks.py && python scripts/build_basemap.py")


if __name__ == "__main__":
    main()