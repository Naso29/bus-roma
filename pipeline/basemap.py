#!/usr/bin/env python3
"""Una tantum: mappa di base da Overture Maps (OpenStreetMap e altri) -> web/public/base.pmtiles."""
import sys, json, subprocess, pyarrow.parquet as pq, shapely, numpy as np
src, out = sys.argv[1], sys.argv[2]
def nd(name, f, tol=0):
    t = pq.read_table(f"{src}/ov_{name}.parquet").to_pandas(); n = 0
    with open(f"{src}/{name}.ndjson", "w") as h:
        for r in t.itertuples():
            q = f(r)
            if not q: continue
            layer, props, mn = q
            nome = r.names["primary"] if r.names is not None and r.names.get("primary") else None
            if nome: props["n"] = nome
            h.write(json.dumps({"type": "Feature", "tippecanoe": {"layer": layer, "minzoom": mn}, "properties": props, "geometry": json.loads(shapely.to_geojson(shapely.from_wkb(r.geometry)))}) + "\n"); n += 1
    print(name, n)
Z = {"motorway": 8, "trunk": 8, "primary": 9, "secondary": 10, "tertiary": 11, "residential": 13, "unclassified": 13, "living_street": 13, "pedestrian": 14}
nd("segment", lambda r: ("ferrovia", {"c": r._2 if False else "f"}, 10) if r.subtype == "rail" and getattr(r, "_1", 1) is not None and r[2] in ("standard_gauge", "narrow_gauge") else (("strade", {"c": r[2]}, Z[r[2]]) if r.subtype == "road" and r[2] in Z else None))
nd("water", lambda r: ("acqua", {"c": r[1]}, 8 if r[1] in ("river", "ocean", "lake", "sea") or r[1] == "water" else 12) if r[1] != "physical" else None)
nd("land_use", lambda r: ("verde", {"c": r[1]}, 9) if r[1] in ("park", "protected", "recreation", "agriculture", "golf", "cemetery") and r[1] not in ("agriculture",) else None)
nd("division", lambda r: ("luoghi", {"c": r[1]}, 9 if r[1] == "locality" else 11) if r[1] in ("locality", "neighborhood", "macrohood", "microhood", "borough") else None)
subprocess.run(["tippecanoe", "-f", "-o", out, "-Z8", "-z14", "--drop-densest-as-needed", "--simplification=6", "-q", "--clip-bounding-box=12.18,41.62,12.90,42.16"] + [f"{src}/{n}.ndjson" for n in ("segment", "water", "land_use", "division")], check=True)
