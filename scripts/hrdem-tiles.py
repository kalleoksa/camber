"""
Canada's lidar as tiles the import scripts read: `python3 scripts/hrdem-tiles.py <out dir> <e0> <e1> <n0> <n1> <near e0> <near e1> <near n0> <near n1>`
writes, for every km square from e0–e1 × n0–n1 (UTM 11N km, inclusive, named like '423-5644' by its
south-west corner), the bare ground at 2 m and the surface at 0.5 m as .xyz.zip — the shape
swisstopo's tiles have, so scripts/import-dem.ts and scripts/import-scenery.ts take them as they are.

The source is NRCan's HRDEM mosaic (CanElevation series, 1 m lidar terrain and surface models,
Open Government Licence – Canada), read straight from its cloud-optimised GeoTIFFs; the catalogue
is at datacube.services.geo.ca/stac/api (collection hrdem-mosaic-1m). It needs rasterio
(`pip install rasterio`), which is this script's alone: nothing in the game depends on it.

- The ground is the 1 m model averaged to 2 m, the import's own spacing.
- The surface is 1 m at source. Tiles in the `near` range (where trees are found one by one) carry
  it resampled to 0.5 m, so the tree finder's sizes hold; the rest carry one point every 4 m, which
  is all the backdrop's forest share needs.
"""
import os, sys, zipfile
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='2')
import numpy as np, rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

MOSAIC = '/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/2_4-mosaic-1m-{}.tif'
CRS = 'EPSG:2955'  # NAD83(CSRS) / UTM zone 11N: metres, north up, as LV95 is for the Swiss sites
out = sys.argv[1]
e0, e1, n0, n1, ne0, ne1, nn0, nn1 = map(int, sys.argv[2:10])
os.makedirs(out, exist_ok=True)


def read(kind, te, tn, res, how):
    """A km square at `res` m, row 0 at its north edge, NaN where there is no survey."""
    with rasterio.open(MOSAIC.format(kind)) as src:
        n = round(1000 / res)
        grid = dict(transform=from_origin(te, tn + 1000, res, res), width=n, height=n)
        with WarpedVRT(src, crs=CRS, resampling=how, src_nodata=src.nodata, nodata=np.nan, **grid) as vrt:
            return vrt.read(1).astype('float64')


def write(name, te, tn, a, res):
    """One 'E N H' line a node (at its cell's centre), under a header line, zipped."""
    n = a.shape[0]
    j, i = np.mgrid[0:n, 0:n]
    h = a
    ok = np.isfinite(h)
    e = te + (i[ok] + 0.5) * res
    north = tn + 1000 - (j[ok] + 0.5) * res
    text = 'X Y Z\n' + ''.join(f'{x:.2f} {y:.2f} {z:.2f}\n' for x, y, z in zip(e.tolist(), north.tolist(), h[ok].tolist()))
    with zipfile.ZipFile(os.path.join(out, name + '.xyz.zip'), 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(name + '.xyz', text)
    return int(ok.sum())


for te in range(e0, e1 + 1):
    for tn in range(n0, n1 + 1):
        tile = f'{te}-{tn}'
        got = write(f'hrdem_{tile}_2_2955', te * 1000, tn * 1000, read('dtm', te * 1000, tn * 1000, 2, Resampling.average), 2)
        near = ne0 <= te <= ne1 and nn0 <= tn <= nn1
        if near:
            write(f'hrdem-surface_{tile}_0.5_2955', te * 1000, tn * 1000, read('dsm', te * 1000, tn * 1000, 0.5, Resampling.bilinear), 0.5)
        else:
            write(f'hrdem-surface_{tile}_0.5_2955', te * 1000, tn * 1000, read('dsm', te * 1000, tn * 1000, 4, Resampling.nearest), 4)
        print(tile, f'{got / 2500:.0f}% surveyed', 'near' if near else '', flush=True)
