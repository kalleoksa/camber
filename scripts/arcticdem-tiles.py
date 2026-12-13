"""
Alaska's winter snow as tiles the import script reads: `python3 scripts/arcticdem-tiles.py <out dir> <e0> <e1> <n0> <n1> <date>`
writes, for every km square from e0–e1 × n0–n1 (UTM 5N km, inclusive, named like '556-6855' by its
south-west corner), the surface at 2 m as .xyz.zip — the shape swisstopo's tiles have, so
scripts/import-dem.ts takes them as they are (scripts/hrdem-tiles.py does the same for Canada).

The source is ArcticDEM (Polar Geospatial Center): 2 m surface models made from pairs of satellite
photos, each strip the ground as it lay on one day. `date` (2017-03-28) picks the strip: a
late-winter one is the snow itself, spines and all, which is what is ridden. Where that strip has
no height, the mosaic of all dates fills in, shifted to meet it. Read straight from the
cloud-optimised GeoTIFFs; the catalogue is at stac.pgc.umn.edu/api/v1 (collections
arcticdem-strips-s2s041-2m and arcticdem-mosaics-v4.1-2m). It needs rasterio (`pip install
rasterio`), which is this script's alone: nothing in the game depends on it.

Heights are above the ellipsoid, not the sea, and a strip carries its own offset of a few metres:
the import stores ground relative to its own top, so neither matters. A strip is noisy where the
photos found little to match — smooth snow in shade, on steep sides: the import's softening takes
most of it.

DEMs provided by the Polar Geospatial Center under NSF-OPP awards 1043681, 1559691, 1542736,
1810976, and 2129685.
"""
import json, os, sys, urllib.request, zipfile
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='2')
import numpy as np, rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform

STAC = 'https://stac.pgc.umn.edu/api/v1/collections/{}/items?bbox={},{},{},{}&limit=100'
CRS = 'EPSG:32605'  # WGS 84 / UTM zone 5N: metres, north up, as LV95 is for the Swiss sites
RES = 2
out = sys.argv[1]
e0, e1, n0, n1 = map(int, sys.argv[2:6])
date = sys.argv[6]
os.makedirs(out, exist_ok=True)

# The strip of that day and the mosaic tiles, found by where the range's middle is.
lon, lat = (v[0] for v in transform(CRS, 'EPSG:4326', [(e0 + e1 + 1) * 500], [(n0 + n1 + 1) * 500]))


def items(collection, d):
    req = urllib.request.Request(STAC.format(collection, lon - d, lat - d, lon + d, lat + d), headers={'User-Agent': 'dem-tiles/1.0'})
    return json.load(urllib.request.urlopen(req, timeout=60)).get('features', [])


strips = [f for f in items('arcticdem-strips-s2s041-2m', 0.005) if f['properties'].get('datetime', '').startswith(date)]
if len(strips) != 1:
    raise SystemExit(f'{len(strips)} strips on {date} over {lat:.4f}, {lon:.4f}')
strip = strips[0]['assets']['dem']['href']
mosaics = [f['assets']['dem']['href'] for f in items('arcticdem-mosaics-v4.1-2m', 0.06)]
print('strip', strips[0]['id'])
print('mosaic', ', '.join(m.split('/')[-1] for m in mosaics))


def read(href, te, tn):
    """A km square at 2 m, row 0 at its north edge, NaN where there is no height."""
    with rasterio.open('/vsicurl/' + href) as src:
        n = 1000 // RES
        grid = dict(transform=from_origin(te, tn + 1000, RES, RES), width=n, height=n)
        with WarpedVRT(src, crs=CRS, resampling=Resampling.bilinear, src_nodata=src.nodata, nodata=np.nan, **grid) as vrt:
            a = vrt.read(1).astype('float64')
    a[a < -500] = np.nan
    return a


def write(name, te, tn, a):
    """One 'E N H' line a node (at its cell's centre), under a header line, zipped."""
    n = a.shape[0]
    j, i = np.mgrid[0:n, 0:n]
    ok = np.isfinite(a)
    e = te + (i[ok] + 0.5) * RES
    north = tn + 1000 - (j[ok] + 0.5) * RES
    text = 'X Y Z\n' + ''.join(f'{x:.2f} {y:.2f} {z:.2f}\n' for x, y, z in zip(e.tolist(), north.tolist(), a[ok].tolist()))
    with zipfile.ZipFile(os.path.join(out, name + '.xyz.zip'), 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(name + '.xyz', text)
    return int(ok.sum())


# The mosaic's height against the strip's, from the first tile both cover well: one shift for all.
shift = None
for te in range(e0, e1 + 1):
    for tn in range(n0, n1 + 1):
        tile = f'{te}-{tn}'
        a = read(strip, te * 1000, tn * 1000)
        holes = ~np.isfinite(a)
        if holes.any() or shift is None:
            m = np.full(a.shape, np.nan)
            for href in mosaics:
                part = read(href, te * 1000, tn * 1000)
                m = np.where(np.isfinite(m), m, part)
            both = np.isfinite(a) & np.isfinite(m)
            if shift is None and both.mean() > 0.5:
                shift = float(np.median(a[both] - m[both]))
            a = np.where(holes, m + (shift or 0), a)
        got = write(f'arcticdem_{tile}_2_32605', te * 1000, tn * 1000, a)
        print(tile, f'{got / 2500:.0f}% with a height, {holes.mean() * 100:.0f}% of it from the mosaic', flush=True)
print(f'mosaic shifted {shift:.1f} m to meet the strip' if shift is not None else 'no tile had both')
