#!/usr/bin/env python3
"""Aggiornamento quotidiano: scarica dall'archivio Drive i giorni non ancora elaborati
e rigenera i file del sito. Variabili d'ambiente: DRIVE_URL, DRIVE_TOKEN.

    python pipeline/aggiorna.py --out public/dati [--rifai AAAAMMGG ...]

Un giorno di servizio si chiude con le corse dopo mezzanotte, che stanno nella cartella
del giorno successivo. Per l'ultimo giorno dell'archivio quella cartella non c'è ancora: si usano
le ore già raccolte, che il server invia ogni mattina nella cartella "parziale"
(server/drive_parziale.sh). Se mancano, il giorno resta aperto e si rielabora quando arriva il seguente."""
import argparse, base64, json, os, re, shutil, sys, tempfile
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).parent))
import aggrega

VERSIONE = 4    # cresce quando l'elaborazione cambia: i giorni già fatti con una versione vecchia si rifanno (2 = vetture.json, 3 = festivi infrasettimanali, 4 = frequenze sulla mediana dei feriali)


def segreto(nome):
    """Valore di una variabile d'ambiente, tollerando spazi, virgolette o il prefisso "URL=" / "TOKEN=" incollati per errore."""
    v = os.environ[nome].strip().strip('"\'')
    return re.sub(r"^(DRIVE_)?(URL|TOKEN)\s*=\s*", "", v).strip().strip('"\'')


def api(**p):
    # gli errori non devono mai riportare l'indirizzo o il token: i registri di GitHub sono pubblici
    try:
        r = requests.get(segreto("DRIVE_URL"), params={"token": segreto("DRIVE_TOKEN"), **p}, timeout=300)
    except requests.RequestException as e:
        raise SystemExit(f"Archivio non raggiungibile ({type(e).__name__})") from None
    if r.status_code != 200: raise SystemExit(f"L'archivio ha risposto {r.status_code}")
    return r


def scarica(files, day, name, dest):
    parti = sorted((f["name"].rpartition(".")[2], f["id"]) for f in files if f["day"] == day and f["name"].rpartition(".")[0] == name)
    if not parti: return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(dest, "wb") as h:
        for _, i in parti: h.write(base64.b64decode(api(id=i).text))
    return True


def parziale(files):
    """Le ore già raccolte del giorno in corso: (giorno, {file: [id dei pezzi]}), oppure None se l'invio manca o non è finito.
    giorno.txt elenca i pezzi di quell'invio con le loro dimensioni; in cartella possono restare pezzi di invii vecchi."""
    qui = [f for f in files if f["day"] == "parziale"]
    elenchi = [base64.b64decode(api(id=f["id"]).text).decode().split() for f in qui if f["name"] == "giorno.txt.00"]
    elenchi = [e for e in elenchi if e and re.fullmatch(r"\d{8}", e[0])]
    if not elenchi: return None
    righe = max(elenchi, key=lambda e: e[0]); pezzi = defaultdict(list)
    for nome, peso in zip(righe[1::2], righe[2::2]):
        f = [x for x in qui if x["name"] == nome and x["size"] == int(peso)]
        if not f: return None
        pezzi[nome.rpartition(".")[0]].append((nome, f[-1]["id"]))
    return (righe[0], pezzi) if {"posizioni.parquet", "passaggi.parquet"} <= set(pezzi) else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", default="public/dati"); ap.add_argument("--rifai", nargs="*", default=[])
    a = ap.parse_args(); out = Path(a.out)
    if os.environ.get("GITHUB_ACTIONS"):
        for n in ("DRIVE_URL", "DRIVE_TOKEN"): print(f"::add-mask::{segreto(n)}")
    files = api().json()["files"]
    giorni = sorted({f["day"] for f in files if re.fullmatch(r"\d{8}", f["day"]) and f["name"].startswith("posizioni")})
    gtfs = sorted({f["name"].rpartition(".")[0] for f in files if f["day"] == "static"})
    fatti = {p.parent.name: json.loads(p.read_text()) for p in (out / "giorni").glob("*/meta.json")}
    # il parziale serve solo se è proprio il giorno dopo l'ultimo in archivio
    par = parziale(files) if giorni else None
    if par and par[0] != (datetime.strptime(giorni[-1], "%Y%m%d") + timedelta(days=1)).strftime("%Y%m%d"): par = None
    # da fare: giorni nuovi, quelli richiesti, quelli elaborati quando mancava ancora il giorno dopo,
    # e quelli chiusi con le sole ore del mattino seguente, appena arriva la cartella intera
    todo = [g for g in giorni if g not in fatti or g in a.rifai or fatti[g].get("v", 1) < VERSIONE or (not fatti[g].get("chiuso") and (giorni[giorni.index(g) + 1:] or par)) or (fatti[g].get("provvisorio") and giorni[giorni.index(g) + 1:])]
    tmp = Path(tempfile.mkdtemp())
    for g in todo:
        i = giorni.index(g); dopo = giorni[i + 1] if i + 1 < len(giorni) else None
        for d in filter(None, (g, dopo)):
            for n in ("posizioni.parquet", "passaggi.parquet"):
                if not (tmp / d / n).exists(): scarica(files, d, n, tmp / d / n)
        provvisorio = dopo is None and par is not None
        if provvisorio:
            dopo = par[0]
            for n, pezzi in par[1].items():
                (tmp / dopo).mkdir(parents=True, exist_ok=True)
                with open(tmp / dopo / n, "wb") as h:
                    for _, i in sorted(pezzi): h.write(base64.b64decode(api(id=i).text))
        # orario valido quel giorno: l'ultima versione salvata entro la mattina, altrimenti la prima disponibile
        prima = [z for z in gtfs if re.search(r"_(\d{8})_?", z).group(1) <= g]
        z = (prima or gtfs)[-1 if prima else 0]
        if not (tmp / z).exists(): scarica(files, "static", z, tmp / z)
        m = aggrega.elabora(g, tmp, tmp / z, Path(__file__).parent.parent / "geo/zone.geojson", out)
        m["chiuso"] = dopo is not None; m["v"] = VERSIONE
        if provvisorio: m["provvisorio"] = True      # chiuso con le ore raccolte fino al mattino: si rifà con la cartella intera
        (out / "giorni" / g / "meta.json").write_text(json.dumps(m))
        # si tengono su disco solo le cartelle che servono al giorno seguente
        for d in tmp.glob("2*"):
            if d.name < g: shutil.rmtree(d)
    aggrega.indice(out)
    print("elaborati:", todo or "nessuno", "| ore già raccolte del giorno dopo:", par[0] if par else "non disponibili")


if __name__ == "__main__":
    main()
