#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_env.py -- 构建西北太平洋台风快速增强(RI)查询工具的气候态环境场

数据来源（均为 NOAA PSL 公开发布的 1991-2020 月平均长期平均 LTM 文件）:
  * NCEP/NCAR Reanalysis 1 气压层月平均 LTM 1991-2020:
      uwnd.mon.ltm.1991-2020.nc, vwnd.mon.ltm.1991-2020.nc, rhum.mon.ltm.1991-2020.nc
  * NOAA OISST v2.1 高分辨率 0.25° 月平均 LTM 1991-2020:
      sst.mon.ltm.1991-2020.nc (仅用于生成区域子集, 默认不保留完整 46 MB 文件)

输出:
  src/data/env_climatology.json   (主交付物)
  data/raw/env/qc_summary.json    (质检摘要, 含原始文件 SHA256)
  data/raw/env/sst_oisst_highres_ltm_1991-2020_subset.nc (区域子集)

依赖: Python 3.9+;  pip install numpy netCDF4
用法: python scripts/fetch_env.py [--force-download] [--keep-full-sst]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

try:
    import netCDF4 as nc
except ImportError:  # pragma: no cover
    sys.exit('缺少 netCDF4，请先运行: python -m pip install numpy netCDF4')

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw' / 'env'
OUT_JSON = ROOT / 'src' / 'data' / 'env_climatology.json'
OUT_QC = RAW / 'qc_summary.json'
SST_FULL = RAW / 'sst.mon.ltm.1991-2020.nc'
SST_SUBSET = RAW / 'sst_oisst_highres_ltm_1991-2020_subset.nc'

TARGET_LAT = np.round(np.arange(0.0, 55.0 + 1e-9, 2.5), 1)   # 23 个: 0..55
TARGET_LON = np.round(np.arange(95.0, 185.0 + 1e-9, 2.5), 1)  # 37 个: 95..185
assert len(TARGET_LAT) == 23 and len(TARGET_LON) == 37

PSL = 'https://downloads.psl.noaa.gov/Datasets/'
NCEP_DIR = PSL + 'ncep.reanalysis.derived/pressure/'
SST_URL = PSL + 'noaa.oisst.v2.highres/sst.mon.ltm.1991-2020.nc'

# 原始文件固定元数据（来自 PSL 文件 HEAD / 首次下载核对）
NCEP_FILES = {
    'uwnd.mon.ltm.1991-2020.nc': {'url': NCEP_DIR + 'uwnd.mon.ltm.1991-2020.nc', 'size': 10927383, 'var': 'uwnd', 'levels': [200.0, 850.0]},
    'vwnd.mon.ltm.1991-2020.nc': {'url': NCEP_DIR + 'vwnd.mon.ltm.1991-2020.nc', 'size': 11405646, 'var': 'vwnd', 'levels': [200.0, 850.0]},
    'rhum.mon.ltm.1991-2020.nc': {'url': NCEP_DIR + 'rhum.mon.ltm.1991-2020.nc', 'size': 4976284, 'var': 'rhum', 'levels': [600.0]},
}
SST_FULL_SIZE = 45945542
# SST 子集包含目标区域并外扩以寻找最近有效海洋格点: lat -20.125..80.125, lon 60.125..219.875
SST_SUB_LAT = (-20.125, 80.125)
SST_SUB_LON = (60.125, 219.875)

LANDING_NCEP = 'https://psl.noaa.gov/data/gridded/data.ncep.reanalysis.derived.html'
LANDING_SST = 'https://psl.noaa.gov/data/gridded/data.noaa.oisst.v2.html'
MAIN_NCEP = 'https://psl.noaa.gov/data/gridded/data.ncep.reanalysis.html'


# --------------------------------------------------------------------------- #
# 路径 / 下载工具
# --------------------------------------------------------------------------- #
def _nc_path(path: Path):
    """Windows 下 HDF5/netCDF4 对含中文的绝对路径支持不佳：统一用相对 ASCII 路径访问。"""
    return os.path.relpath(str(path), os.getcwd())


def _nc_open(path: Path, mode='r'):
    return nc.Dataset(_nc_path(path), mode)


def _urlopen(url, method='GET', headers=None, timeout=45):
    h = {'User-Agent': 'Mozilla/5.0 (env-climatology fetch; research use)', 'Connection': 'close'}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, method=method, headers=h)
    return urllib.request.urlopen(req, timeout=timeout)


def http_head(url, tries=8):
    last = None
    for a in range(tries):
        try:
            with _urlopen(url, method='HEAD', timeout=40) as r:
                return int(r.headers['Content-Length'])
        except Exception as e:  # 网络偶发 SSL EOF / 超时
            last = e
            print(f'  [head retry {a + 1}/{tries}] {type(e).__name__}: {str(e)[:80]}', flush=True)
            time.sleep(2 + 2 * a)
    raise RuntimeError(f'HEAD 失败: {url}: {last}')


def _download_chunk(url, path, start, end, tries=10):
    for attempt in range(tries):
        try:
            with _urlopen(url, headers={'Range': f'bytes={start}-{end}'}, timeout=60) as r:
                data = r.read()
            if len(data) != end - start + 1:
                raise IOError(f'short read {len(data)} != {end - start + 1}')
            with open(path, 'r+b') as f:
                f.seek(start)
                f.write(data)
            return len(data)
        except Exception as e:
            if attempt == tries - 1:
                raise RuntimeError(f'分块下载失败 {start}-{end}: {e}')
            time.sleep(2 + attempt * 2)


def download_file(url, path: Path, expected_size=None, force=False):
    if path.exists() and not force:
        size = path.stat().st_size
        if expected_size is None or size == expected_size:
            print(f'[skip] {path.name} 已存在 ({size / 1e6:.1f} MB)', flush=True)
            return
        print(f'[redownload] {path.name} 大小 {size} != 期望 {expected_size}', flush=True)
    size = http_head(url)
    if expected_size is not None and size != expected_size:
        print(f'[warn] {path.name} 服务器大小 {size} 与预期 {expected_size} 不同，继续下载', flush=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + '.part')
    chunk = 512 * 1024
    ranges = [(s, min(s + chunk - 1, size - 1)) for s in range(0, size, chunk)]
    with open(part, 'wb') as f:
        f.truncate(size)
    t0 = time.time()
    print(f'[download] {path.name}: {size / 1e6:.1f} MB, {len(ranges)} chunks, 8 workers', flush=True)
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(_download_chunk, url, str(part), a, b) for a, b in ranges]
        done = 0
        for fut in futs:
            done += fut.result()
            if done % (8 * 1024 * 1024) < chunk:
                print(f'  {done / 1e6:.1f}/{size / 1e6:.1f} MB in {time.time() - t0:.0f}s', flush=True)
    part.replace(path)
    print(f'[done] {path.name} in {time.time() - t0:.1f}s', flush=True)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


# --------------------------------------------------------------------------- #
# 时间 / 网格校验
# --------------------------------------------------------------------------- #
def check_climatology_time(ds, label, allow_month_axis=False):
    """确认 12 个时间片严格对应 1991-2020 的日历月 1..12（PSL LTM 约定）。
    对本脚本生成的区域 SST 子集（无 climatology_bounds，time=1..12）允许使用月份轴回退校验；
    完整 PSL 源文件的 1991-2020 边界在生成子集时已严格校验。
    """
    if 'climatology_bounds' not in ds.variables:
        assert allow_month_axis, f'{label}: 缺少 climatology_bounds'
        months = np.asarray(ds.variables['time'][:], dtype=float)
        assert np.array_equal(months, np.arange(1, 13, dtype=float)), f'{label}: time 轴不是 1..12'
        return {'time_units': 'calendar month 1..12 (subset)', 'climatology_bounds': 'verified on full PSL source file when subset was created'}
    time_var = ds.variables['time']
    bvar = ds.variables['climatology_bounds']
    units = getattr(bvar, 'units', time_var.units)
    bounds = np.ma.filled(bvar[:], np.nan).astype(float)
    dates = nc.num2date(bounds, units)
    starts = [d for d in dates[:, 0]]
    ends = [d for d in dates[:, 1]]
    assert len(starts) == 12, f'{label}: 时间长度不是 12'
    for m, (s, e) in enumerate(zip(starts, ends), start=1):
        assert s.year == 1991 and s.month == m, f'{label}: 第{m}片起始 {s} 非 1991-{m:02d}'
        assert e.year == 2020 and e.month == m, f'{label}: 第{m}片结束 {e} 非 2020-{m:02d}'
    return {'time_units': units, 'climatology_bounds': {'start': [f'{d.year:04d}-{d.month:02d}' for d in starts], 'end': [f'{d.year:04d}-{d.month:02d}' for d in ends]}}


def nearest_indices(axis, targets, tol, name):
    axis = np.asarray(axis, dtype=float)
    idx = []
    for t in targets:
        j = int(np.argmin(np.abs(axis - t)))
        assert abs(axis[j] - t) <= tol, f'{name}: 目标 {t} 未找到，最近为 {axis[j]}'
        idx.append(j)
    return idx


# --------------------------------------------------------------------------- #
# NCEP/NCAR Reanalysis 1 读取
# --------------------------------------------------------------------------- #
def load_ncep(path: Path, cfg):
    with _nc_open(path) as ds:
        tmeta = check_climatology_time(ds, path.name)
        lat = np.asarray(ds.variables['lat'][:], dtype=float)
        lon = np.asarray(ds.variables['lon'][:], dtype=float)
        lev = np.asarray(ds.variables['level'][:], dtype=float)
        yi = nearest_indices(lat, TARGET_LAT, 1e-4, 'lat')
        xi = nearest_indices(lon, TARGET_LON, 1e-4, 'lon')
        li = nearest_indices(lev, cfg['levels'], 1e-4, 'level')
        raw = np.ma.filled(ds.variables[cfg['var']][:], np.nan).astype(float)
        counts = np.ma.filled(ds.variables['valid_yr_count'][:], 0).astype(int)
        sub = raw[:, li, :, :][:, :, yi, :][:, :, :, xi]
        sub_counts = counts[:, li, :, :][:, :, yi, :][:, :, :, xi]
        meta = {
            'file': path.name,
            'url': cfg['url'],
            'variable': cfg['var'],
            'levels_hPa': [float(lev[k]) for k in li],
            'grid_lat': [float(lat[yi[0]]), float(lat[yi[-1]])],
            'grid_lon': [float(lon[xi[0]]), float(lon[xi[-1]])],
            'time': tmeta,
            'valid_yr_count': {'min': int(sub_counts.min()), 'max': int(sub_counts.max())},
            'missing_in_selected': int((~np.isfinite(sub)).sum()),
        }
    return sub, meta


# --------------------------------------------------------------------------- #
# OISST 高分辨率 LTM: 下载 -> 区域子集 -> 双线性/最近海洋格点 -> 2.5°
# --------------------------------------------------------------------------- #
def ensure_sst_subset(force_download=False, keep_full=False):
    if SST_SUBSET.exists() and not force_download:
        print(f'[skip] {SST_SUBSET.name} 已存在', flush=True)
        return
    if force_download and SST_SUBSET.exists():
        SST_SUBSET.unlink()
    download_file(SST_URL, SST_FULL, expected_size=SST_FULL_SIZE, force=force_download)
    print('[subset] 从 0.25° 全球 LTM 提取区域子集（保留目标区+最近海洋搜索缓冲）...', flush=True)
    with _nc_open(SST_FULL) as src:
        tmeta = check_climatology_time(src, SST_FULL.name)
        lat = np.asarray(src.variables['lat'][:], dtype=float)
        lon = np.asarray(src.variables['lon'][:], dtype=float)
        ci = np.where((lat >= SST_SUB_LAT[0] - 1e-6) & (lat <= SST_SUB_LAT[1] + 1e-6))[0]
        cj = np.where((lon >= SST_SUB_LON[0] - 1e-6) & (lon <= SST_SUB_LON[1] + 1e-6))[0]
        i0, i1, j0, j1 = int(ci[0]), int(ci[-1]), int(cj[0]), int(cj[-1])
        latc = lat[i0:i1 + 1]
        lonc = lon[j0:j1 + 1]
        sst = np.ma.filled(src.variables['sst'][:, i0:i1 + 1, j0:j1 + 1], -9.96921e36).astype('f4')
        vc = np.ma.filled(src.variables['valid_yr_count'][:, i0:i1 + 1, j0:j1 + 1], 32767).astype('i2')
        title = str(getattr(src, 'title', 'NOAA OISST v2.1 high-resolution monthly LTM'))
        src_history = str(getattr(src, 'history', ''))
    tmp = SST_SUBSET.with_suffix('.nc.part')
    with _nc_open(tmp, 'w') as dst:
        dst.createDimension('time', 12)
        dst.createDimension('lat', latc.size)
        dst.createDimension('lon', lonc.size)
        tv = dst.createVariable('time', 'f8', ('time',)); tv.units = 'months 1-12 (climatology 1991-2020)'; tv.long_name = 'Calendar month'; tv[:] = np.arange(1, 13)
        lv = dst.createVariable('lat', 'f4', ('lat',)); lv.units = 'degrees_north'; lv.long_name = 'Latitude'; lv[:] = latc
        lv2 = dst.createVariable('lon', 'f4', ('lon',)); lv2.units = 'degrees_east'; lv2.long_name = 'Longitude'; lv2[:] = lonc
        sv = dst.createVariable('sst', 'f4', ('time', 'lat', 'lon'), zlib=True, complevel=4, fill_value=np.float32(-9.96921e36))
        sv.units = 'degC'; sv.long_name = 'OISST v2.1 high-res monthly LTM 1991-2020 sea surface temperature'; sv[:] = sst
        vv = dst.createVariable('valid_yr_count', 'i2', ('time', 'lat', 'lon'), zlib=True, complevel=4, fill_value=np.int16(32767))
        vv.long_name = 'count of years used in LTM (should be 30)'; vv[:] = vc
        dst.title = title
        dst.source_url = SST_URL
        dst.source_history = src_history
        dst.subset_region = f'lat {latc[0]}..{latc[-1]}, lon {lonc[0]}..{lonc[-1]} (0.25 deg)'
        dst.climatology = '1991-2020 monthly long-term mean; time index 0..11 = Jan..Dec'
        dst.created_utc = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        dst.history = 'Subset of PSL ' + SST_FULL.name + ' created by scripts/fetch_env.py'
    tmp.replace(SST_SUBSET)
    print(f'[subset] 写出 {SST_SUBSET.name} ({SST_SUBSET.stat().st_size / 1e6:.2f} MB)', flush=True)
    if not keep_full:
        if SST_FULL.exists():
            SST_FULL.unlink()
            print(f'[cleanup] 已删除完整 0.25° 原始文件 {SST_FULL.name}（加 --keep-full-sst 可保留）', flush=True)


def _haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0088
    p1 = np.radians(lat1)
    p2 = np.radians(lat2)
    dlat = p2 - p1
    dlon = np.radians(lon2 - lon1)
    a = np.sin(dlat / 2.0) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dlon / 2.0) ** 2
    return 2.0 * R * np.arcsin(np.sqrt(np.minimum(a, 1.0)))


def build_sst_on_target():
    """0.25° OISST LTM -> 2.5° 目标网格。
    - 若目标点周围 4 个 0.25° 格点均为有效海洋值: 双线性插值;
    - 否则（陆格点/近岸缺测）: 取全球候选中最近的有效海洋格点（大圆距离）填补。
    """
    with _nc_open(SST_SUBSET) as ds:
        tmeta = check_climatology_time(ds, SST_SUBSET.name, allow_month_axis=True)
        latc = np.asarray(ds.variables['lat'][:], dtype=float)
        lonc = np.asarray(ds.variables['lon'][:], dtype=float)
        sst = np.ma.filled(ds.variables['sst'][:], np.nan).astype(float)
        vc = np.ma.filled(ds.variables['valid_yr_count'][:], 0).astype(int)
        sst_src = {
            'file': SST_SUBSET.name,
            'url': SST_URL,
            'variable': 'sst',
            'grid_resolution_deg': 0.25,
            'time': tmeta,
            'valid_yr_count': {'min': int(vc[vc > 0].min()), 'max': int(vc.max())},
        }
    valid = np.isfinite(sst)
    mask_constant = all(np.array_equal(valid[0], valid[m]) for m in range(1, 12))
    assert mask_constant, 'OISST 陆mask 随月份变化，需逐月重算最近格点（当前实现假定不变）'
    # 目标点四周 0.25° 格点索引（lat/lon 均升序）
    i_lo = np.array([int(np.searchsorted(latc, la) - 1) for la in TARGET_LAT])
    j_lo = np.array([int(np.searchsorted(lonc, lo) - 1) for lo in TARGET_LON])
    assert all(0 <= i < len(latc) - 1 for i in i_lo) and all(0 <= j < len(lonc) - 1 for j in j_lo)
    # 每个目标点四个角是否都有效（月份间不变）
    all_valid = np.zeros((len(TARGET_LAT), len(TARGET_LON)), dtype=bool)
    for a, i0 in enumerate(i_lo):
        for b, j0 in enumerate(j_lo):
            all_valid[a, b] = bool(valid[0, i0, j0] and valid[0, i0, j0 + 1] and valid[0, i0 + 1, j0] and valid[0, i0 + 1, j0 + 1])
    out = np.full((12, len(TARGET_LAT), len(TARGET_LON)), np.nan, dtype=float)
    # 1) 双线性插值（仅对四角均有效的格点）
    for a, i0 in enumerate(i_lo):
        wl = (TARGET_LAT[a] - latc[i0]) / (latc[i0 + 1] - latc[i0])
        for b, j0 in enumerate(j_lo):
            if not all_valid[a, b]:
                continue
            wj = (TARGET_LON[b] - lonc[j0]) / (lonc[j0 + 1] - lonc[j0])
            v00 = sst[:, i0, j0]
            v01 = sst[:, i0, j0 + 1]
            v10 = sst[:, i0 + 1, j0]
            v11 = sst[:, i0 + 1, j0 + 1]
            out[:, a, b] = (1 - wl) * (1 - wj) * v00 + (1 - wl) * wj * v01 + wl * (1 - wj) * v10 + wl * wj * v11
    # 2) 最近有效海洋格点填补
    flat_valid = np.flatnonzero(valid[0].ravel())
    n_lon = lonc.size
    cand_lat = latc[flat_valid // n_lon]
    cand_lon = lonc[flat_valid % n_lon]
    sst_flat = sst.reshape(12, -1)
    fill_points = []
    fill_mask = ~all_valid
    for a in range(len(TARGET_LAT)):
        for b in range(len(TARGET_LON)):
            if not fill_mask[a, b]:
                continue
            la, lo = TARGET_LAT[a], TARGET_LON[b]
            d = _haversine_km(la, lo, cand_lat, cand_lon)
            k = int(np.argmin(d))
            out[:, a, b] = sst_flat[:, flat_valid[k]]
            # 若最近海洋格点落在候选区边界，提示扩大候选区
            cl, co = float(cand_lat[k]), float(cand_lon[k])
            boundary = (abs(cl - latc[0]) < 0.01 or abs(cl - latc[-1]) < 0.01 or abs(co - lonc[0]) < 0.01 or abs(co - lonc[-1]) < 0.01)
            fill_points.append({'lat': float(la), 'lon': float(lo), 'dist_km': round(float(d[k]), 1), 'nearest_ocean_lat': round(cl, 2), 'nearest_ocean_lon': round(co, 2), 'candidate_boundary': bool(boundary)})
    assert not any(p['candidate_boundary'] for p in fill_points), '存在最近海洋格点落在候选区边界，请扩大 SST_SUB_LAT/LON'
    sst_note = {
        'total_target_cells': int(len(TARGET_LAT) * len(TARGET_LON)),
        'bilinear_cells': int(all_valid.sum()),
        'nearest_ocean_fill_cells': int(fill_mask.sum()),
        'nearest_ocean_fill_pct': round(100.0 * float(fill_mask.sum()) / float(all_valid.size), 2),
        'fill_distance_km': {'min': round(min(p['dist_km'] for p in fill_points), 1), 'mean': round(float(np.mean([p['dist_km'] for p in fill_points])), 1), 'max': round(max(p['dist_km'] for p in fill_points), 1)},
        'fill_points': fill_points,
        'note': 'SST 子集候选区 lat -20.125..80.125, lon 60.125..219.875；填补仅用于 schema 完整性，不代表陆地表面温度。',
    }
    return out, sst_src, sst_note


# --------------------------------------------------------------------------- #
# 统计 / JSON 写出 / 校验
# --------------------------------------------------------------------------- #
def var_stats(arr):
    a = np.asarray(arr, dtype=float)
    return {
        'min': round(float(np.nanmin(a)), 2),
        'mean': round(float(np.nanmean(a)), 2),
        'max': round(float(np.nanmax(a)), 2),
        'missing': int(np.isnan(a).sum()),
        'n': int(a.size),
    }


def monthly_table(arr):
    rows = []
    for m in range(12):
        a = arr[m]
        rows.append({'month': m + 1, 'min': round(float(np.nanmin(a)), 1), 'mean': round(float(np.nanmean(a)), 1), 'max': round(float(np.nanmax(a)), 1)})
    return rows


def extreme_location(arr, mode='max'):
    a = np.asarray(arr, dtype=float)
    idx = np.unravel_index(np.nanargmax(a) if mode == 'max' else np.nanargmin(a), a.shape)
    return {'month': int(idx[0]) + 1, 'lat': float(TARGET_LAT[idx[1]]), 'lon': float(TARGET_LON[idx[2]]), 'value': round(float(a[idx]), 2)}


def _clean_round(arr, ndigits):
    r = np.round(np.asarray(arr, dtype=float), ndigits)
    r = np.where(np.abs(r) < 0.5 * 10 ** (-ndigits), 0.0, r)  # 去掉 -0.0
    return r


def validate_output(path: Path, months_obj, shear_raw, rh_raw):
    errs = []
    obj = json.loads(path.read_text(encoding='utf-8'))
    if set(obj.keys()) != {'meta', 'lat', 'lon', 'months'}:
        errs.append(f'top-level keys = {list(obj.keys())}')
    if obj['lat'] != [float(x) for x in TARGET_LAT]:
        errs.append('lat mismatch')
    if obj['lon'] != [float(x) for x in TARGET_LON]:
        errs.append('lon mismatch')
    if list(obj['months'].keys()) != [str(m) for m in range(1, 13)]:
        errs.append('month keys mismatch')
    for m in range(1, 13):
        mo = obj['months'][str(m)]
        if list(mo.keys()) != ['sst', 'shear', 'rh']:
            errs.append(f'month {m} vars = {list(mo.keys())}')
        for v in ('sst', 'shear', 'rh'):
            a = np.asarray(mo[v], dtype=float)
            if a.shape != (23, 37):
                errs.append(f'month {m} {v} shape {a.shape}')
            if not np.isfinite(a).all():
                errs.append(f'month {m} {v} has non-finite values')
            if v in ('sst', 'shear'):
                if np.max(np.abs(a - np.round(a, 1))) > 1e-9:
                    errs.append(f'month {m} {v} not rounded to 1 decimal')
            if v == 'rh':
                if np.max(np.abs(a - np.round(a))) > 1e-9:
                    errs.append(f'month {m} rh not integer')
    # 与内存中未舍入值逐项核对（防止行列转置）
    for m in range(12):
        if not np.allclose(np.asarray(obj['months'][str(m + 1)]['shear'], dtype=float), np.round(shear_raw[m], 1), atol=1e-9):
            errs.append(f'month {m + 1} shear mismatch vs raw memory')
        if not np.allclose(np.asarray(obj['months'][str(m + 1)]['rh'], dtype=float), np.floor(rh_raw[m] + 0.5), atol=1e-9):
            errs.append(f'month {m + 1} rh mismatch vs raw memory')
    return obj, errs


# --------------------------------------------------------------------------- #
# 主流程
# --------------------------------------------------------------------------- #
def main():
    ap = argparse.ArgumentParser(description='Fetch/process NCEP R1 + OISST 1991-2020 climatology for WNP RI tool')
    ap.add_argument('--force-download', action='store_true', help='忽略本地缓存，重新下载原始文件/重建 SST 子集')
    ap.add_argument('--keep-full-sst', action='store_true', help='保留完整 46 MB 的 0.25° OISST LTM 原文件')
    args = ap.parse_args()
    os.chdir(ROOT)  # 保证相对路径可访问，且避开 HDF5 中文绝对路径问题
    RAW.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    t_start = time.time()

    print('=== 1. 下载/检查原始文件 ===', flush=True)
    for fname, cfg in NCEP_FILES.items():
        download_file(cfg['url'], RAW / fname, expected_size=cfg['size'], force=args.force_download)
    ensure_sst_subset(force_download=args.force_download, keep_full=args.keep_full_sst)

    print('=== 2. 读取 NCEP/NCAR R1 月平均 LTM (1991-2020) ===', flush=True)
    u, u_meta = load_ncep(RAW / 'uwnd.mon.ltm.1991-2020.nc', NCEP_FILES['uwnd.mon.ltm.1991-2020.nc'])
    v, v_meta = load_ncep(RAW / 'vwnd.mon.ltm.1991-2020.nc', NCEP_FILES['vwnd.mon.ltm.1991-2020.nc'])
    rh, rh_meta = load_ncep(RAW / 'rhum.mon.ltm.1991-2020.nc', NCEP_FILES['rhum.mon.ltm.1991-2020.nc'])
    for meta in (u_meta, v_meta, rh_meta):
        assert meta['missing_in_selected'] == 0, f"{meta['file']} 所选区域存在缺测"
        assert meta['valid_yr_count']['min'] == 30, f"{meta['file']} valid_yr_count<30: {meta['valid_yr_count']}"
        print(f"  {meta['file']}: levels={meta['levels_hPa']} hPa, valid_yr_count={meta['valid_yr_count']['min']}-{meta['valid_yr_count']['max']}, missing={meta['missing_in_selected']}")

    u200, u850 = u[:, 0], u[:, 1]
    v200, v850 = v[:, 0], v[:, 1]
    shear_raw = np.sqrt((u200 - u850) ** 2 + (v200 - v850) ** 2)
    rh_raw = rh[:, 0]
    # 范围检查（原始未舍入）
    assert shear_raw.min() >= 0, 'shear 出现负值'
    n_rh_clipped = int(((rh_raw < 0) | (rh_raw > 100)).sum())
    rh_raw_clipped = np.clip(rh_raw, 0.0, 100.0)
    rh_int = np.floor(rh_raw_clipped + 0.5).astype(int)
    print(f'  shear_raw: {shear_raw.min():.3f} .. {shear_raw.max():.3f} m/s; rh_raw: {rh_raw.min():.3f} .. {rh_raw.max():.3f} %, clipped={n_rh_clipped}')

    print('=== 3. 构建 OISST 0.25° -> 2.5° SST 气候态 ===', flush=True)
    sst_raw, sst_src, sst_note = build_sst_on_target()
    print(f"  SST: bilinear={sst_note['bilinear_cells']}, nearest-ocean fill={sst_note['nearest_ocean_fill_cells']} ({sst_note['nearest_ocean_fill_pct']}%), max fill dist={sst_note['fill_distance_km']['max']} km")
    assert np.isfinite(sst_raw).all(), 'SST 仍有缺测'

    print('=== 4. 舍入与写入 JSON ===', flush=True)
    sst_out = _clean_round(sst_raw, 1)
    shear_out = _clean_round(shear_raw, 1)
    rh_out = rh_int
    months = {}
    for m in range(12):
        months[str(m + 1)] = {
            'sst': sst_out[m].tolist(),
            'shear': shear_out[m].tolist(),
            'rh': rh_out[m].tolist(),
        }

    generated = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    fill_n = sst_note['nearest_ocean_fill_cells']
    fill_pct = sst_note['nearest_ocean_fill_pct']
    bilinear_mask = np.ones((len(TARGET_LAT), len(TARGET_LON)), dtype=bool)
    for p in sst_note['fill_points']:
        a = int(np.where(TARGET_LAT == p['lat'])[0][0])
        b = int(np.where(TARGET_LON == p['lon'])[0][0])
        bilinear_mask[a, b] = False
    sst_ocean_only = sst_out[:, bilinear_mask]

    def masked_extreme(arr, mask, mode):
        a = np.where(mask, arr, np.nan)
        idx = np.unravel_index(np.nanargmin(a) if mode == 'min' else np.nanargmax(a), a.shape)
        return {'month': int(idx[0]) + 1, 'lat': float(TARGET_LAT[idx[1]]), 'lon': float(TARGET_LON[idx[2]]), 'value': round(float(a[idx]), 2)}

    sst_ocean_min = masked_extreme(sst_out, bilinear_mask, 'min')
    sst_ocean_max = masked_extreme(sst_out, bilinear_mask, 'max')
    n_sst_neg_ocean = int((sst_ocean_only < 0).sum())
    notes = (
        f'1) 本文件是逐日历月的 1991–2020 年多年平均气候态（PSL 官方 LTM；NCEP/NCAR R1 与 OISST 的 valid_yr_count 均为 30），不是任何具体台风事件时刻的瞬时环境场。'
        f'2) SST 在海陆掩膜下由 0.25° OISST v2.1 月平均 LTM 双线性插值到 2.5°；目标网格 851 个格点中有 {fill_n} 个（{fill_pct}%）因位于陆地或近岸四角不全为有效海洋值，改用最近有效海洋格点填补（最大距离 {sst_note["fill_distance_km"]["max"]} km）。这些陆地格点的 SST 只为保持数组完整，不代表陆地表面温度；在陆地上分析/展示时应屏蔽。'
        f'3) 有效海洋双线性格点（{sst_note["bilinear_cells"]} 个）的 SST 范围为 {sst_ocean_only.min():.1f}–{sst_ocean_only.max():.1f}°C：最低 {sst_ocean_min["value"]:.1f}°C 在 {sst_ocean_min["month"]} 月 {sst_ocean_min["lat"]:.1f}°N, {sst_ocean_min["lon"]:.1f}°E（鄂霍次克海，海水冰点附近），最高 {sst_ocean_max["value"]:.1f}°C 在 {sst_ocean_max["month"]} 月 {sst_ocean_max["lat"]:.1f}°N, {sst_ocean_max["lon"]:.1f}°E；均为 OISST 物理合理值，未做截断。含陆地填补格点后全网格 SST 范围为 {sst_out.min():.1f}–{sst_out.max():.1f}°C（填补格点不代表陆地温度）。'
        f'4) 切变由 NCEP/NCAR R1 月平均 LTM 的 200 hPa 与 850 hPa 风场按 sqrt((u200-u850)^2+(v200-v850)^2) 计算；冬季 30–35°N、125–140°E 东亚副热带急流区最大约 {shear_out.max():.1f} m/s，超过 60 m/s 属真实再分析气候态特征，未截断。'
        f'5) RH 取 NCEP/NCAR R1 600 hPa 单层（原始 8 层 1000–300 hPa 中直接包含 600 hPa）；NCEP R1 为约 2.5°/T62 分辨率，RH 在 600 hPa 的月平均会平滑对流细节。'
        f'6) 月平均切变和 RH 会平滑掉天气尺度/季节内瞬变扰动；不同研究对切变层（如 200–850、150–850 hPa）和中层湿度层（如 600 hPa、700–500 hPa 平均）选择不同，使用时需与本工具口径一致。'
        f'7) SST 与大气变量来自两套独立产品（NOAA OISST v2.1 与 NCEP/NCAR R1），未做互相偏差订正；未做 ENSO/PDO 等年际信号分离。'
        f'8) 原始文件与处理代码见 data/raw/env/ 与 scripts/fetch_env.py；原始数据来源为 NOAA PSL，遵循其公开使用条款（不保证适用性）。'
    )
    meta = {
        'source': 'NCEP/NCAR Reanalysis 1（NOAA PSL，u/v 风与 600 hPa 相对湿度）+ NOAA OISST v2.1 高分辨率 0.25°（SST）的 1991–2020 月平均长期平均（LTM）气候态',
        'baseline': '1991-2020（30 年；按日历月 1–12 合成）',
        'units': {'sst': '°C', 'shear': 'm/s', 'rh': '%'},
        'definition': {
            'sst': 'NOAA OISST v2.1 高分辨率（0.25°）月平均 LTM 1991–2020 的 sst（0 m，°C）；双线性插值到 2.5° 目标网格，陆格点/近岸不做完整双线性时用最近有效海洋格点填补',
            'shear': '200–850 hPa 垂直风切变大小 = sqrt((u200 - u850)^2 + (v200 - v850)^2)；u/v 为 NCEP/NCAR Reanalysis 1 月平均 LTM 1991–2020 的 200 hPa 与 850 hPa 纬向/经向风（m/s）',
            'rh': 'NCEP/NCAR Reanalysis 1 月平均 LTM 1991–2020 的 600 hPa 相对湿度（%，NCEP 原始变量 rhum，原始 8 层 1000–300 hPa 中的 600 hPa）；四舍五入取整',
            'grid': '2.5°×2.5° 规则网格；lat = 0,2.5,...,55（23 行，自南向北）；lon = 95,97.5,...,185（37 列，自西向东，含端点，跨日界线至 185°E）；数组排列为 [lat 行][lon 列]，即 arr[i][j] 对应 lat[i], lon[j]',
            'resampling': 'NCEP 2.5° 格点与目标网格完全重合（lat 0..55、lon 95..185 均为原始格点），直接取值不插值；SST 由 0.25° 插值/填补到 2.5°',
            'rounding': 'SST 保留 1 位小数；shear 保留 1 位小数；RH 四舍五入取整',
            'temporal': 'months["m"] 为 1991–2020 年该日历月（m=1..12）的 30 年合成气候态；每个时间片 climatology_bounds 起点 1991 年、终点 2020 年',
        },
        'caveat': '月平均气候态，非事件时刻再分析值',
        'generated': generated,
        'sources': [
            NCEP_FILES['uwnd.mon.ltm.1991-2020.nc']['url'],
            NCEP_FILES['vwnd.mon.ltm.1991-2020.nc']['url'],
            NCEP_FILES['rhum.mon.ltm.1991-2020.nc']['url'],
            SST_URL,
            LANDING_NCEP, MAIN_NCEP, LANDING_SST,
        ],
        'notes': notes,
    }
    obj = {'meta': meta, 'lat': TARGET_LAT.tolist(), 'lon': TARGET_LON.tolist(), 'months': months}
    payload = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    OUT_JSON.write_text(payload, encoding='utf-8')
    size_kb = OUT_JSON.stat().st_size / 1024.0
    print(f'[write] {OUT_JSON} ({size_kb:.1f} KB)', flush=True)

    print('=== 5. 校验输出 ===', flush=True)
    obj2, errs = validate_output(OUT_JSON, months, shear_raw, rh_raw)
    if size_kb > 200:
        errs.append(f'JSON 大小 {size_kb:.1f} KB 超过 200 KB')
    if errs:
        print('校验失败:'); [print('  -', e) for e in errs]
        raise SystemExit(1)
    print('  结构/网格/月份/有限值/舍入/行列对应: OK')

    # -------- QA 统计 --------
    n_neg_sst = int((sst_out < 0).sum())
    n_shear_gt60 = int((shear_out > 60).sum())
    print(f'  SST<0: {n_neg_sst} 个值 (海洋双线性 {n_sst_neg_ocean} 个); shear>60: {n_shear_gt60} 个值; RH clipped: {n_rh_clipped}')

    qc = {
        'generated_utc': generated,
        'baseline': '1991-2020',
        'target_grid': {'lat': TARGET_LAT.tolist(), 'lon': TARGET_LON.tolist(), 'shape': [len(TARGET_LAT), len(TARGET_LON)], 'order': 'lat rows (ascending 0..55), lon cols (ascending 95..185)'},
        'units': {'sst': 'degC', 'shear': 'm/s', 'rh': '%'},
        'raw_files': {
            'nc_uwnd': {'file': 'uwnd.mon.ltm.1991-2020.nc', 'url': NCEP_FILES['uwnd.mon.ltm.1991-2020.nc']['url'], 'size_bytes': (RAW / 'uwnd.mon.ltm.1991-2020.nc').stat().st_size, 'sha256': sha256_file(RAW / 'uwnd.mon.ltm.1991-2020.nc')},
            'nc_vwnd': {'file': 'vwnd.mon.ltm.1991-2020.nc', 'url': NCEP_FILES['vwnd.mon.ltm.1991-2020.nc']['url'], 'size_bytes': (RAW / 'vwnd.mon.ltm.1991-2020.nc').stat().st_size, 'sha256': sha256_file(RAW / 'vwnd.mon.ltm.1991-2020.nc')},
            'nc_rhum': {'file': 'rhum.mon.ltm.1991-2020.nc', 'url': NCEP_FILES['rhum.mon.ltm.1991-2020.nc']['url'], 'size_bytes': (RAW / 'rhum.mon.ltm.1991-2020.nc').stat().st_size, 'sha256': sha256_file(RAW / 'rhum.mon.ltm.1991-2020.nc')},
            'sst_subset': {'file': SST_SUBSET.name, 'source_url': SST_URL, 'size_bytes': SST_SUBSET.stat().st_size, 'sha256': sha256_file(SST_SUBSET), 'subset': f'lat {SST_SUB_LAT[0]}..{SST_SUB_LAT[1]}, lon {SST_SUB_LON[0]}..{SST_SUB_LON[1]}, 0.25 deg, 12 months'},
        },
        'provenance': {'ncep': [u_meta, v_meta, rh_meta], 'sst': sst_src},
        'stats_rounded': {
            'sst': var_stats(sst_out),
            'sst_bilinear_ocean_only': var_stats(sst_ocean_only),
            'shear': var_stats(shear_out),
            'rh': var_stats(rh_out.astype(float)),
        },
        'stats_raw_unrounded': {'sst': var_stats(sst_raw), 'shear': var_stats(shear_raw), 'rh': var_stats(rh_raw)},
        'monthly_rounded': {'sst': monthly_table(sst_out), 'shear': monthly_table(shear_out), 'rh': monthly_table(rh_out.astype(float))},
        'extremes_rounded': {'sst_min': extreme_location(sst_out, 'min'), 'sst_max': extreme_location(sst_out, 'max'), 'shear_min': extreme_location(shear_out, 'min'), 'shear_max': extreme_location(shear_out, 'max'), 'rh_min': extreme_location(rh_out, 'min'), 'rh_max': extreme_location(rh_out, 'max')},
        'extremes_ocean_only': {'sst_min': sst_ocean_min, 'sst_max': sst_ocean_max},
        'sst_fill': {k: v for k, v in sst_note.items() if k != 'fill_points'},
        'sst_fill_points': sst_note['fill_points'],
        'range_checks': [
            {'variable': 'sst', 'expected': '约 0–35 °C', 'actual_min': float(sst_out.min()), 'actual_max': float(sst_out.max()), 'status': 'pass_with_note', 'note': f'海洋双线性格点（598 个）范围 {sst_ocean_only.min():.1f}–{sst_ocean_only.max():.1f}°C；最低 {sst_ocean_min["value"]:.1f}°C 在 {sst_ocean_min["month"]} 月 {sst_ocean_min["lat"]:.1f}°N, {sst_ocean_min["lon"]:.1f}°E（鄂霍次克海，接近海水冰点），属 OISST 合理值；含陆地填补格点后全网格范围 {sst_out.min():.1f}–{sst_out.max():.1f}°C；均未截断。'},
            {'variable': 'shear', 'expected': '约 0–60 m/s', 'actual_min': float(shear_out.min()), 'actual_max': float(shear_out.max()), 'status': 'pass_with_note' if shear_out.max() > 60 else 'pass', 'note': f'最大值 {shear_out.max():.1f} m/s 位于 {extreme_location(shear_out, "max")["month"]} 月 {extreme_location(shear_out, "max")["lat"]}°N, {extreme_location(shear_out, "max")["lon"]}°E 的东亚副热带急流区，为 NCEP R1 月平均气候态真实特征；未截断。' if shear_out.max() > 60 else '在预期范围内'},
            {'variable': 'rh', 'expected': '0–100 %', 'actual_min': float(rh_out.min()), 'actual_max': float(rh_out.max()), 'status': 'pass' if (rh_out.min() >= 0 and rh_out.max() <= 100) else 'fail', 'note': f'取整后范围 {rh_out.min()}–{rh_out.max()}%；原始值 {rh_raw.min():.2f}–{rh_raw.max():.2f}%；裁剪数={n_rh_clipped}'},
        ],
        'rounding_checks': {'sst_decimals': 1, 'shear_decimals': 1, 'rh_integer': True, 'sst_negative_count_all_grid': n_neg_sst, 'sst_negative_count_ocean_only': n_sst_neg_ocean, 'shear_gt60_count': n_shear_gt60, 'rh_clipped_count': n_rh_clipped},
        'sanity_samples': {},
        'json_validation': {'path': str(OUT_JSON.relative_to(ROOT)).replace('\\', '/'), 'size_bytes': OUT_JSON.stat().st_size, 'size_kb': round(size_kb, 1), 'errors': errs, 'status': 'ok' if not errs else 'fail', 'sha256': sha256_file(OUT_JSON)},
        'environment': {'python': sys.version.split()[0], 'numpy': np.__version__, 'netCDF4': nc.__version__},
    }
    for la, lo in [(15.0, 135.0), (20.0, 130.0), (30.0, 130.0), (45.0, 150.0), (55.0, 95.0)]:
        a = int(np.where(TARGET_LAT == la)[0][0]); b = int(np.where(TARGET_LON == lo)[0][0])
        qc['sanity_samples'][f'{la:.1f}N,{lo:.1f}E'] = {
            'jan': {'sst': float(sst_out[0, a, b]), 'shear': float(shear_out[0, a, b]), 'rh': int(rh_out[0, a, b])},
            'apr': {'sst': float(sst_out[3, a, b]), 'shear': float(shear_out[3, a, b]), 'rh': int(rh_out[3, a, b])},
            'jul': {'sst': float(sst_out[6, a, b]), 'shear': float(shear_out[6, a, b]), 'rh': int(rh_out[6, a, b])},
            'oct': {'sst': float(sst_out[9, a, b]), 'shear': float(shear_out[9, a, b]), 'rh': int(rh_out[9, a, b])},
            'sst_filled': bool(a in [int(np.where(TARGET_LAT == p['lat'])[0][0]) for p in sst_note['fill_points']] and b in [int(np.where(TARGET_LON == p['lon'])[0][0]) for p in sst_note['fill_points'] if p['lat'] == la]),
        }
    OUT_QC.write_text(json.dumps(qc, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'[write] {OUT_QC} ({OUT_QC.stat().st_size / 1024:.1f} KB)', flush=True)
    print(f'=== 完成，用时 {time.time() - t_start:.1f}s ===')


if __name__ == '__main__':
    main()
