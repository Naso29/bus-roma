#!/usr/bin/env python3
"""Trasforma una giornata dell'archivio GTFS-RT di Roma nei file JSON letti dal sito.

    python pipeline/aggrega.py --giorno 20261221 --archivio arch --gtfs gtfs.zip --out public/dati

Per ogni giorno di servizio scrive:
  giorni/G/linee.json    linea x direzione x ora
  giorni/G/zone.json     linea x zona urbanistica x ora
  giorni/G/fermate.json  linea x direzione x fermata
  giorni/G/corse_NN.json orario grafico (tutte le corse), linee divise in 16 gruppi
Tutte le colonne sono SOMME: si possono aggregare per qualunque periodo o filtro e
fare i rapporti alla fine. Significato delle colonne in COLONNE.
"""
import bisect, argparse, json, re, statistics, zipfile, zlib
from pathlib import Path
import sys; sys.path.insert(0, str(Path(__file__).parent))
import parco

import numpy as np
import pandas as pd
import shapely

TZ = "Europe/Rome"
GRUPPI = 16
COLONNE = {
    "hn": "intervalli tra due bus consecutivi misurati alla fermata (dalle 6 alle 22, dove il feed registra quasi tutti i passaggi)",
    "hc": "di cui bus in coda: arriva a meno di un quarto dell'intervallo previsto (o entro un minuto) dal precedente",
    "hb": "di cui buchi certi: oltre il doppio dell'intervallo previsto e almeno 10 minuti, senza passaggi previsti privi di GPS in mezzo",
    "hi": "di cui buchi incerti: come sopra, ma in mezzo c'era almeno una corsa prevista senza GPS",
    "ps": "passaggi programmati valutabili (raccolta attiva durante la corsa)",
    "pv": "di cui di corse viste nel feed in tempo reale",
    "po": "passaggi reali registrati",
    "wr": "attesa reale integrata nel tempo (minuti x minuti): wr/tr = attesa media",
    "tr": "minuti su cui e' integrata wr",
    "wp": "come wr, sull'orario programmato",
    "tp": "minuti su cui e' integrata wp",
    "wm": "come wr, supponendo passate in orario tutte le corse mai viste nel feed (limite inferiore)",
    "tm": "minuti su cui e' integrata wm",
    "ct": "corse in orario (solo linee.json), per ora di partenza dal capolinea",
    "cs": "di cui valutabili: raccolta attiva durante la corsa",
    "cv": "di cui viste nel feed in tempo reale",
    "dn": "passaggi con scostamento dall'orario noto",
    "da": "di cui in anticipo di oltre 1 minuto",
    "dr": "di cui in ritardo di oltre 5 minuti",
    "on": "passaggi con affollamento noto",
    "of": "di cui solo posti in piedi o bus pieno",
    "km": "km percorsi tra fermate consecutive registrate",
    "mi": "minuti impiegati a percorrerli",
}
MIS = [c for c in COLONNE if c not in ("ct", "cs", "cv")]


def leggi_gtfs(path, giorno):
    """Corse bus attive nel giorno, con orari e geometrie."""
    with zipfile.ZipFile(path) as z:
        rd = lambda n, **k: pd.read_csv(z.open(n), dtype=str, keep_default_na=False, **k)
        routes = rd("routes.txt").merge(rd("agency.txt")[["agency_id", "agency_name"]], on="agency_id", how="left")
        trips, stops, cd = rd("trips.txt"), rd("stops.txt"), rd("calendar_dates.txt")
        att = set(cd[(cd.date == giorno) & (cd.exception_type == "1")].service_id)
        if "calendar.txt" in z.namelist():
            c = rd("calendar.txt"); dow = pd.Timestamp(giorno).day_name().lower()
            att |= set(c[(c.start_date <= giorno) & (c.end_date >= giorno) & (c[dow] == "1")].service_id)
        att -= set(cd[(cd.date == giorno) & (cd.exception_type == "2")].service_id)
        bus = routes[routes.route_type == "3"]
        tutte = trips[trips.route_id.isin(bus.route_id)].merge(bus[["route_id", "route_short_name", "agency_name"]], on="route_id")
        t = tutte[tutte.service_id.isin(att)]
        import pyarrow as pa, pyarrow.csv as pc, pyarrow.compute as pcc
        tb = pc.read_csv(z.open("stop_times.txt"), convert_options=pc.ConvertOptions(
            include_columns=["trip_id", "stop_id", "stop_sequence", "departure_time"],
            column_types={"trip_id": pa.string(), "stop_id": pa.string(), "stop_sequence": pa.int32(), "departure_time": pa.string()}))
        st = tb.filter(pcc.is_in(tb["trip_id"], pa.array(t.trip_id))).to_pandas()
        x = st.departure_time.str.split(":", expand=True).astype(int)
        st["dep"] = x[0] * 3600 + x[1] * 60 + x[2]
        st = st.drop(columns="departure_time").rename(columns={"stop_sequence": "seq"})
        with z.open("shapes.txt") as f:
            sh = pd.read_csv(f, dtype={"shape_id": str}).sort_values(["shape_id", "shape_pt_sequence"])
        sh = sh[sh.shape_id.isin(tutte.shape_id)]
    stops["lat"], stops["lon"] = stops.stop_lat.astype(float), stops.stop_lon.astype(float)
    return bus, tutte, t, stops, st, sh


ROMANI = re.compile(r"^(?=[IVXL])(XL|L?X{0,3})(IX|IV|V?I{0,3})$")
SIGLE = {"FS", "FL", "MA", "MB", "MC", "GRA", "FR", "RM", "INPS", "ATAC", "RAI", "CTO", "FAO", "CNR", "ENEA", "LUISS", "IFO", "IDI", "USA"}
MINUSCOLE = {"di", "del", "della", "dello", "dei", "degli", "delle", "da", "dal", "e", "a", "al", "alla", "in", "il", "la", "le", "lo", "d", "de"}


FESTE = {"0101", "0106", "0425", "0501", "0602", "0629", "0815", "1004", "1101", "1208", "1225", "1226"}   # le stesse di web/src/dati.js


def festivo(giorno):
    """Domenica, festa nazionale, patrono di Roma o lunedì dell'Angelo: quel giorno vale l'orario festivo."""
    d = pd.Timestamp(giorno)
    a = d.year; G = a % 19; C = a // 100; H = (C - C // 4 - (8 * C + 13) // 25 + 19 * G + 15) % 30
    I = H - (H // 28) * (1 - (29 // (H + 1)) * ((21 - G) // 11)); J = (a + a // 4 + I + 2 - C + C // 4) % 7; Lq = I - J
    m = 3 + (Lq + 40) // 44; pasqua = pd.Timestamp(a, m, Lq + 28 - 31 * (m // 4))
    return d.dayofweek == 6 or d.strftime("%m%d") in FESTE or d.normalize() == pasqua + pd.Timedelta(days=1)


def bello(s):
    """I nomi del GTFS sono tutti maiuscoli: 'P.ZA CAVOUR' -> 'P.za Cavour'."""
    k = [0]
    def f(m):
        w = m.group(0); k[0] += 1
        if any(c.isdigit() for c in w) or w in SIGLE or ROMANI.match(w): return w
        if len(w) <= 2 and m.start() > 1 and s[m.start() - 1] == "." and s[m.start() - 2].isalpha(): return w.lower()   # P.ZA -> P.za
        return w.lower() if w.lower() in MINUSCOLE and k[0] > 1 else w.capitalize()
    s = " ".join(s.split())
    return re.sub(r"[^\s/().\-']+", f, s)


def metri(lon, lat):
    """Proiezione piana locale, sufficiente per distanze dentro Roma."""
    return np.asarray(lon) * 111320 * np.cos(np.radians(41.9)), np.asarray(lat) * 110950


def zone_fermate(stops, geo):
    """Zona urbanistica di ogni fermata; -1 fuori dal comune."""
    fc = json.loads(Path(geo).read_text())["features"]
    pol = shapely.from_geojson([json.dumps(f["geometry"]) for f in fc])
    ids = np.array([f["properties"]["id"] for f in fc])
    pt = shapely.points(stops.lon, stops.lat)
    out = np.full(len(stops), -1)
    a, b = shapely.STRtree(pol).query(pt, predicate="intersects")
    out[a] = ids[b]
    return dict(zip(stops.stop_id, out))


def attesa(ev, lo, hi, ore_ok, tmax=3 * 3600):
    """Integra l'attesa del prossimo bus per chi arriva a caso, ora per ora.
    ev: DataFrame [g, t] con g = gruppo linea/direzione/fermata. Ritorna g, h, w, m."""
    ev = ev.sort_values(["g", "t"])
    g, t = ev.g.to_numpy(), ev.t.to_numpy(float)
    ok = (g[1:] == g[:-1]) & (t[1:] > t[:-1]) & (t[1:] - t[:-1] <= tmax)
    g, a, b = g[1:][ok], t[:-1][ok], t[1:][ok]
    s, e = np.maximum(a, lo[g]), np.minimum(b, hi[g])
    k = e > s; g, b, s, e = g[k], b[k], s[k], e[k]
    h0 = (s // 3600).astype(int); n = np.ceil(e / 3600).astype(int) - h0
    i = np.repeat(np.arange(len(g)), n)
    h = h0[i] + np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)
    s2, e2, b2 = np.maximum(s[i], h * 3600), np.minimum(e[i], (h + 1) * 3600), b[i]
    w = ((b2 - s2) ** 2 - (b2 - e2) ** 2) / 2 / 3600
    k = ore_ok[np.clip(h, 0, 35)]
    return pd.DataFrame({"g": g[i][k], "h": h[k], "w": w[k], "m": (e2 - s2)[k] / 60})


def elabora(giorno, arch, gtfs, geo, out):
    out = Path(out); arch = Path(arch)
    bus, tutte, trips, stops, st, sh = leggi_gtfs(gtfs, giorno)
    base = int(pd.Timestamp(giorno + " 12:00", tz=TZ).timestamp()) - 12 * 3600
    dopo = (pd.Timestamp(giorno) + pd.Timedelta(days=1)).strftime("%Y%m%d")
    cart = [arch / d for d in (giorno, dopo) if (arch / d / "posizioni.parquet").exists()]
    vp = pd.concat([pd.read_parquet(c / "posizioni.parquet", columns=["feed_ts", "ts", "vehicle", "lat", "lon", "trip_id", "route_id", "start_date", "direction_id", "stop_seq", "occupancy"]) for c in cart], ignore_index=True)
    # --- copertura della raccolta, minuto per minuto dell'orario di servizio
    m = np.unique((vp.feed_ts.unique() - base) // 60)
    att = np.zeros(36 * 60, bool); att[m[(m >= 0) & (m < len(att))]] = True
    cop = att.reshape(36, 60).mean(1); ore_ok = cop >= 0.7
    cum = np.r_[0, np.cumsum(att)]
    vp = vp[vp.start_date == giorno]
    # --- soste alle fermate: il feed non le segnala, quindi si conta il tempo in cui il bus è entro 30 m da una fermata
    # (ogni campione di posizione pesa il tempo fino al campione dopo, circa 30 secondi)
    fermi = vp.drop_duplicates(["vehicle", "ts"]).sort_values(["vehicle", "ts"])
    fermi["w"] = (fermi.groupby("vehicle").ts.shift(-1) - fermi.ts).clip(upper=90).fillna(32)
    fermi = fermi[["trip_id", "stop_seq", "ts", "w", "lat", "lon"]]
    tu = pd.concat([pd.read_parquet(c / "passaggi.parquet") for c in cart], ignore_index=True)
    tu = tu[(tu.start_date == giorno) & (tu.rel == 0) & (tu.trip_rel != 3)].sort_values("feed_ts")
    fine = vp.groupby("trip_id").feed_ts.max()
    tu = tu.drop_duplicates(["trip_id", "stop_seq"], keep="last")
    tu = tu[tu.feed_ts < tu.trip_id.map(fine)]          # la fermata e' uscita dal feed: bus passato
    # --- anagrafica delle corse: dal GTFS, altrimenti dal feed
    nome = dict(zip(bus.route_id, bus.route_short_name))
    gest = dict(zip(bus.route_short_name, bus.agency_name))
    info = trips.set_index("trip_id")[["route_short_name", "direction_id", "shape_id"]]
    viste = vp.drop_duplicates("trip_id").set_index("trip_id")
    viste = viste[viste.route_id.isin(nome)]
    # orario affidabile solo se riconosce quasi tutte le corse viste nel feed
    ricon = viste.index.isin(info.index).mean()
    prog = bool(ricon >= 0.85)
    fuori = viste[~viste.index.isin(info.index)]
    extra = pd.DataFrame({"route_short_name": fuori.route_id.map(nome), "direction_id": fuori.direction_id.astype(int).astype(str), "shape_id": ""}, index=fuori.index)
    if not prog:
        info = info[info.index.isin(viste.index)]; st = st[st.trip_id.isin(info.index)]
    info = pd.concat([info, extra])
    linee = sorted(info.route_short_name.unique()); L = {l: i for i, l in enumerate(linee)}
    info["l"] = info.route_short_name.map(L); info["d"] = info.direction_id.astype(int)
    # --- vetture: quale modello ha fatto ogni corsa, dalla matricola trasmessa
    vt = viste[viste.index.isin(info.index)]
    vt = pd.DataFrame({"l": info.l.reindex(vt.index).to_numpy(), "m": vt.vehicle.map(parco.modello).to_numpy()})
    vetture = {linee[int(l)]: {str(int(m)): int(n) for m, n in g.m.value_counts().items()} for l, g in vt.groupby("l")}
    zona = zone_fermate(stops, geo)
    X, Y = metri(stops.lon, stops.lat); PX = dict(zip(stops.stop_id, X)); PY = dict(zip(stops.stop_id, Y))
    # --- passaggi: programmati + reali, una riga per corsa e fermata
    tu = tu[tu.trip_id.isin(info.index) & tu.stop_id.isin(zona)]
    r = tu[["trip_id", "stop_seq", "stop_id", "time", "delay"]].rename(columns={"stop_seq": "seq"})
    r["t"] = r.time - base
    p = st.merge(r[["trip_id", "seq", "stop_id", "t", "delay"]], on=["trip_id", "seq"], how="outer", suffixes=("", "_r"))
    p["stop_id"] = p.stop_id.fillna(p.stop_id_r)
    p["dep"] = p.dep.fillna(p.t - p.delay)
    bad = (p.t - p.dep).abs() > 5400
    p.loc[bad, "t"] = np.nan
    # corse con scostamento mediano oltre 15' in anticipo: bus abbinato alla corsa sbagliata
    med = (p.t - p.dep).groupby(p.trip_id).median(); p.loc[p.trip_id.isin(med[med < -900].index), "t"] = np.nan
    p = p.join(info[["l", "d", "shape_id"]], on="trip_id").sort_values(["trip_id", "seq"]).reset_index(drop=True)
    p["z"] = p.stop_id.map(zona)
    p["rt"] = p.t.notna()
    p["h"] = (p.dep // 3600).astype(int).clip(0, 35)
    p["hr"] = np.where(p.rt, p.t.fillna(0) // 3600, p.h).astype(int).clip(0, 35)
    # corsa valutabile: raccolta attiva per almeno il 70% della sua durata
    g = p.groupby("trip_id").dep.agg(["min", "max"])
    a = np.clip(g["min"] // 60, 0, 2158).astype(int); b = np.clip(g["max"] // 60 + 1, a + 1, 2160).astype(int)
    val = pd.Series((cum[b] - cum[a]) / (b - a) >= 0.7, index=g.index)
    sched = set(st.trip_id) if prog else set()
    vis = set(viste.index)
    inprog = p.trip_id.isin(sched) & p.trip_id.map(val)
    p["ps"] = inprog.astype(int); p["pv"] = (inprog & p.trip_id.isin(vis)).astype(int)
    p["po"] = p.rt.astype(int)
    dl = (p.t - p.dep) / 60
    p["dn"] = p.po; p["da"] = (dl < -1).astype(int); p["dr"] = (dl > 5).astype(int)
    # affollamento all'arrivo alla fermata (0-2 posti a sedere, 3-6 in piedi/pieno, 7/-1 ignoto)
    oc = vp[vp.occupancy.between(0, 6)].drop_duplicates(["trip_id", "stop_seq"], keep="last")
    oc = oc.set_index(["trip_id", "stop_seq"]).occupancy
    o = oc.reindex(pd.MultiIndex.from_frame(p[["trip_id", "seq"]])).to_numpy()
    p["on"] = ((o >= 0) & p.rt).astype(int); p["of"] = ((o >= 3) & p.rt).astype(int)
    # distanza lungo il percorso: distanza tra fermate riportata alla lunghezza del tracciato
    x, y = p.stop_id.map(PX).to_numpy(), p.stop_id.map(PY).to_numpy()
    same = np.r_[False, p.trip_id.to_numpy()[1:] == p.trip_id.to_numpy()[:-1]]
    seg = np.where(same, np.hypot(np.diff(x, prepend=x[0]), np.diff(y, prepend=y[0])), 0)
    sx, sy = metri(sh.shape_pt_lon, sh.shape_pt_lat); sid = sh.shape_id.to_numpy()
    sl = pd.Series(np.where(np.r_[False, sid[1:] == sid[:-1]], np.hypot(np.diff(sx, prepend=sx[0]), np.diff(sy, prepend=sy[0])), 0)).groupby(sid).sum()
    tot = pd.Series(seg).groupby(p.trip_id.to_numpy()).sum()
    f = (info.shape_id.map(sl) / tot).reindex(tot.index).clip(1, 2).fillna(1.25)
    p["seg"] = seg * p.trip_id.map(f).to_numpy()
    p["dist"] = p.groupby("trip_id").seg.cumsum()
    tt = p.t.to_numpy(); dt = np.r_[np.nan, np.diff(tt)]
    ok = same & np.isfinite(dt) & (dt > 0) & (dt < 3600) & (p.seq.to_numpy() > 2)
    v = np.where(ok, p.seg / np.where(ok, dt, 1), 0)
    ok &= (v < 25)
    p["km"] = np.where(ok, p.seg / 1000, 0); p["mi"] = np.where(ok, dt / 60, 0)
    # --- attese
    p["g"] = p.groupby(["l", "d", "stop_id"]).ngroup()
    G = p.drop_duplicates("g").set_index("g")[["l", "d", "stop_id", "z"]]
    ng = len(G); inf = np.full(ng, np.nan)
    def est(q, c):
        k = q.groupby("g")[c].agg(["min", "max"]).reindex(range(ng)); return k["min"].to_numpy(float), k["max"].to_numpy(float)
    R = p[p.rt]; S = p[p.trip_id.isin(sched)]
    if prog:
        # l'attesa si misura solo dove il feed ha registrato almeno l'80% dei passaggi delle
        # corse viste: un passaggio non registrato sembrerebbe un bus mai passato
        cg = p.groupby("g")[["pv", "po"]].sum(); buoni = set(cg.index[cg.po >= 0.8 * cg.pv])
        R, S = R[R.g.isin(buoni)], S[S.g.isin(buoni)]
    lo, hi = est(R, "t")
    if prog:
        l2, h2 = est(S, "dep"); lo, hi = np.maximum(lo, l2), np.minimum(hi, h2)
    lo, hi = np.nan_to_num(lo, nan=0), np.nan_to_num(hi, nan=-1)
    ar = attesa(R[["g", "t"]], lo, hi, ore_ok).rename(columns={"w": "wr", "m": "tr"})
    ap = attesa(S[["g", "dep"]].rename(columns={"dep": "t"}), lo, hi, ore_ok).rename(columns={"w": "wp", "m": "tp"}) if prog else ar.iloc[:0].rename(columns={"wr": "wp", "tr": "tp"})
    if prog:
        U = pd.concat([R[["g", "t"]], S[~S.trip_id.isin(vis)][["g", "dep"]].rename(columns={"dep": "t"})])
        am = attesa(U, lo, hi, ore_ok).rename(columns={"w": "wm", "m": "tm"})
    else:
        am = ap.rename(columns={"wp": "wm", "tp": "tm"})
    # --- bus in coda e buchi: intervallo tra due passaggi reali consecutivi alla stessa fermata, contro quello previsto
    coda = pd.DataFrame(columns=["g", "h", "hn", "hc", "hb", "hi"]); buchi = {}
    if prog:
        ev = pd.concat([R[["g", "t"]].assign(r=1), S[S.t.isna()][["g", "dep"]].rename(columns={"dep": "t"}).assign(r=0)]).dropna(subset=["t"]).sort_values(["g", "t"])   # r=0: passaggio previsto senza GPS
        ev["senza"] = (1 - ev.r).groupby(ev.g).cumsum()
        rr_ = ev[ev.r == 1].copy(); rr_["hw"] = rr_.groupby("g").t.diff(); rr_["buio"] = rr_.groupby("g").senza.diff() > 0
        rr_["h"] = (rr_.t // 3600).astype(int); nprev = S.assign(h=(S.dep // 3600).astype(int)).groupby(["g", "h"]).size().rename("np_")
        rr_ = rr_.join(nprev, on=["g", "h"]).dropna(subset=["hw", "np_"]); rr_["hs"] = 3600 / rr_.np_
        rr_ = rr_[(rr_.h >= 6) & (rr_.h < 22) & (rr_.hw < 3 * 3600) & ore_ok[rr_.h.clip(0, 35)]]
        rr_["hn"] = 1; rr_["hc"] = ((rr_.hw <= np.maximum(60, 0.25 * rr_.hs)) & (rr_.hs >= 240)).astype(int)
        lungo_ = (rr_.hw >= 2 * rr_.hs) & (rr_.hw >= 600); rr_["hb"] = (lungo_ & ~rr_.buio).astype(int); rr_["hi"] = (lungo_ & rr_.buio).astype(int)
        coda = rr_.groupby(["g", "h"])[["hn", "hc", "hb", "hi"]].sum().reset_index()
        peggio_ = rr_[rr_.hb == 1].join(G, on="g").sort_values("hw").drop_duplicates("l", keep="last")   # il buco certo più lungo di ogni linea
        buchi = {linee[r.l]: [int(round(r.hw / 60)), str(r.stop_id), int(r.t - r.hw), int(r.d)] for r in peggio_.itertuples()}
    # --- tabelle: misure programmate all'ora programmata, reali all'ora reale
    pezzi = [p[["l", "d", "stop_id", "z", "h", "ps", "pv"]],
             p[p.rt][["l", "d", "stop_id", "z", "hr", "po", "dn", "da", "dr", "on", "of", "km", "mi"]].rename(columns={"hr": "h"})]
    for q in (ar, ap, am, coda):
        pezzi.append(q.join(G, on="g").drop(columns="g"))
    T = pd.concat(pezzi, ignore_index=True)
    for c in MIS:
        T[c] = T[c].fillna(0) if c in T else 0
    dest = out / "giorni" / giorno; dest.mkdir(parents=True, exist_ok=True)
    # corse intere: almeno metà delle fermate della corsa più lunga di linea e direzione (fuori le uscite e i rientri in deposito)
    nfer = p.groupby("trip_id").seq.size(); lung = p.drop_duplicates("trip_id").set_index("trip_id")[["l", "d"]].assign(n=nfer)
    intere = set(lung.index[lung.n >= 0.5 * lung.groupby(["l", "d"]).n.transform("max")])
    corse = p[p.trip_id.isin(intere)].drop_duplicates("trip_id").assign(cs=lambda q: q.ps, cv=lambda q: q.pv, ct=lambda q: q.trip_id.isin(sched).astype(int)).groupby(["l", "d", "h"])[["cs", "cv", "ct"]].sum()
    def scrivi(nomef, chiavi, tab, extra=()):
        tab = tab[(tab[MIS + list(extra)] != 0).any(axis=1)].reset_index()
        o = {"linee": linee, "righe": len(tab), "col": {}}
        for c in list(chiavi) + list(extra) + MIS:
            o["col"][c] = tab[c].tolist() if tab[c].dtype == object or c == "stop_id" else np.rint(tab[c] * (10 if c in ("km", "mi") else 1)).astype(int).tolist()
        (dest / nomef).write_text(json.dumps(o, separators=(",", ":")))
        return len(tab)
    n = [scrivi("linee.json", ["l", "d", "h"], T.groupby(["l", "d", "h"])[MIS].sum().join(corse, how="outer").fillna(0), ("cs", "cv", "ct")),
         scrivi("zone.json", ["l", "z", "h"], T.groupby(["l", "z", "h"])[MIS].sum()),
         scrivi("fermate.json", ["l", "d", "stop_id"], T.groupby(["l", "d", "stop_id"])[MIS].sum())]
    # --- orari reali coerenti lungo la corsa: un bus non può passare prima a valle che a monte.
    # Si tiene la più lunga sequenza di passaggi in ordine di tempo; gli altri si interpolano sulla distanza.
    tt = p.t.to_numpy(float).copy(); dm = p.dist.to_numpy(float); tenuti = ~np.isnan(tt)
    lim = np.flatnonzero(np.r_[True, ~same[1:], True])
    for i, j in zip(lim[:-1], lim[1:]):
        o = np.flatnonzero(tenuti[i:j]) + i
        if len(o) < 2 or (np.diff(tt[o]) >= 0).all(): continue
        v = tt[o]; code, prec, pos = [], [-1] * len(o), []
        for k, x in enumerate(v):   # sottosequenza non decrescente più lunga
            c = bisect.bisect_right(code, x)
            if c == len(code): code.append(x); pos.append(k)
            else: code[c] = x; pos[c] = k
            prec[k] = pos[c - 1] if c else -1
        k = pos[-1]; buoni_ = []
        while k >= 0: buoni_.append(k); k = prec[k]
        b = o[buoni_[::-1]]; fuori = np.setdiff1d(o, b); tenuti[fuori] = False
        dentro = fuori[(fuori > b[0]) & (fuori < b[-1])]
        tt[fuori] = np.nan; tt[dentro] = np.interp(dm[dentro], dm[b], tt[b]) if (np.diff(dm[b]) >= 0).all() else np.interp(dentro, b, tt[b])
    # --- velocità tra fermate consecutive, per ora: secondi e passaggi (solo coppie di passaggi entrambi misurati)
    cop_ = tenuti[:-1] & tenuti[1:] & same[1:]; dtt = tt[1:] - tt[:-1]; ddm = dm[1:] - dm[:-1]
    cop_ &= (ddm > 30) & (dtt >= 0) & (dtt < 1800) & (ddm / np.maximum(dtt, 1) < 25)
    ix = np.flatnonzero(cop_)
    V = pd.DataFrame({"l": p.l.to_numpy()[ix], "d": p.d.to_numpy()[ix], "a": p.stop_id.to_numpy()[ix], "b": p.stop_id.to_numpy()[ix + 1], "h": (tt[ix] // 3600).astype(int), "s": dtt[ix], "m": ddm[ix]})
    V = V.groupby(["l", "d", "a", "b", "h"]).agg(s=("s", "sum"), n=("s", "size"), m=("m", "median")).reset_index()
    # secondi di sosta alla fermata di arrivo del tratto (non al capolinea finale)
    pos = p[["trip_id", "seq", "stop_id"]].assign(x=p.stop_id.map(PX), y=p.stop_id.map(PY), ultima=np.r_[~same[1:], True])
    fx, fy = metri(fermi.lon.to_numpy(), fermi.lat.to_numpy()); pezzi = []
    for k in (0, -1):   # la fermata verso cui va e quella appena lasciata
        q = fermi.assign(seq=fermi.stop_seq + k, fx=fx, fy=fy).merge(pos, on=["trip_id", "seq"])
        pezzi.append(q[(np.hypot(q.fx - q.x, q.fy - q.y) <= 30) & (q.seq > 1) & ~q.ultima])
    fe = pd.concat(pezzi).drop_duplicates(["trip_id", "ts"])
    fe["l"] = fe.trip_id.map(info.l); fe["d"] = fe.trip_id.map(info.d); fe["h"] = ((fe.ts - base) // 3600).astype(int); fe["b"] = fe.stop_id.astype(str)
    V = V.merge(fe.groupby(["l", "d", "b", "h"]).w.sum().rename("f").reset_index(), on=["l", "d", "b", "h"], how="left"); V["f"] = np.minimum(V.f.fillna(0), 0.9 * V.s)
    tg = [dict() for _ in range(GRUPPI)]
    for li, g in V.groupby("l"):
        l = linee[li]; tg[zlib.crc32(l.encode()) % GRUPPI][l] = {"d": g.d.astype(int).tolist(), "a": g.a.tolist(), "b": g.b.tolist(), "h": g.h.tolist(), "s": np.rint(g.s).astype(int).tolist(), "n": g.n.tolist(), "m": np.rint(g.m).astype(int).tolist(), "f": np.rint(g.f).astype(int).tolist()}
    for i, q in enumerate(tg): (dest / f"tratti_{i:02d}.json").write_text(json.dumps(q, separators=(",", ":")))
    (dest / "buchi.json").write_text(json.dumps(buchi, separators=(",", ":")))
    # --- strade: tutte le linee insieme, per coppia di fermate e fascia (mattina 7-10, giorno 10-16, pomeriggio 16-20, sera 21-23):
    # secondi in movimento e passaggi. Serve per la graduatoria delle strade dove una preferenziale farebbe guadagnare di più.
    V["k"] = np.select([V.h.between(7, 9), V.h.between(10, 15), V.h.between(16, 19), V.h.between(21, 22)], [0, 1, 2, 3], -1); V["mv"] = V.s - V.f
    W = V[V.k >= 0].groupby(["a", "b", "k"]).agg(mv=("mv", "sum"), n=("n", "sum")).unstack("k").reindex(columns=pd.MultiIndex.from_product([["mv", "n"], range(4)]), fill_value=0).fillna(0)
    W = W[(W["n"][[0, 1, 2]].sum(axis=1) >= 6)]
    (dest / "strade.json").write_text(json.dumps({"a": W.index.get_level_values(0).tolist(), "b": W.index.get_level_values(1).tolist(), "mv": np.rint(W["mv"].to_numpy()).astype(int).T.tolist(), "n": W["n"].to_numpy().astype(int).T.tolist()}, separators=(",", ":")))
    # --- orario grafico: per corsa, orari programmati e scostamenti (decine di secondi)
    gruppi = [dict() for _ in range(GRUPPI)]
    dep = np.rint(p.dep.to_numpy() / 10).astype(int)
    rr = np.where(~np.isnan(tt), np.rint((np.nan_to_num(tt) - p.dep.to_numpy()) / 10), 99999).astype(int)
    dist = np.rint(p.dist.to_numpy() / 10).astype(int)
    tid, sid2, ll, dd = p.trip_id.to_numpy(), p.stop_id.to_numpy(), p.l.to_numpy(), p.d.to_numpy()
    for i, j in zip(lim[:-1], lim[1:]):
        if j - i < 3: continue
        l = linee[ll[i]]; q = gruppi[zlib.crc32(l.encode()) % GRUPPI].setdefault(l, {"percorsi": [], "corse": [], "_": {}})
        k = (dd[i], tuple(sid2[i:j]))
        if k not in q["_"]:
            q["_"][k] = len(q["percorsi"]); q["percorsi"].append({"d": int(dd[i]), "f": list(k[1]), "m": dist[i:j].tolist()})
        r_ = rr[i:j]; s_ = 1 if tid[i] in vis else (0 if val[tid[i]] else 2)
        c = [q["_"][k], int(dep[i]), np.diff(dep[i:j]).tolist(), s_]
        if (r_ != 99999).any(): c.append([None if v == 99999 else int(v) for v in r_])
        q["corse"].append(c)
    for i, q in enumerate(gruppi):
        for v in q.values(): v.pop("_")
        (dest / f"corse_{i:02d}.json").write_text(json.dumps(q, separators=(",", ":")))
    meta = {"giorno": giorno, "orario": prog, "riconosciute": round(float(ricon), 3), "copertura": [round(float(c), 2) for c in cop[:30]],
            "gtfs": Path(gtfs).name, "corse_viste": len(vis), "corse_programmate": len(sched), "passaggi_reali": int(p.rt.sum()),
            "fermate_misurate": round(len(buoni) / max(1, int((cg.pv > 0).sum())), 3) if prog else None}
    (dest / "meta.json").write_text(json.dumps(meta))
    (dest / "vetture.json").write_text(json.dumps(vetture, separators=(",", ":")))
    # --- anagrafica (aggiornata a ogni giorno elaborato, senza perdere linee e fermate passate)
    rif = out / "rif"; rif.mkdir(parents=True, exist_ok=True)
    def unisci(nomef, nuovo):
        f = rif / nomef; old = json.loads(f.read_text()) if f.exists() else {}
        old.update(nuovo); f.write_text(json.dumps(old, separators=(",", ":"), ensure_ascii=False, allow_nan=False)); return old
    usate = set(p.stop_id)
    perc = {}
    for (l_, d_), q in p[p.trip_id.isin(st.trip_id) if len(st) else p.rt].groupby(["l", "d"]):
        k_ = q.groupby("trip_id").size(); t_ = q[q.trip_id == k_.idxmax()]
        perc.setdefault(linee[l_], {})[str(d_)] = t_.stop_id.tolist()
    unisci("percorsi.json", perc)
    unisci("fermate.json", {s.stop_id: [bello(s.stop_name), round(s.lon, 5), round(s.lat, 5), int(zona[s.stop_id])] for s in stops.itertuples() if s.stop_id in usate})
    cap = {}
    tv = tutte.groupby(["route_short_name", "direction_id"])
    for (l, d), q in tv:
        if l in L: cap.setdefault(l, {})[d] = bello(q.trip_headsign.mode().iat[0])
    # profilo di ogni linea: frequenza in punta, lunghezza, durata della corsa, residenti a 300 m dalle fermate
    T0 = st.groupby("trip_id").dep.agg(["min", "max"]).join(info[["route_short_name", "direction_id", "shape_id"]])
    T0["n"] = st.groupby("trip_id").size(); T0 = T0[T0.n >= 0.5 * T0.groupby(["route_short_name", "direction_id"]).n.transform("max")]
    T0["dur"] = (T0["max"] - T0["min"]) / 60; T0["km"] = T0.shape_id.map(sl) / 1000
    ndir = T0.groupby("route_short_name").direction_id.nunique()   # corse all'ora per direzione, media delle direzioni
    pun = T0[(T0["min"] >= 7 * 3600) & (T0["min"] < 9 * 3600)].groupby(["route_short_name", "direction_id"]).size().groupby("route_short_name").sum() / ndir / 2
    mor = T0[(T0["min"] >= 9 * 3600) & (T0["min"] < 13 * 3600)].groupby(["route_short_name", "direction_id"]).size().groupby("route_short_name").sum() / ndir / 4
    med = T0.groupby(["route_short_name", "direction_id"])[["dur", "km"]].median()
    pz = np.load(Path(geo).parent / "popolazione.npz"); qx, qy = metri(pz["lon"], pz["lat"]); alb = shapely.STRtree(shapely.points(qx, qy))
    ferm = p.drop_duplicates(["l", "stop_id"]); fx, fy = ferm.stop_id.map(PX).to_numpy(), ferm.stop_id.map(PY).to_numpy()
    a_, b_ = alb.query(shapely.points(fx, fy), predicate="dwithin", distance=300)
    vic = pd.DataFrame({"l": ferm.l.to_numpy()[a_], "q": b_}).drop_duplicates(); popl = pd.Series(pz["pop"][vic.q.to_numpy()]).groupby(vic.l.to_numpy()).sum()
    popm = pd.Series(pz["pop"][vic.q.to_numpy()]).groupby([vic.l.to_numpy(), pz["mun"][vic.q.to_numpy()]]).sum()   # residenti serviti per municipio
    # La funzione di una linea si legge sull'orario dei feriali. Un festivo infrasettimanale ha l'orario della domenica (il 25/12/2026,
    # venerdì, aveva abbassato quasi tutte le linee) e certi feriali hanno un orario ridotto (vigilia di Natale): ogni feriale salva
    # le sue corse all'ora, e il valore di riferimento è la mediana degli ultimi dieci feriali in archivio.
    feriale = bool(pd.Timestamp(giorno).dayofweek < 5 and not festivo(giorno) and prog)
    vecchie = json.loads((rif / "linee.json").read_text()) if (rif / "linee.json").exists() else {}
    fp = dest / "punta.json"
    if feriale: fp.write_text(json.dumps({l: [round(float(np.nan_to_num(pun.get(l, 0))), 2), round(float(np.nan_to_num(mor.get(l, 0))), 2)] for l in linee}, separators=(",", ":")))
    elif fp.exists(): fp.unlink()
    tipico = {}
    for f in sorted(dest.parent.glob("*/punta.json"))[-10:]:
        for l, x in json.loads(f.read_text()).items(): tipico.setdefault(l, []).append(x)
    tipico = {l: [statistics.median_high([x[0] for x in v]), statistics.median_high([x[1] for x in v])] for l, v in tipico.items()}
    if feriale:   # residenti con una fermata entro 300 m, e con una fermata di una linea da almeno 4 corse l'ora all'ora di punta
        mun_ = pz["mun"]; tutti = np.bincount(mun_, weights=pz["pop"], minlength=16)
        def somma(qq): q_ = np.unique(qq); return np.bincount(mun_[q_], weights=pz["pop"][q_], minlength=16)
        freq_ = {L[l] for l in linee if tipico.get(l, [0])[0] >= 4}
        vicini, frequenti = somma(vic.q.to_numpy()), somma(vic.q.to_numpy()[vic.l.isin(freq_).to_numpy()])
        (rif / "municipi.json").write_text(json.dumps({str(i): {"pop": int(round(tutti[i], -1)), "vicino": int(round(vicini[i], -1)), "frequente": int(round(frequenti[i], -1))} for i in range(1, 16)}))
    def profilo(l):
        o = {"gestore": gest.get(l, ""), "capolinea": cap.get(l, {})}
        v = vecchie.get(l, {})
        if l in tipico: o["punta"], o["morbida"] = tipico[l]
        elif "punta" not in v:   # linea mai comparsa in un feriale: vale l'orario di oggi
            o["punta"] = round(float(np.nan_to_num(pun.get(l, 0))), 2) if prog else None; o["morbida"] = round(float(np.nan_to_num(mor.get(l, 0))), 2) if prog else None
        else: o["punta"], o["morbida"] = v["punta"], v.get("morbida")
        if l in med.index.get_level_values(0):
            m_ = med.loc[l]; o["min"] = {d: round(float(x), 1) for d, x in m_.dur.items()}; o["km"] = {d: round(float(x), 2) for d, x in m_.km.items() if x == x}
        elif "min" in v: o["min"], o["km"] = v["min"], v.get("km", {})
        o["pop"] = int(round(popl.get(L[l], 0), -1))
        o["mun"] = {int(k): int(round(x)) for k, x in popm.loc[L[l]].items() if x >= 1} if L[l] in popm.index.get_level_values(0) else {}
        return o
    unisci("linee.json", {l: profilo(l) for l in linee})
    xy = {k: q for k, q in sh.groupby("shape_id")[["shape_pt_lon", "shape_pt_lat"]]}
    tr = {}
    for (l, d), q in tv:
        if l not in L: continue
        g_ = xy.get(q.shape_id.mode().iat[0])
        if g_ is None or len(g_) < 2: continue
        ln = shapely.simplify(shapely.LineString(g_.to_numpy()), 0.00004)
        tr.setdefault(l, {})[d] = np.round(shapely.get_coordinates(ln), 5).tolist()
    unisci("tracciati.json", tr)
    print(giorno, "righe", n, meta, flush=True)
    return meta


def indice(out):
    out = Path(out); gg = []
    for f in sorted((out / "giorni").glob("*/meta.json")): gg.append(json.loads(f.read_text()))
    parco.scrivi(out / "rif")
    (out / "indice.json").write_text(json.dumps({"giorni": gg, "colonne": COLONNE, "gruppi": GRUPPI}, ensure_ascii=False))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--giorno", required=True); ap.add_argument("--archivio", default="arch")
    ap.add_argument("--gtfs", required=True); ap.add_argument("--geo", default=str(Path(__file__).parent.parent / "geo/zone.geojson"))
    ap.add_argument("--out", default="public/dati")
    a = ap.parse_args()
    elabora(a.giorno, a.archivio, a.gtfs, a.geo, a.out); indice(a.out)
