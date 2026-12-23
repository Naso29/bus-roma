"""Strade OSM di Roma con i tag (corsie) dalla distribuzione Daylight su S3 anonimo."""
import pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa, math, os, sys
from multiprocessing import Pool
def qk(lon, lat, z):
    s = math.sin(math.radians(lat)); x = int((lon + 180) / 360 * 2**z); y = int((0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * 2**z)
    return "".join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))
Z = 11; PRE = sorted({qk(12.18 + i * 0.01, 41.62 + j * 0.01, Z) for i in range(73) for j in range(55)})
def fai(a):
    path, g = a; out = f"osm/{os.path.basename(path)}_{g}.parquet"
    if os.path.exists(out): return 0
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    t = pq.ParquetFile(s3.open_input_file(path), pre_buffer=True).read_row_group(g, columns=["geometry_id", "quadkey", "class", "subclass", "original_source_tags", "names", "wkt"])
    m = pc.is_in(pc.utf8_slice_codeunits(t["quadkey"], 0, Z), value_set=pa.array(PRE))
    r = t.filter(m); pq.write_table(r, out + ".tmp"); os.rename(out + ".tmp", out); return r.num_rows
if __name__ == "__main__":
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    ff = sorted(i.path for i in s3.get_file_info(fs.FileSelector("daylight-openstreetmap/earth/release=v1.58/theme=road")) if i.is_file)
    lav = [(p, g) for p in ff for g in range(pq.ParquetFile(s3.open_input_file(p)).metadata.num_row_groups)]
    print(len(PRE), len(lav), flush=True); n = 0
    with Pool(5) as po:
        for k, x in enumerate(po.imap_unordered(fai, lav)): n += x; print(k, n, flush=True)
    print("FINE", n, flush=True)
