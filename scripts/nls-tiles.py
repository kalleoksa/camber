"""
Finland's lidar ground as tiles the import scripts read: `python3 scripts/nls-tiles.py <sheet.tif> <out dir> <e0> <e1> <n0> <n1>`
writes, for every km square from e0–e1 × n0–n1 (ETRS-TM35FIN km, inclusive, named like '485-6747'
by its south-west corner), the bare ground at 2 m as .xyz.zip — the shape swisstopo's tiles have,
so scripts/import-dem.ts takes them as they are.

The source is the National Land Survey of Finland's 2 m elevation model (Korkeusmalli 2 m, from
airborne lidar, heights in N2000; open data under CC BY 4.0), which comes as 6 × 6 km GeoTIFF map
sheets on ETRS-TM35FIN (EPSG:3067). Mielakka (Kouvola) is on sheet L4443D:
  curl -O https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/L4/L44/L4443D.tif
(CSC's public mirror of the survey's open data; `dem2m_direct.vrt` beside `2008_latest` indexes
every sheet.) It needs rasterio (`uv run --no-project --with rasterio --with numpy python
scripts/nls-tiles.py …`, or `pip install rasterio`), which is this script's alone: nothing in the
game depends on it.

The sheet's 2 m cells are the import's own spacing and its cell centres fall where a tile's nodes
do, so nothing is resampled: each tile is a 500 × 500 window of the sheet. There is no surface
model beside it (trees and roofs), so no surface tiles are written.
"""
import os, sys, zipfile
import numpy as np, rasterio
from rasterio.windows import from_bounds

RES = 2
sheet, out = sys.argv[1], sys.argv[2]
e0, e1, n0, n1 = map(int, sys.argv[3:7])
os.makedirs(out, exist_ok=True)

with rasterio.open(sheet) as src:
    if src.crs.to_epsg() != 3067 or abs(src.res[0] - RES) > 1e-9 or abs(src.res[1] - RES) > 1e-9:
        raise SystemExit(f'{sheet}: expected a 2 m sheet on EPSG:3067, got {src.res} on {src.crs}')
    for te in range(e0, e1 + 1):
        for tn in range(n0, n1 + 1):
            w, s = te * 1000, tn * 1000
            if w < src.bounds.left or s < src.bounds.bottom or w + 1000 > src.bounds.right or s + 1000 > src.bounds.top:
                raise SystemExit(f'{te}-{tn} is off the sheet ({src.bounds})')
            a = src.read(1, window=from_bounds(w, s, w + 1000, s + 1000, src.transform)).astype('float64')
            if src.nodata is not None:
                a[a == src.nodata] = np.nan
            n = a.shape[0]
            j, i = np.mgrid[0:n, 0:n]
            ok = np.isfinite(a)
            e = w + (i[ok] + 0.5) * RES
            north = s + 1000 - (j[ok] + 0.5) * RES
            # One 'E N H' line a node (at its cell's centre), under a header line, zipped.
            name = f'nls-dem_{te}-{tn}_2_3067'
            text = 'X Y Z\n' + ''.join(f'{x:.2f} {y:.2f} {z:.2f}\n' for x, y, z in zip(e.tolist(), north.tolist(), a[ok].tolist()))
            with zipfile.ZipFile(os.path.join(out, name + '.xyz.zip'), 'w', zipfile.ZIP_DEFLATED) as zf:
                zf.writestr(name + '.xyz', text)
            print(f'{te}-{tn}', f'{ok.sum() / (n * n) * 100:.0f}% surveyed', f'{np.nanmin(a):.1f}–{np.nanmax(a):.1f} m', flush=True)
