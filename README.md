# Roma con i mezzi

Mappa di tutte le linee bus di Roma con la scheda di servizio di ciascuna, dall'archivio GTFS-Realtime.

- `pipeline/aggrega.py` trasforma una giornata dell'archivio nei JSON di `public/dati` (colonne in `COLONNE`) e aggiorna il profilo delle linee (`rif/linee.json`: corse all'ora in punta e morbida, km, minuti, residenti a 300 m).
- `pipeline/aggiorna.py` scarica da Drive i giorni nuovi (variabili `DRIVE_URL`, `DRIVE_TOKEN`) e li elabora.
- `pipeline/geografia.py`, `pipeline/basemap.py`: una tantum, confini ISTAT e mappa di base. `geo/popolazione.npz`: residenti ISTAT 2021 su punti a 50 m.
- `web/`: sito statico (Preact, MapLibre). `cd web && npm ci && node build.mjs ../dist && cp -r ../public/dati ../dist/`.
- `.github/workflows/aggiorna.yml`: ogni mattina elabora i giorni nuovi e li salva nel repository (secret `DRIVE_URL`, `DRIVE_TOKEN`). Poi costruisce il sito (`node build.mjs ../dist pages`) e lo pubblica su GitHub Pages, su romaconimezzi.it.
- `web/accesso.json`: impronta della password dell'anteprima. Finché c'è, il sito chiede la password e dice ai motori di ricerca di non mostrarlo; cancellandolo il sito è aperto a tutti. Ferma chi capita per caso, non protegge i dati.
- Indirizzi diretti: `/301` per una linea, `/municipio/15`, `/preferenziali`.
