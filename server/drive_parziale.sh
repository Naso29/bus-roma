#!/usr/bin/env bash
# Invia a Google Drive, nella cartella "parziale", le ore già raccolte del giorno in corso.
# Servono al sito per chiudere il giorno prima: le corse dopo mezzanotte stanno nella cartella
# del giorno seguente, che altrimenti arriverebbe in archivio solo la mattina successiva.
# Non tocca i file della raccolta. Config: /etc/gtfsrt-drive.conf (URL=..., TOKEN=...).
# Uso (ogni mattina, in coda a drive_upload.sh nella stessa riga di cron): drive_parziale.sh [/srv/gtfs_rt] [AAAAMMGG]
set -uo pipefail
source "${CONF:-/etc/gtfsrt-drive.conf}"
export TZ=Europe/Rome
DATA=${1:-/srv/gtfs_rt}; APP=${APP:-/opt/gtfs_roma}; oggi=${2:-$(date +%Y%m%d)}
TMP=$(mktemp -d); trap 'rm -rf $TMP' EXIT
"$APP/venv/bin/python" - "$DATA/$oggi" "$TMP" <<'PY' || { echo "parziale $oggi: niente da inviare" >&2; exit 1; }
import sys
from pathlib import Path
import pandas as pd

d, out = Path(sys.argv[1]), Path(sys.argv[2])
def leggi(pref):
    pezzi = []
    for f in sorted(d.glob(pref + "_*.parquet")):
        try: pezzi.append(pd.read_parquet(f))
        except Exception: pass          # file che la raccolta sta ancora scrivendo
    return pd.concat(pezzi) if pezzi else pd.DataFrame()
vp, tu = leggi("vp"), leggi("tu")
if vp.empty or tu.empty: sys.exit(1)
vp.to_parquet(out / "posizioni.parquet", compression="zstd")
# come nella compattazione di fine giornata: l'ultima previsione per corsa e fermata
tu = tu.sort_values("feed_ts").groupby(["trip_id", "start_date", "stop_seq"]).tail(1)
tu = tu.merge(vp.groupby("trip_id").feed_ts.max().rename("trip_last_seen"), on="trip_id", how="left")
tu["consolidato"] = tu.feed_ts < tu.trip_last_seen
tu.to_parquet(out / "passaggi.parquet", compression="zstd")
PY
invia() {  # $1 file  $2 nome in Drive
  local r
  for _ in 1 2 3; do
    r=$(base64 -w0 "$1" | curl -sSL --max-time 300 -H 'Content-Type: text/plain' --data-binary @- \
        "$URL?token=$TOKEN&day=parziale&name=$2")
    [[ $r == *'"ok":true'* ]] && return 0; echo "errore parziale/$2" >&2; sleep 30
  done
  return 1
}
# pezzi da 8 MB (limite di Apps Script); l'elenco con il giorno e le dimensioni parte per ultimo,
# così chi scarica sa quali pezzi appartengono a questo invio
echo "$oggi" > "$TMP/giorno.txt"
for n in posizioni.parquet passaggi.parquet; do
  split -b 8M -d -a 2 "$TMP/$n" "$TMP/$n."
  for p in "$TMP/$n".[0-9][0-9]; do
    invia "$p" "$(basename "$p")" || exit 1
    echo "$(basename "$p") $(stat -c %s "$p")" >> "$TMP/giorno.txt"
  done
done
invia "$TMP/giorno.txt" giorno.txt.00 || exit 1
echo "$(date -Is) caricato parziale $oggi: $(du -ch "$TMP"/*.parquet | tail -1 | cut -f1)"
