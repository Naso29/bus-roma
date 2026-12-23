#!/usr/bin/env python3
"""Una tantum (da rifare quando cambia la rete): per ogni tratto tra due fermate consecutive,
quanta parte corre su strade con almeno due corsie nel senso di marcia del bus, secondo OpenStreetMap.

  python3 corsie.py GTFS.zip cartella_osm_parquet public/dati/rif/corsie.json

Esce {"a>b": [metri, quota con >=2 corsie senza preferenziale, quota già preferenziale, quota senza dato, via]}.
"""
import sys, json, glob, zipfile, re, numpy as np, pandas as pd, shapely, pyarrow.parquet as pq, pyarrow as pa
from aggrega import metri, bello
gtfs, osm, out = sys.argv[1:4]
z = zipfile.ZipFile(gtfs); leggi = lambda n, **k: pd.read_csv(z.open(n), dtype=str, **k)
# --- strade OSM percorribili dai bus
t = pa.concat_tables([pq.read_table(f) for f in glob.glob(osm + "/*.parquet")]).to_pandas()
def leggi_tag(v):
    try: return json.loads(v)
    except Exception:   # il campo _relations ha virgolette annidate non valide: si toglie
        try: return json.loads(re.sub(r'"_relations":"\[.*?\]"(,|(?=\}))', "", v, flags=re.S))
        except Exception: return {}
tag = t.original_source_tags.map(leggi_tag); hw = tag.map(lambda q: q.get("highway"))
ok = hw.isin(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "busway", "service", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"])
t, tag = t[ok].reset_index(drop=True), tag[ok].reset_index(drop=True)
geo = shapely.from_wkt(t.wkt.to_numpy()); xy = shapely.get_coordinates(geo); n = shapely.get_num_coordinates(geo)
x, y = metri(xy[:, 0], xy[:, 1]); vie = shapely.linestrings(np.c_[x, y], indices=np.repeat(np.arange(len(geo)), n))
num = lambda v: int(re.match(r"\d+", v).group()) if v and re.match(r"\d+", v) else None
def corsie(q):
    """(corsie generali in avanti, indietro, preferenziale in avanti, indietro); None = dato mancante."""
    ris_ = q.get("highway") == "busway" or (q.get("access") == "no" or q.get("motor_vehicle") in ("no", "private")) and (q.get("bus") in ("yes", "designated") or q.get("psv") in ("yes", "designated"))
    if ris_: return (0, 0, True, True)   # sede riservata
    senso = q.get("oneway") in ("yes", "1", "true") or q.get("junction") == "roundabout"
    conta = lambda k: sum(x in ("yes", "designated") for x in q.get(k, "").split("|"))
    pf = (num(q.get("lanes:psv:forward")) or 0) + (num(q.get("lanes:bus:forward")) or 0) + conta("psv:lanes:forward") + conta("bus:lanes:forward") + (q.get("busway:right") == "lane") + (q.get("busway:both") == "lane") + (q.get("busway") in ("lane", "yes"))
    pb = (num(q.get("lanes:psv:backward")) or 0) + (num(q.get("lanes:bus:backward")) or 0) + conta("psv:lanes:backward") + conta("bus:lanes:backward") + (q.get("busway:left") == "lane") + (q.get("busway:both") == "lane") + (q.get("busway") == "opposite_lane")
    pt = (num(q.get("lanes:psv")) or 0) + (num(q.get("lanes:bus")) or 0) + conta("psv:lanes") + conta("bus:lanes")
    if senso: pf += pt
    elif pt: pf += (pt + 1) // 2; pb += (pt + 1) // 2   # senza verso: si assume una per parte
    tot, av, ind = num(q.get("lanes")), num(q.get("lanes:forward")), num(q.get("lanes:backward"))
    if senso: av, ind = (tot if av is None else av), 0
    elif tot is not None:
        if av is None: av = tot // 2 if ind is None else tot - ind
        if ind is None: ind = tot - av
    # "lanes" conta anche le corsie riservate: le tolgo da quelle generali
    return (None if av is None else max(0, av - pf), None if ind is None else max(0, ind - pb), pf > 0, pb > 0)
C = tag.map(corsie); nomi = t.names.map(lambda v: (lambda m_: m_.group(1) if m_ else None)(re.search(r'"local":"((?:[^"\\\\]|\\\\.)*)"', v or "")))
alb = shapely.STRtree(vie)
# --- tratti tra fermate consecutive: una corsa per ogni sequenza di fermate
st = leggi("stop_times.txt", usecols=["trip_id", "stop_id", "stop_sequence"]); st["q"] = st.stop_sequence.astype(int)
tr = leggi("trips.txt").set_index("trip_id"); st = st.sort_values(["trip_id", "q"])
st["b"] = st.groupby("trip_id").stop_id.shift(-1); cop = st.dropna(subset=["b"]).drop_duplicates(["stop_id", "b"])
sh = leggi("shapes.txt"); sh["q"] = sh.shape_pt_sequence.astype(int); sh = sh.sort_values(["shape_id", "q"])
sx, sy = metri(sh.shape_pt_lon.astype(float).to_numpy(), sh.shape_pt_lat.astype(float).to_numpy()); sh["x"], sh["y"] = sx, sy
forme = {k: shapely.linestrings(g[["x", "y"]].to_numpy()) for k, g in sh.groupby("shape_id") if len(g) > 1}
S = leggi("stops.txt").set_index("stop_id"); px, py = metri(S.stop_lon.astype(float).to_numpy(), S.stop_lat.astype(float).to_numpy()); P = dict(zip(S.index, shapely.points(px, py)))
ris, PASSO = {}, 15
for r in cop.itertuples():
    f = forme.get(tr.shape_id.get(r.trip_id))
    if f is None or r.stop_id not in P or r.b not in P: continue
    da, a = shapely.line_locate_point(f, P[r.stop_id]), shapely.line_locate_point(f, P[r.b])
    if a - da < 30: continue
    dd = np.arange(da + PASSO / 2, a, PASSO); pt = shapely.line_interpolate_point(f, dd); p2 = shapely.line_interpolate_point(f, np.minimum(dd + 5, f.length))
    dir_ = np.c_[shapely.get_x(p2) - shapely.get_x(pt), shapely.get_y(p2) - shapely.get_y(pt)]
    i_, j_ = alb.query(pt, predicate="dwithin", distance=14)
    stato = np.zeros(len(pt), int); via = {}   # 0 senza dato, 1 due corsie libere, 2 già preferenziale, 3 una corsia
    meglio = np.full(len(pt), 99.0)
    for i, j in zip(i_, j_):
        g = vie[j]; s0 = shapely.line_locate_point(g, pt[i]); a0, a1 = shapely.line_interpolate_point(g, max(0, s0 - 3)), shapely.line_interpolate_point(g, min(g.length, s0 + 3))
        v = np.array([shapely.get_x(a1) - shapely.get_x(a0), shapely.get_y(a1) - shapely.get_y(a0)]); nv, nd_ = np.hypot(*v), np.hypot(*dir_[i])
        if nv == 0 or nd_ == 0: continue
        cos = float(v @ dir_[i]) / nv / nd_
        if abs(cos) < 0.85: continue   # strada non parallela al percorso
        av, ind, pa_, pi_ = C[j]; avanti = cos > 0
        if not avanti and tag[j].get("oneway") in ("yes", "1", "true") and not pi_: continue   # contromano
        d_ = shapely.distance(g, pt[i])
        if d_ >= meglio[i]: continue
        meglio[i] = d_; n_, pr = (av, pa_) if avanti else (ind, pi_)
        stato[i] = 2 if pr else 0 if n_ is None else 1 if n_ >= 2 else 3
        via[i] = nomi[j]
    L = len(pt); nn = pd.Series([v for v in via.values() if v]).mode()
    ris[f"{r.stop_id}>{r.b}"] = [int(round(a - da)), round(float((stato == 1).mean()), 2), round(float((stato == 2).mean()), 2), round(float((stato == 0).mean()), 2), bello(nn.iloc[0]) if len(nn) else ""]
json.dump(ris, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
v = np.array([q[:4] for q in ris.values()], float); w = v[:, 0]
print(len(ris), "tratti;", "km", round(w.sum() / 1000), "| due corsie", round((w * v[:, 1]).sum() / w.sum(), 3), "| già preferenziale", round((w * v[:, 2]).sum() / w.sum(), 3), "| senza dato", round((w * v[:, 3]).sum() / w.sum(), 3))
