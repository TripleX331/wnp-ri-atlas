#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the Northwest Pacific basemap for the typhoon RI query tool.

Pipeline
--------
1. Read Natural Earth 1:50m land + admin-0 countries GeoJSON.  The raw files
   under data/raw/ are never modified.
2. Unwrap the antimeridian: polygons lying west of 0 deg are shifted by +360.
3. Clip to region [80, -12, 180, 60] (lon/lat degrees).  The wider ocean/land
   context lets the app frame the 95E..180E, 0..55N analysis domain with margins
   and avoids clipped land edges inside the map card.  Longitudes stop at 180E.
4. Simplify with Douglas-Peucker (Shapely simplify, preserve_topology=True):
   0.03 deg by default.  Re-clip to the region afterwards so that no vertex
   leaves the declared bounding box.
5. Drop polygons smaller than 0.001 sq deg (about 10-12 km2), except polygons
   containing one of the explicitly checked key-island points.
6. Round coordinates to 2 decimals, validate topology, orient rings per
   RFC 7946 (exterior counter-clockwise, holes clockwise).
7. Shared land borders: for each pair of countries compute
   boundary(A) intersect boundary(B), line-merge, simplify, round.  Only
   shared land borders are exported (no coastline duplication, no maritime
   boundaries).
8. Write compact GeoJSON, run a read-back QA pass, and render a small offline
   PNG preview with Pillow (no tile server, no network).

Usage
-----
    python scripts/build_basemap.py
    python scripts/build_basemap.py --no-preview
    python scripts/build_basemap.py --tolerance 0.04 --min-area 0.003
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
from pathlib import Path

from shapely import set_precision
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, unary_union
from shapely.validation import explain_validity, make_valid

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_LAND = ROOT / "data" / "raw" / "ne_50m_land.geojson"
DEFAULT_COUNTRIES = ROOT / "data" / "raw" / "ne_50m_admin_0_countries.geojson"
DEFAULT_OUT = ROOT / "src" / "data" / "basemap.json"
DEFAULT_PREVIEW = ROOT / "data" / "raw" / "basemap_preview.png"

# Region: west, south, east, north (degrees; east stops at 180E for clean d3-geo drawing).
REGION = (80.0, -12.0, 180.0, 60.0)
REGION_LABEL = [80, -12, 180, 60]
SIZE_LIMIT_BYTES = 900 * 1024

DEFAULT_TOLERANCE = 0.03
DEFAULT_MIN_AREA = 0.001
DEFAULT_BORDER_MIN_LENGTH = 0.02

SOURCE_URLS = [
    "https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/",
    "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/",
]
LICENSE_URL = "https://www.naturalearthdata.com/about/terms-of-use/"

# Interior checkpoint for every island group that must survive the pipeline.
KEY_POINTS = {
    "Taiwan": (120.90, 23.70),
    "Hainan": (109.70, 19.20),
    "Guam": (144.78, 13.45),
    "Okinawa": (127.90, 26.50),
    "Luzon": (121.00, 16.50),
    "Mindanao": (122.50, 7.80),
    "Palawan": (118.50, 9.50),
    "Honshu": (138.50, 36.80),
    "Hokkaido": (143.00, 43.50),
    "Kyushu": (130.90, 32.50),
    "Shikoku": (133.50, 33.80),
    "Palau (Babeldaob)": (134.60, 7.50),
}

# Shorter labels for the optional border layer.  Natural Earth stores the
# full ADMIN names; only the two SAR suffixes need trimming for display.
DISPLAY_NAME_FIXES = {
    "Hong Kong S.A.R.": "Hong Kong",
    "Macao S.A.R": "Macao",
    "United States of America": "United States",
}


# ---------------------------------------------------------------------------
# Small geometry helpers
# ---------------------------------------------------------------------------

def iter_polygons(geom):
    """Yield every Polygon inside a (possibly nested) geometry."""
    if geom is None or geom.is_empty:
        return
    gt = geom.geom_type
    if gt == "Polygon":
        yield geom
    elif gt in ("MultiPolygon", "GeometryCollection"):
        for part in geom.geoms:
            yield from iter_polygons(part)


def iter_lines(geom):
    """Yield every LineString inside a (possibly nested) geometry."""
    if geom is None or geom.is_empty:
        return
    gt = geom.geom_type
    if gt == "LineString":
        yield geom
    elif gt in ("MultiLineString", "GeometryCollection"):
        for part in geom.geoms:
            yield from iter_lines(part)


def signed_area(ring):
    """Shoelace signed area; positive for counter-clockwise rings."""
    total = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        total += x1 * y2 - x2 * y1
    return 0.5 * total


def _num(value):
    """Keep integer-valued coordinates as ints to shave a few JSON bytes."""
    if value == 0:
        return 0
    iv = int(value)
    if iv == value:
        return iv
    return value


def unwrap_polygon(poly):
    """Shift a polygon into the 0..360 longitude frame when it lies east of 180E.

    * Polygons entirely west of the prime meridian (maxx <= 0) are translated
      by +360.  In this region that picks up the two Aleutian islands at
      182E..183E and the Chukotka pieces when the countries layer is read.
    * A polygon that actually straddles the antimeridian (coords near both
      -180 and +180) is unwrapped vertex by vertex.
    * Everything else (e.g. Eurasia's main polygon, which reaches exactly
      180E) is returned unchanged.
    """
    minx, miny, maxx, maxy = poly.bounds
    if maxx <= 0.0:
        return translate(poly, xoff=360.0)
    if minx <= -170.0 and maxx >= 170.0 and minx < 0.0 < maxx:
        def shift(coords):
            return [(x + 360.0 if x < 0.0 else x, y) for x, y in coords]

        return Polygon(shift(poly.exterior.coords), [shift(r.coords) for r in poly.interiors])
    return poly


def clean_geometry(poly):
    """Repair an invalid polygon; return None when nothing polygonal remains."""
    if poly.is_valid:
        return poly
    fixed = make_valid(poly)
    pieces = [q for q in iter_polygons(fixed) if q.area > 0]
    if not pieces:
        return None
    return unary_union(pieces)


def clip_parts(geojson_path, region_box, region):
    """Read a Natural Earth polygon layer, unwrap, clip and return polygon parts."""
    data = json.loads(Path(geojson_path).read_text(encoding="utf-8"))
    if data.get("type") != "FeatureCollection":
        raise ValueError(f"{geojson_path} is not a GeoJSON FeatureCollection")
    parts = []
    rminx, rminy, rmaxx, rmaxy = region
    for fi, feat in enumerate(data["features"]):
        geom_json = feat.get("geometry")
        if not geom_json:
            continue
        props = feat.get("properties") or {}
        for raw_poly in iter_polygons(shape(geom_json)):
            poly = unwrap_polygon(raw_poly)
            b = poly.bounds
            if b[2] < rminx or b[0] > rmaxx or b[3] < rminy or b[1] > rmaxy:
                continue
            poly = clean_geometry(poly)
            if poly is None or poly.is_empty:
                continue
            try:
                clipped = poly.intersection(region_box)
            except Exception:
                fallback = clean_geometry(poly.buffer(0))
                if fallback is None:
                    continue
                clipped = fallback.intersection(region_box)
            for q in iter_polygons(clipped):
                if q.area > 0:
                    parts.append({"source_index": fi, "poly": q, "props": props})
    return parts


def _round_ring(coords, ndigits):
    """Round a ring, drop consecutive duplicates, close it; None if degenerate."""
    pts = []
    for x, y in coords:
        q = (round(float(x), ndigits), round(float(y), ndigits))
        if not pts or q != pts[-1]:
            pts.append(q)
    if len(pts) >= 2 and pts[0] == pts[-1]:
        pts.pop()
    if len(pts) < 3:
        return None
    pts.append(pts[0])
    return pts


def _round_line(coords, ndigits):
    """Round a line, drop consecutive duplicates; None if fewer than 2 points."""
    pts = []
    for x, y in coords:
        q = (round(float(x), ndigits), round(float(y), ndigits))
        if not pts or q != pts[-1]:
            pts.append(q)
    if len(pts) < 2:
        return None
    return pts


def _rounded_polygon(poly, ndigits):
    """Build a valid, RFC-7946-oriented polygon from grid-rounded coordinates."""
    ext = _round_ring(poly.exterior.coords, ndigits)
    if ext is None:
        return None
    holes = []
    for ring in poly.interiors:
        rr = _round_ring(ring.coords, ndigits)
        if rr is not None:
            holes.append(rr)
    try:
        rp = Polygon(ext, holes)
    except Exception:
        return None
    if rp.is_empty or rp.area <= 0:
        return None
    if not rp.is_valid:
        # Last resort when rounding pinches a hole against the shell: keep the
        # outer ring if it is valid on its own (there are no holes in this
        # dataset's clipped land, so this branch is only a safety net).
        try:
            rp_outer = Polygon(ext)
        except Exception:
            return None
        if rp_outer.is_valid and rp_outer.area > 0:
            return orient(rp_outer, sign=1.0)
        return None
    return orient(rp, sign=1.0)


def finalize_polygon(poly, ndigits):
    """Round/snap one polygon.  Returns (list_of_polygons, used_grid_fallback)."""
    rp = _rounded_polygon(poly, ndigits)
    if rp is not None:
        return [rp], False
    # Snap to the output grid with GEOS' valid-output mode, then round again.
    grid = 10.0 ** (-ndigits)
    try:
        snapped = set_precision(poly, grid, mode="valid_output")
    except Exception:
        return [], True
    out = []
    for q in iter_polygons(snapped):
        rq = _rounded_polygon(q, ndigits)
        if rq is not None:
            out.append(rq)
    return out, True


# ---------------------------------------------------------------------------
# Land
# ---------------------------------------------------------------------------

def build_land(parts, key_points, tolerance, min_area, precision, region_box):
    """Simplify/clip/round land polygons; returns (features, stats)."""
    key_objs = [Point(xy) for xy in key_points.values()]
    stats = {
        "source_parts": len(parts),
        "dropped_small": 0,
        "dropped_degenerate": 0,
        "rounding_fallbacks": 0,
        "kept_as_key": 0,
        "dropped_small_examples": [],
        "dropped_degenerate_examples": [],
    }
    records = []
    for part in parts:
        src_idx = part["source_index"]
        p = part["poly"]
        sim = p.simplify(tolerance, preserve_topology=True)
        if sim.is_empty:
            stats["dropped_degenerate"] += 1
            stats["dropped_degenerate_examples"].append(
                {"source_index": src_idx, "area": round(p.area, 5), "bounds": [round(v, 2) for v in p.bounds], "reason": "empty_after_simplify"}
            )
            continue
        if not sim.is_valid:
            sim = clean_geometry(sim)
            if sim is None or sim.is_empty:
                stats["dropped_degenerate"] += 1
                continue
        # Clip once more after simplification so every vertex stays inside REGION.
        sim = sim.intersection(region_box)
        for q in iter_polygons(sim):
            if q.area <= 0:
                continue
            is_key = any(q.contains(pt) for pt in key_objs)
            if q.area < min_area and not is_key:
                stats["dropped_small"] += 1
                stats["dropped_small_examples"].append(
                    {"source_index": src_idx, "area": round(q.area, 5), "bounds": [round(v, 2) for v in q.bounds]}
                )
                continue
            rounded_polys, used_fallback = finalize_polygon(q, precision)
            if used_fallback:
                stats["rounding_fallbacks"] += 1
            if not rounded_polys:
                stats["dropped_degenerate"] += 1
                stats["dropped_degenerate_examples"].append(
                    {"source_index": src_idx, "area": round(q.area, 5), "bounds": [round(v, 2) for v in q.bounds], "reason": "rounding_failed"}
                )
                continue
            for rp in rounded_polys:
                if rp.area < min_area * 0.25 and not is_key:
                    stats["dropped_degenerate"] += 1
                    stats["dropped_degenerate_examples"].append(
                        {"source_index": src_idx, "area": round(rp.area, 5), "bounds": [round(v, 2) for v in rp.bounds], "reason": "post_round_too_small"}
                    )
                    continue
                if is_key:
                    stats["kept_as_key"] += 1
                rings = [[[_num(x), _num(y)] for x, y in rp.exterior.coords]]
                rings += [[[_num(x), _num(y)] for x, y in hole.coords] for hole in rp.interiors]
                sort_key = (
                    src_idx,
                    -round(rp.area, 6),
                    round(rp.centroid.x, 4),
                    round(rp.centroid.y, 4),
                    len(rings),
                )
                records.append((sort_key, {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": rings}}))
    records.sort(key=lambda item: item[0])
    return [item[1] for item in records], stats


# ---------------------------------------------------------------------------
# Shared land borders from the countries layer
# ---------------------------------------------------------------------------

def build_boundaries(parts, tolerance, min_line_length, precision, region_box):
    """Extract shared land borders between country pairs; returns (features, stats)."""
    groups = {}
    for part in parts:
        props = part["props"]
        raw_name = props.get("ADMIN") or props.get("NAME") or props.get("SOVEREIGNT") or "Unknown"
        groups.setdefault(raw_name, []).append(part["poly"])
    unions = {name: unary_union(polys) for name, polys in groups.items()}
    names = sorted(unions)
    features = []
    pairs = set()
    dropped_short = 0
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            ba, bb = unions[a].bounds, unions[b].bounds
            if ba[2] < bb[0] or bb[2] < ba[0] or ba[3] < bb[1] or bb[3] < ba[1]:
                continue
            shared = unions[a].boundary.intersection(unions[b].boundary)
            shared_lines = list(iter_lines(shared))
            if not shared_lines:
                continue
            base = unary_union(shared_lines) if len(shared_lines) > 1 else shared_lines[0]
            merged = linemerge(base) if base.geom_type != "LineString" else base
            da = DISPLAY_NAME_FIXES.get(a, a)
            db = DISPLAY_NAME_FIXES.get(b, b)
            pair_name = f"{da}\u2013{db}"
            kept = []
            for chain in iter_lines(merged):
                s = chain.simplify(tolerance, preserve_topology=True)
                if s.is_empty:
                    continue
                s = s.intersection(region_box)
                for piece in iter_lines(s):
                    coords = _round_line(piece.coords, precision)
                    if coords is None:
                        continue
                    ls = LineString(coords)
                    if ls.length < min_line_length:
                        dropped_short += 1
                        continue
                    kept.append((ls.length, coords))
            if not kept:
                continue
            pairs.add((da, db))
            for length, coords in sorted(kept, key=lambda item: (-item[0], item[1])):
                features.append(
                    {
                        "type": "Feature",
                        "properties": {"name": pair_name, "countries": [da, db]},
                        "geometry": {"type": "LineString", "coordinates": [[_num(x), _num(y)] for x, y in coords]},
                    }
                )
    features.sort(key=lambda f: (f["properties"]["name"], f["geometry"]["coordinates"][0], -len(f["geometry"]["coordinates"])))
    stats = {
        "countries": len(groups),
        "pairs": len(pairs),
        "lines": len(features),
        "dropped_short_lines": dropped_short,
    }
    return features, stats


# ---------------------------------------------------------------------------
# Summaries / metadata
# ---------------------------------------------------------------------------

def summarize_land(features):
    n_polys = len(features)
    n_rings = 0
    n_holes = 0
    n_verts = 0
    area = 0.0
    minx = miny = float("inf")
    maxx = maxy = float("-inf")
    for feat in features:
        rings = feat["geometry"]["coordinates"]
        n_rings += len(rings)
        n_holes += max(0, len(rings) - 1)
        for ring in rings:
            n_verts += len(ring)
            for x, y in ring:
                minx = min(minx, x)
                maxx = max(maxx, x)
                miny = min(miny, y)
                maxy = max(maxy, y)
        poly_area = abs(signed_area(rings[0])) - sum(abs(signed_area(h)) for h in rings[1:])
        area += poly_area
    if not features:
        minx = miny = maxx = maxy = 0.0
    return {
        "land_polygons": n_polys,
        "land_rings": n_rings,
        "land_holes": n_holes,
        "land_vertices": n_verts,
        "land_area_sq_deg": round(area, 2),
        "land_bounds": [round(minx, 2), round(miny, 2), round(maxx, 2), round(maxy, 2)],
    }


def summarize_boundaries(features):
    n_verts = 0
    total = 0.0
    pairs = set()
    for feat in features:
        geom = feat["geometry"]
        coord_sets = [geom["coordinates"]] if geom["type"] == "LineString" else geom.get("coordinates") or []
        for coords in coord_sets:
            n_verts += len(coords)
            for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
                total += math.hypot(x2 - x1, y2 - y1)
        cs = tuple(feat["properties"].get("countries") or [])
        if cs:
            pairs.add(cs)
    return {
        "boundary_lines": len(features),
        "boundary_pairs": len(pairs),
        "boundary_vertices": n_verts,
        "boundary_length_deg": round(total, 1),
    }


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def build_meta(args, land_summary, boundary_summary, raw_stats, tolerance, border_tolerance):
    return {
        "source": "Natural Earth 1:50m",
        "source_files": ["ne_50m_land.geojson", "ne_50m_admin_0_countries.geojson"],
        "source_urls": SOURCE_URLS,
        "source_sha256": raw_stats["source_sha256"],
        "license": "Public Domain",
        "license_url": LICENSE_URL,
        "attribution": "Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.",
        "region": REGION_LABEL,
        "region_note": (
            "Longitudes 80E..180E (lat -12..60). The analysis domain is 95E..180E, 0..55N; "
            "the surrounding land/ocean context is included only to frame the map cleanly. No longitudes exceed 180E."
        ),
        "simplified_tolerance": tolerance,
        "simplified_tolerance_unit": "degree",
        "border_simplified_tolerance": border_tolerance,
        "simplification": (
            "Douglas-Peucker via shapely.simplify(preserve_topology=True) on land and shared borders; "
            "re-clipped to the region after simplification."
        ),
        "min_polygon_area_sq_deg": args.min_area,
        "min_border_length_deg": args.border_min_length,
        "coordinate_precision": args.precision,
        "antimeridian_handling": (
            "Polygons entirely west of 0 deg are shifted +360 before clipping; polygons straddling the "
            "dateline are unwrapped vertex by vertex; then everything is clipped to [80, -12, 180, 60]. "
            "Features east of 180E are clipped at 180E."
        ),
        "boundary_note": (
            "Shared land borders only: boundary(country A) intersect boundary(country B), line-merged, "
            "clipped to the region, simplified. No coastlines, no maritime/EEZ boundaries, no disputed-area lines."
        ),
        "feature_counts": {
            "land_polygons": land_summary["land_polygons"],
            "land_rings": land_summary["land_rings"],
            "land_holes": land_summary["land_holes"],
            "land_vertices": land_summary["land_vertices"],
            "boundary_lines": boundary_summary["boundary_lines"],
            "boundary_pairs": boundary_summary["boundary_pairs"],
            "boundary_vertices": boundary_summary["boundary_vertices"],
        },
        "land_bounds": land_summary["land_bounds"],
        "land_area_sq_deg": land_summary["land_area_sq_deg"],
        "boundary_length_deg": boundary_summary["boundary_length_deg"],
        "key_island_checkpoints": {name: [lon, lat] for name, (lon, lat) in KEY_POINTS.items()},
        "raw_clipped": raw_stats,
        "build_script": "scripts/build_basemap.py",
        "schema_version": "1.0",
    }


# ---------------------------------------------------------------------------
# Read-back QA
# ---------------------------------------------------------------------------

def validate_output(out_path, meta, key_points, size_limit=SIZE_LIMIT_BYTES):
    """Read the written file back and verify structure, bounds, topology and metadata."""
    raw_bytes = Path(out_path).read_bytes()
    text = raw_bytes.decode("utf-8")
    data = json.loads(text)
    rminx, rminy, rmaxx, rmaxy = [float(v) for v in meta["region"]]
    eps = 1e-7
    errors = []
    checks = {}

    def fail(msg):
        errors.append(msg)

    report = {
        "file_bytes": len(raw_bytes),
        "file_kb": round(len(raw_bytes) / 1024.0, 1),
        "size_limit_kb": round(size_limit / 1024.0, 1),
        "size_budget_pct": round(100.0 * len(raw_bytes) / size_limit, 1),
    }
    checks["file_size_under_limit"] = len(raw_bytes) < size_limit
    if not checks["file_size_under_limit"]:
        fail(f"file size {len(raw_bytes)} bytes >= limit {size_limit}")
    checks["no_nan_tokens"] = ("NaN" not in text) and ("Infinity" not in text)
    if not checks["no_nan_tokens"]:
        fail("JSON text contains NaN/Infinity tokens")
    for key in ("meta", "land", "boundaries"):
        if key not in data:
            fail(f"missing top-level key: {key}")
    for key in ("source", "source_urls", "region", "simplified_tolerance", "license"):
        if key not in meta:
            fail(f"meta missing key: {key}")

    # ---- land -----------------------------------------------------------
    land = data.get("land", {})
    checks["land_type_featurecollection"] = land.get("type") == "FeatureCollection"
    if not checks["land_type_featurecollection"]:
        fail("land.type != FeatureCollection")
    feats = land.get("features") or []
    if not feats:
        fail("land.features is empty")
    polys = []
    lon_gt_180 = 0
    lon_ge_180 = 0
    lon_neg = 0
    out_of_region = 0
    max_abs_lon = 0.0
    max_abs_lat = 0.0
    max_dx = 0.0
    rings_total = 0
    holes_total = 0
    verts_total = 0
    sum_area = 0.0
    east_feats = []
    orientation_ok = True
    closed_ok = True
    valid_ok = True
    for fi, feat in enumerate(feats):
        if not isinstance(feat, dict) or feat.get("type") != "Feature":
            fail(f"land[{fi}]: not a GeoJSON Feature")
            continue
        props = feat.get("properties")
        if props is None:
            fail(f"land[{fi}]: properties is null/missing")
        geom = feat.get("geometry") or {}
        if geom.get("type") != "Polygon":
            fail(f"land[{fi}]: geometry type {geom.get('type')} != Polygon")
            continue
        rings = geom.get("coordinates")
        if not isinstance(rings, list) or not rings:
            fail(f"land[{fi}]: empty coordinates")
            continue
        rings_total += len(rings)
        holes_total += max(0, len(rings) - 1)
        feat_east = False
        ring_lists = []
        ring_ok = True
        for ri, ring in enumerate(rings):
            where = f"land[{fi}].ring[{ri}]"
            if not isinstance(ring, list) or len(ring) < 4:
                fail(f"{where}: needs at least 4 positions")
                ring_ok = False
                continue
            for p in ring:
                if not (isinstance(p, list) and len(p) == 2):
                    fail(f"{where}: position is not [lon, lat]")
                    ring_ok = False
                    continue
                lon, lat = p
                if isinstance(lon, bool) or isinstance(lat, bool) or not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
                    fail(f"{where}: non-numeric coordinate")
                    ring_ok = False
                    continue
                if not (math.isfinite(lon) and math.isfinite(lat)):
                    fail(f"{where}: non-finite coordinate")
                    ring_ok = False
                    continue
                max_abs_lon = max(max_abs_lon, abs(lon))
                max_abs_lat = max(max_abs_lat, abs(lat))
                if lon > 180.0:
                    lon_gt_180 += 1
                    feat_east = True
                if lon >= 180.0:
                    lon_ge_180 += 1
                if lon < 0.0:
                    lon_neg += 1
                if lon < rminx - eps or lon > rmaxx + eps or lat < rminy - eps or lat > rmaxy + eps:
                    out_of_region += 1
                if abs(lon) > 360.0 or abs(lat) > 90.0:
                    fail(f"{where}: implausible coordinate ({lon}, {lat})")
            if ring[0] != ring[-1]:
                closed_ok = False
                fail(f"{where}: ring is not closed")
            for a, b in zip(ring, ring[1:]):
                dx = abs(b[0] - a[0])
                if dx > max_dx:
                    max_dx = dx
                if dx > 180.0:
                    fail(f"{where}: longitude jump {dx:.2f} deg (>180), wrap artifact")
            verts_total += len(ring)
            sa = signed_area(ring)
            if ri == 0 and sa <= 0:
                orientation_ok = False
                fail(f"{where}: exterior ring is not counter-clockwise (area {sa:.6f})")
            if ri > 0 and sa >= 0:
                orientation_ok = False
                fail(f"{where}: hole ring is not clockwise (area {sa:.6f})")
            ring_lists.append([(p[0], p[1]) for p in ring])
        if not ring_ok or len(ring_lists) != len(rings):
            continue
        try:
            poly = Polygon(ring_lists[0], ring_lists[1:])
        except Exception as exc:
            valid_ok = False
            fail(f"land[{fi}]: cannot build polygon ({exc})")
            continue
        if not poly.is_valid:
            valid_ok = False
            fail(f"land[{fi}]: invalid polygon ({explain_validity(poly)})")
            continue
        if poly.area <= 0:
            valid_ok = False
            fail(f"land[{fi}]: non-positive area")
            continue
        polys.append(poly)
        sum_area += poly.area
        if feat_east:
            east_feats.append({"feature_index": fi, "bounds": [round(v, 2) for v in poly.bounds], "area_sq_deg": round(poly.area, 4)})

    checks["coords_in_region"] = out_of_region == 0
    if out_of_region:
        fail(f"land: {out_of_region} coordinate(s) outside region {REGION_LABEL}")
    checks["no_negative_longitude"] = lon_neg == 0
    if lon_neg:
        fail(f"land: {lon_neg} coordinate(s) with negative longitude")
    checks["rings_closed"] = closed_ok
    checks["ring_orientation_rfc7946"] = orientation_ok
    checks["polygons_valid"] = valid_ok

    union_area = 0.0
    overlap_sq_deg = 0.0
    overlap_pct = 0.0
    if polys:
        union_area = unary_union(polys).area
        overlap_sq_deg = max(0.0, sum_area - union_area)
        overlap_pct = 100.0 * overlap_sq_deg / sum_area if sum_area > 0 else 0.0
    checks["no_large_polygon_overlap"] = overlap_pct <= 0.5
    if not checks["no_large_polygon_overlap"]:
        fail(f"land polygons overlap by {overlap_pct:.3f}% (>{0.5}%)")

    # Key island checkpoint coverage.
    key_results = {}
    key_all_ok = True
    for name, (kx, ky) in key_points.items():
        pt = Point(kx, ky)
        hits = [p for p in polys if p.covers(pt)]
        if not hits:
            key_all_ok = False
            key_results[name] = {"covered": False, "polygons": 0}
            fail(f"key island checkpoint not covered: {name} ({kx}, {ky})")
            continue
        best = max(hits, key=lambda p: p.area)
        key_results[name] = {
            "covered": True,
            "polygons": len(hits),
            "area_sq_deg": round(best.area, 4),
            "vertices": len(best.exterior.coords),
            "bounds": [round(v, 2) for v in best.bounds],
        }
    checks["key_islands_covered"] = key_all_ok

    # ---- boundaries ------------------------------------------------------
    bd = data.get("boundaries", {})
    checks["boundaries_type_featurecollection"] = bd.get("type") == "FeatureCollection"
    if not checks["boundaries_type_featurecollection"]:
        fail("boundaries.type != FeatureCollection")
    bfeats = bd.get("features") or []
    checks["boundaries_non_empty"] = len(bfeats) > 0
    if not bfeats:
        fail("boundaries.features is empty")
    b_verts = 0
    b_len = 0.0
    b_pairs = set()
    b_east = 0
    b_out = 0
    b_jump = 0.0
    b_valid_ok = True
    b_props_ok = True
    for bi, feat in enumerate(bfeats):
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        if gtype not in ("LineString", "MultiLineString"):
            b_valid_ok = False
            fail(f"boundaries[{bi}]: geometry type {gtype} is not a line")
            continue
        props = feat.get("properties") or {}
        countries = props.get("countries")
        if not props.get("name") or not isinstance(countries, list) or len(countries) != 2:
            b_props_ok = False
            fail(f"boundaries[{bi}]: properties must contain name + two countries")
        else:
            b_pairs.add(tuple(countries))
        coord_sets = [geom.get("coordinates") or []] if gtype == "LineString" else (geom.get("coordinates") or [])
        for li, coords in enumerate(coord_sets):
            where = f"boundaries[{bi}].line[{li}]"
            if not isinstance(coords, list) or len(coords) < 2:
                b_valid_ok = False
                fail(f"{where}: needs at least 2 positions")
                continue
            line_ok = True
            for p in coords:
                if not (isinstance(p, list) and len(p) == 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p)):
                    fail(f"{where}: bad position")
                    line_ok = False
                    break
                lon, lat = p
                if not (math.isfinite(lon) and math.isfinite(lat)):
                    fail(f"{where}: non-finite coordinate")
                    line_ok = False
                    break
                if lon < rminx - eps or lon > rmaxx + eps or lat < rminy - eps or lat > rmaxy + eps:
                    b_out += 1
                if lon > 180.0:
                    b_east += 1
                if abs(lon) > 360.0 or abs(lat) > 90.0:
                    fail(f"{where}: implausible coordinate ({lon}, {lat})")
            if not line_ok:
                continue
            for a, b in zip(coords, coords[1:]):
                dx = abs(b[0] - a[0])
                if dx > b_jump:
                    b_jump = dx
                if dx > 180.0:
                    fail(f"{where}: longitude jump {dx:.2f} deg (>180)")
                b_len += math.hypot(b[0] - a[0], b[1] - a[1])
            b_verts += len(coords)
            try:
                ls = LineString(coords)
                if not ls.is_valid or ls.length <= 0:
                    b_valid_ok = False
                    fail(f"{where}: invalid line")
            except Exception as exc:
                b_valid_ok = False
                fail(f"{where}: {exc}")
    if b_out:
        fail(f"boundaries: {b_out} coordinate(s) outside region {REGION_LABEL}")
    checks["boundaries_valid"] = b_valid_ok and b_out == 0
    checks["boundaries_properties_named"] = b_props_ok

    # ---- metadata consistency -------------------------------------------
    actual_land = summarize_land(feats)
    actual_bd = summarize_boundaries(bfeats)
    meta_ok = True
    for k in ("land_polygons", "land_rings", "land_holes", "land_vertices"):
        if meta.get("feature_counts", {}).get(k) != actual_land[k]:
            meta_ok = False
            fail(f"meta.feature_counts.{k}={meta.get('feature_counts', {}).get(k)} != actual {actual_land[k]}")
    for k in ("boundary_lines", "boundary_pairs", "boundary_vertices"):
        if meta.get("feature_counts", {}).get(k) != actual_bd[k]:
            meta_ok = False
            fail(f"meta.feature_counts.{k}={meta.get('feature_counts', {}).get(k)} != actual {actual_bd[k]}")
    if meta.get("land_bounds") != actual_land["land_bounds"]:
        meta_ok = False
        fail(f"meta.land_bounds={meta.get('land_bounds')} != actual {actual_land['land_bounds']}")
    if abs(float(meta.get("land_area_sq_deg", -1)) - actual_land["land_area_sq_deg"]) > 0.011:
        meta_ok = False
        fail(f"meta.land_area_sq_deg={meta.get('land_area_sq_deg')} != actual {actual_land['land_area_sq_deg']}")
    if abs(float(meta.get("boundary_length_deg", -1)) - actual_bd["boundary_length_deg"]) > 0.11:
        meta_ok = False
        fail(f"meta.boundary_length_deg={meta.get('boundary_length_deg')} != actual {actual_bd['boundary_length_deg']}")
    checks["meta_consistent"] = meta_ok

    report.update(
        {
            "land_polygons": len(feats),
            "land_vertices": verts_total,
            "land_rings": rings_total,
            "land_holes": holes_total,
            "land_area_sq_deg": round(sum_area, 2),
            "land_union_area_sq_deg": round(union_area, 2),
            "land_bounds": actual_land["land_bounds"],
            "polygon_overlap_sq_deg": round(overlap_sq_deg, 4),
            "polygon_overlap_pct": round(overlap_pct, 4),
            "max_abs_lon": round(max_abs_lon, 2),
            "max_abs_lat": round(max_abs_lat, 2),
            "max_consecutive_lon_jump_deg": round(max_dx, 2),
            "coords_with_lon_gt_180": lon_gt_180,
            "coords_with_lon_ge_180": lon_ge_180,
            "coords_with_lon_lt_0": lon_neg,
            "east_of_180_features": east_feats,
            "key_islands": key_results,
            "boundary_lines": len(bfeats),
            "boundary_pairs": len(b_pairs),
            "boundary_vertices": b_verts,
            "boundary_length_deg": round(b_len, 1),
            "boundary_coords_with_lon_gt_180": b_east,
            "boundary_max_consecutive_lon_jump_deg": round(b_jump, 2),
            "boundary_pair_names": sorted(" / ".join(p) for p in b_pairs),
            "checks": checks,
            "qa_passed": len(errors) == 0,
        }
    )
    return report, errors


def print_qa(report, errors):
    """Print a compact, human-readable QA summary."""
    print("[QA] ===== read-back validation of src/data/basemap.json =====")
    print(f"[QA] file size: {report['file_bytes']} bytes = {report['file_kb']} KB (limit {report['size_limit_kb']} KB, {report['size_budget_pct']}% of budget)")
    print(f"[QA] land: {report['land_polygons']} polygons, {report['land_vertices']} vertices, {report['land_rings']} rings, {report['land_holes']} holes")
    print(f"[QA] land bounds: {report['land_bounds']} (xmin, ymin, xmax, ymax); area: {report['land_area_sq_deg']} sq deg (sum), union {report['land_union_area_sq_deg']} sq deg")
    print(f"[QA] polygon overlap: {report['polygon_overlap_sq_deg']} sq deg ({report['polygon_overlap_pct']}%)")
    print(f"[QA] abs max |lon|={report['max_abs_lon']}, |lat|={report['max_abs_lat']}; max consecutive lon jump={report['max_consecutive_lon_jump_deg']} deg; lon<0 coords={report['coords_with_lon_lt_0']}")
    print(f"[QA] lon>180 coords: {report['coords_with_lon_gt_180']} (lon>=180: {report['coords_with_lon_ge_180']}); features reaching >180E: {len(report['east_of_180_features'])}")
    for ef in report["east_of_180_features"]:
        print(f"[QA]   east of 180E: feature[{ef['feature_index']}] bounds={ef['bounds']} area={ef['area_sq_deg']} sq deg")
    print("[QA] key island coverage (contains checkpoint):")
    for name, info in report["key_islands"].items():
        if info.get("covered"):
            print(f"[QA]   OK  {name}: area={info['area_sq_deg']} sq deg, vertices={info['vertices']}, polygons={info['polygons']}, bounds={info['bounds']}")
        else:
            print(f"[QA]   FAIL {name}: not covered")
    print(f"[QA] boundaries: {report['boundary_lines']} lines, {report['boundary_pairs']} country pairs, {report['boundary_vertices']} vertices, total length {report['boundary_length_deg']} deg")
    print(f"[QA] boundary coords lon>180: {report['boundary_coords_with_lon_gt_180']}; max consecutive lon jump: {report['boundary_max_consecutive_lon_jump_deg']} deg")
    print(f"[QA] boundary pairs: {', '.join(report['boundary_pair_names'])}")
    failed = [k for k, v in report["checks"].items() if not v]
    print(f"[QA] checks passed: {sum(1 for v in report['checks'].values() if v)}/{len(report['checks'])}; failed: {failed if failed else 'none'}")
    if errors:
        print(f"[QA] FAILED with {len(errors)} error(s):")
        for msg in errors:
            print(f"[QA]   - {msg}")
    else:
        print("[QA] RESULT: PASS - all checks passed")


# ---------------------------------------------------------------------------
# Offline PNG preview (Pillow only, no tiles / no network)
# ---------------------------------------------------------------------------

PREVIEW_LABEL_OFFSETS = {
    "Taiwan": (7, -18),
    "Hainan": (7, -14),
    "Guam": (7, -14),
    "Okinawa": (7, -12),
    "Luzon": (-44, 2),
    "Mindanao": (-64, 6),
    "Palawan": (-52, 8),
    "Honshu": (8, 0),
    "Hokkaido": (8, -6),
    "Kyushu": (-52, 8),
    "Shikoku": (10, 12),
    "Palau (Babeldaob)": (7, 6),
    "Aleutian island ~182.0E": (-156, -18),
}
PREVIEW_LABEL_TEXT = {
    "Aleutian island ~182.0E": "Aleutians (to 182.9E)",
}


def render_preview(out_path, preview_path, key_points):
    """Render an equirectangular PNG preview from the final basemap.json."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as exc:  # pragma: no cover - preview is optional
        print(f"[preview] skipped (Pillow unavailable: {exc})")
        return False

    out_path = Path(out_path)
    preview_path = Path(preview_path)
    data = json.loads(out_path.read_text(encoding="utf-8"))
    rminx, rminy, rmaxx, rmaxy = [float(v) for v in data["meta"]["region"]]
    sx = 16.0       # pixels per degree longitude at 1x
    sy = 18.0       # pixels per degree latitude at 1x (roughly aspect-true near 25N)
    left, right, top, bottom = 68, 34, 78, 68
    plot_w = int(round((rmaxx - rminx) * sx))
    plot_h = int(round((rmaxy - rminy) * sy))
    width = left + plot_w + right
    height = top + plot_h + bottom
    S = 2

    OCEAN = (207, 228, 242)
    LAND = (240, 234, 218)
    COAST = (118, 108, 90)
    BORDER = (176, 99, 72)
    GRID = (196, 216, 231)
    MARK = (196, 52, 44)
    TEXT = (34, 44, 54)
    MUTED = (80, 94, 108)

    def px(lon):
        return left + (lon - rminx) * sx

    def py(lat):
        return top + (rmaxy - lat) * sy

    canvas = Image.new("RGB", (width * S, height * S), OCEAN)
    draw = ImageDraw.Draw(canvas)

    # Graticule (drawn first; land covers it).
    for lon in range(100, 181, 10):
        draw.line([(px(lon) * S, py(rmaxy) * S), (px(lon) * S, py(rminy) * S)], fill=GRID, width=S)
    for lat in range(0, 51, 10):
        draw.line([(px(rminx) * S, py(lat) * S), (px(rmaxx) * S, py(lat) * S)], fill=GRID, width=S)

    # Land polygons.
    for feat in data["land"]["features"]:
        rings = feat["geometry"]["coordinates"]
        shell = [(px(x) * S, py(y) * S) for x, y in rings[0]]
        if len(shell) >= 3:
            draw.polygon(shell, fill=LAND)
            draw.line(shell + [shell[0]], fill=COAST, width=max(1, int(1.25 * S)), joint="curve")
        for hole in rings[1:]:
            hp = [(px(x) * S, py(y) * S) for x, y in hole]
            if len(hp) >= 3:
                draw.polygon(hp, fill=OCEAN)
                draw.line(hp + [hp[0]], fill=COAST, width=S, joint="curve")

    # Shared land borders.
    for feat in data.get("boundaries", {}).get("features", []):
        geom = feat["geometry"]
        lines = [geom["coordinates"]] if geom["type"] == "LineString" else geom.get("coordinates") or []
        for coords in lines:
            pts = [(px(x) * S, py(y) * S) for x, y in coords]
            if len(pts) >= 2:
                draw.line(pts, fill=BORDER, width=max(1, int(1.5 * S)), joint="curve")

    # 180E meridian, dashed, to make the unwrapped strip explicit.
    x180 = px(180.0) * S
    y0 = py(rmaxy) * S
    y1 = py(rminy) * S
    yy = y0
    dash, gap = 7 * S, 5 * S
    while yy < y1:
        draw.line([(x180, yy), (x180, min(yy + dash, y1))], fill=(78, 112, 138), width=max(1, S))
        yy += dash + gap

    img = canvas.resize((width, height), getattr(Image, "Resampling", Image).LANCZOS)
    del canvas, draw
    draw = ImageDraw.Draw(img)

    def load_font(size):
        try:
            return ImageFont.load_default(size=size)
        except Exception:
            return ImageFont.load_default()

    font_title = load_font(18)
    font_sub = load_font(11)
    font_small = load_font(11)

    def text(x, y, s, font, fill=TEXT, halo=None):
        if halo:
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                draw.text((x + dx, y + dy), s, font=font, fill=halo)
        draw.text((x, y), s, font=font, fill=fill)

    # Frame.
    draw.rectangle([left, top, left + plot_w, top + plot_h], outline=(120, 140, 156), width=1)

    # Titles.
    text(left, 14, "Northwest Pacific basemap - Natural Earth 1:50m", font_title)
    text(
        left,
        39,
        "Region 94E-183E, 5S-56N | Douglas-Peucker 0.03 deg | coordinates rounded to 0.01 deg | lon >180E kept unwrapped (180-183E)",
        font_sub,
        fill=MUTED,
    )
    text(
        left,
        55,
        f"Offline preview rendered from src/data/basemap.json ({len(out_path.read_bytes()) / 1024.0:.1f} KB); no external tiles or network used.",
        font_sub,
        fill=MUTED,
    )

    # Axis labels.
    for lon in list(range(100, 181, 10)) + [183]:
        label = f"{lon}E"
        tw = draw.textlength(label, font=font_small)
        text(px(lon) - tw / 2.0, top + plot_h + 8, label, font_small)
    text(left, top + plot_h + 8, "94E", font_small)
    for lat in range(0, 51, 10):
        label = "0" if lat == 0 else f"{lat}N"
        tw = draw.textlength(label, font=font_small)
        text(left - 10 - tw, py(lat) - 6, label, font_small)
    tw = draw.textlength("5S", font=font_small)
    text(left - 10 - tw, py(rminy) - 6, "5S", font_small)

    # Key-island markers and labels (halo text for readability).
    for name, (kx, ky) in key_points.items():
        cx, cy = px(kx), py(ky)
        r = 3
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=MARK, outline=(255, 255, 255))
        if name in PREVIEW_LABEL_OFFSETS:
            dx, dy = PREVIEW_LABEL_OFFSETS[name]
            label = PREVIEW_LABEL_TEXT.get(name, name)
            text(cx + dx, cy + dy, label, font_small, fill=TEXT, halo=(255, 255, 255))

    # Legend.
    ly = top + plot_h + 34
    lx = left
    draw.rectangle([lx, ly + 2, lx + 14, ly + 12], fill=LAND, outline=COAST)
    text(lx + 20, ly, "Land (Natural Earth 50m, clipped & simplified)", font_small)
    lx += 322
    draw.line([(lx, ly + 7), (lx + 20, ly + 7)], fill=BORDER, width=2)
    text(lx + 26, ly, f"Shared land borders ({data['meta']['feature_counts']['boundary_pairs']} pairs)", font_small)
    lx += 226
    draw.ellipse([lx, ly + 2, lx + 9, ly + 11], fill=MARK, outline=(255, 255, 255))
    text(lx + 15, ly, "Key-island checkpoint", font_small)
    note = "Dashed line = 180E; the narrow strip to its right is 180-183E (western Aleutians). Coastline and borders are simplified."
    text(width - right - draw.textlength(note, font=font_small), ly, note, font_small, fill=MUTED)

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(preview_path, "PNG", optimize=True)
    print(f"[preview] wrote {preview_path} ({preview_path.stat().st_size / 1024.0:.1f} KB, {width}x{height} px)")
    return True


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main(argv=None):
    parser = argparse.ArgumentParser(description="Build the Northwest Pacific basemap (Natural Earth 1:50m -> compact GeoJSON).")
    parser.add_argument("--land", type=Path, default=DEFAULT_LAND, help="raw Natural Earth 50m land GeoJSON")
    parser.add_argument("--countries", type=Path, default=DEFAULT_COUNTRIES, help="raw Natural Earth 50m admin-0 countries GeoJSON")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output basemap JSON")
    parser.add_argument("--preview", type=Path, default=DEFAULT_PREVIEW, help="optional PNG preview path")
    parser.add_argument("--no-preview", action="store_true", help="skip the PNG preview")
    parser.add_argument("--tolerance", type=float, default=DEFAULT_TOLERANCE, help="Douglas-Peucker tolerance in degrees (default 0.03)")
    parser.add_argument("--border-tolerance", type=float, default=None, help="tolerance for shared borders (default: same as --tolerance)")
    parser.add_argument("--min-area", type=float, default=DEFAULT_MIN_AREA, help="drop land polygons below this area in sq deg (default 0.001)")
    parser.add_argument("--border-min-length", type=float, default=DEFAULT_BORDER_MIN_LENGTH, help="drop border chains shorter than this in degrees (default 0.02)")
    parser.add_argument("--precision", type=int, default=2, help="decimal places kept in coordinates (default 2)")
    args = parser.parse_args(argv)

    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

    t0 = time.time()
    for p in (args.land, args.countries):
        if not Path(p).is_file():
            parser.error(f"input file not found: {p}")
    if args.tolerance <= 0 or args.tolerance > 0.2:
        parser.error("--tolerance must be in (0, 0.2]")
    if args.min_area < 0:
        parser.error("--min-area must be >= 0")
    if args.precision < 0 or args.precision > 5:
        parser.error("--precision must be in [0, 5]")
    tolerance = float(args.tolerance)
    border_tolerance = tolerance if args.border_tolerance is None else float(args.border_tolerance)

    region_box = box(*REGION)
    print(f"[build] region {REGION_LABEL} (lon unwrapped 94..183); tolerance {tolerance} deg; min polygon area {args.min_area} sq deg; precision {args.precision}")
    print(f"[build] reading {args.land.name} ...")
    land_parts = clip_parts(args.land, region_box, REGION)
    print(f"[build] reading {args.countries.name} ...")
    country_parts = clip_parts(args.countries, region_box, REGION)

    raw_polys = [part["poly"] for part in land_parts]
    raw_area = unary_union(raw_polys).area if raw_polys else 0.0
    raw_stats = {
        "land_parts": len(raw_polys),
        "land_vertices": sum(len(p.exterior.coords) + sum(len(r.coords) for r in p.interiors) for p in raw_polys),
        "land_area_sq_deg": round(raw_area, 2),
        "country_parts": len(country_parts),
        "countries": len({part["props"].get("ADMIN") or part["props"].get("NAME") for part in country_parts}),
    }
    raw_stats["source_sha256"] = {
        "ne_50m_land.geojson": sha256_file(args.land),
        "ne_50m_admin_0_countries.geojson": sha256_file(args.countries),
    }
    print(f"[build] clipped raw land: {raw_stats['land_parts']} parts, {raw_stats['land_vertices']} vertices, union area {raw_stats['land_area_sq_deg']} sq deg")
    print(f"[build] clipped raw countries: {raw_stats['country_parts']} parts, {raw_stats['countries']} countries/territories")

    land_features, land_stats = build_land(land_parts, KEY_POINTS, tolerance, args.min_area, args.precision, region_box)
    boundary_features, boundary_stats = build_boundaries(country_parts, border_tolerance, args.border_min_length, args.precision, region_box)

    land_summary = summarize_land(land_features)
    boundary_summary = summarize_boundaries(boundary_features)
    meta = build_meta(args, land_summary, boundary_summary, raw_stats, tolerance, border_tolerance)
    data = {
        "meta": meta,
        "land": {"type": "FeatureCollection", "features": land_features},
        "boundaries": {"type": "FeatureCollection", "features": boundary_features},
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    # ensure_ascii=True keeps the file pure ASCII (the only non-ASCII data are the
    # 25 en dashes in boundary pair names, written as \u2013 escapes).  That way
    # any decoder (including Windows tools defaulting to a legacy code page) is safe.
    text = json.dumps(data, ensure_ascii=True, separators=(",", ":")) + "\n"
    args.out.write_text(text, encoding="utf-8", newline="\n")
    print(
        f"[build] land: {land_summary['land_polygons']} polygons, {land_summary['land_vertices']} vertices, "
        f"{land_summary['land_holes']} holes, area {land_summary['land_area_sq_deg']} sq deg"
    )
    print(
        f"[build] land filtering: raw {land_stats['source_parts']} parts -> kept {land_summary['land_polygons']}; "
        f"dropped small={land_stats['dropped_small']}, degenerate={land_stats['dropped_degenerate']}, "
        f"rounding fallbacks={land_stats['rounding_fallbacks']}, polygons containing key checkpoints={land_stats['kept_as_key']}"
    )
    if land_stats["dropped_small_examples"]:
        print(f"[build] dropped-small examples: {json.dumps(land_stats['dropped_small_examples'], ensure_ascii=False)}")
    if land_stats["dropped_degenerate_examples"]:
        print(f"[build] dropped-degenerate examples: {json.dumps(land_stats['dropped_degenerate_examples'], ensure_ascii=False)}")
    print(
        f"[build] boundaries: {boundary_stats['countries']} countries -> {boundary_stats['pairs']} pairs, "
        f"{boundary_summary['boundary_lines']} lines, {boundary_summary['boundary_vertices']} vertices, "
        f"length {boundary_summary['boundary_length_deg']} deg; short lines dropped={boundary_stats['dropped_short_lines']}"
    )
    print(f"[build] wrote {args.out} ({args.out.stat().st_size} bytes = {args.out.stat().st_size / 1024.0:.1f} KB)")

    report, errors = validate_output(args.out, meta, KEY_POINTS)
    report["raw_clipped_land_area_sq_deg"] = raw_stats["land_area_sq_deg"]
    report["area_retention_pct"] = round(100.0 * report["land_area_sq_deg"] / raw_stats["land_area_sq_deg"], 2) if raw_stats["land_area_sq_deg"] else 0.0
    print_qa(report, errors)
    print(f"[QA] area retention vs raw clipped union: {report['area_retention_pct']}% ({report['land_area_sq_deg']} / {raw_stats['land_area_sq_deg']} sq deg)")

    if not args.no_preview:
        try:
            render_preview(args.out, args.preview, KEY_POINTS)
        except Exception as exc:
            print(f"[preview] failed (non-fatal): {exc}")

    print(f"[done] elapsed {time.time() - t0:.2f} s; QA {'PASSED' if not errors else 'FAILED'}")
    if errors:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
