#!/usr/bin/env python3
"""Una tantum: confini ISTAT 2021 di zone urbanistiche e municipi di Roma -> geo/*.geojson.
Uso: python geografia.py <cartella R12_21 estratta> <modulo roma_bus nel PYTHONPATH>"""
import json, sys
import shapely
from pathlib import Path
from roma_bus import data
s = data.load_sezioni(sys.argv[1]); out = Path(__file__).parent.parent / "geo"
z = data.zone_urbanistiche(s).sort_values("COM_ASC3").reset_index(drop=True)
m = data.municipi(s)
def salva(g, props, nome, tol):
    g = g.copy(); g["geometry"] = shapely.set_precision(shapely.coverage_simplify(g.geometry.values, tol), 0.5) if tol else g.geometry
    g = g.to_crs(4326)
    fc = {"type": "FeatureCollection", "features": [{"type": "Feature", "id": int(props(r)["id"]), "properties": props(r), "geometry": json.loads(shapely.to_geojson(shapely.set_precision(r.geometry, 1e-5)))} for r in g.itertuples()]}
    (out / nome).write_text(json.dumps(fc, separators=(",", ":"), ensure_ascii=False)); print(nome, len(fc["features"]), (out / nome).stat().st_size)
salva(z, lambda r: {"id": int(r.COM_ASC3) , "nome": r.zona_urb, "mun": int(r.municipio), "pop": int(r.POP21), "km2": round(r.area_km2, 2)}, "zone.geojson", 12)
salva(m, lambda r: {"id": int(r.municipio), "nome": r.nome, "pop": int(r.POP21), "km2": round(r.area_km2, 2)}, "municipi.geojson", 12)
