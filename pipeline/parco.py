"""Parco vetture: dalla matricola che il bus trasmette nel feed al modello, alla lunghezza e ai posti.

Fonti, lette il 25/12/2026:
- matricole, modelli e lunghezze: "Trasporti a Roma", sito indipendente di appassionati che tiene una scheda
  per ogni gruppo di vetture (https://romaatac.altervista.org/mezzi-di-roma/); i gruppi storici coincidono con
  tplitalia.it e con Wikipedia.
- posti (seduti + in piedi, di omologazione): le stesse schede, tranne
  Solaris Urbino 18 = 162 (presentazione del 24/4/2024, romatoday.it e ferrovie.info),
  Citaro C2 Hybrid Atac 701-800 = 105 (comunicato Daimler Truck del 9/6/2021),
  Citaro C2 Hybrid Atac 801-918 = 24 seduti + 79 in piedi (trasporti-italia.com, 16/6/2023).
  Dove la scheda dà due allestimenti (per esempio 102 o 106) si usa la media; "circa N" si usa com'è.
  None = la fonte non dà i posti: la vettura conta per la lunghezza ma non per la media dei posti.
Sono elencati solo i gruppi che compaiono nel feed. Le matricole fuori da questi intervalli restano "non riconosciute"."""
import json

# (modello, gestore, lunghezza in metri, posti, [intervalli di matricole])
PARCO = [
    ("Solaris Urbino 18", "Atac", 17.9, 162, [(101, 210)]),
    ("Indcar Mobi", "Atac", 8.2, 34, [(241, 303)]),
    ("Iveco Urbanway 18", "Atac", 17.9, 170, [(551, 590)]),
    ("Iveco E-Way 18", "Atac", 18.0, None, [(601, 615)]),
    ("Tecnobus Gulliver", "Atac", 5.3, 30, [(631, 690)]),
    ("Mercedes Citaro C2 Hybrid", "Atac", 12.1, 105, [(701, 800)]),
    ("Mercedes Citaro C2 Hybrid", "Atac", 12.1, 103, [(801, 918)]),
    ("Menarinibus Citymood 10", "Atac", 10.6, 85, [(1301, 1320)]),
    ("Menarinibus Citymood 12", "Atac", 12.1, 104, [(2101, 2175), (2201, 2241), (2601, 2697), (2701, 2937)]),
    ("Menarinibus Citymood 12 a metano", "Atac", 12.1, 104, [(2301, 2325), (2401, 2466), (2471, 2577)]),
    ("Iveco Urbanway 12", "Atac", 12.0, 100, [(3301, 3430), (3471, 3485)]),
    ("Solaris Urbino 12 a metano", "Atac", 12.0, 97, [(3501, 3822)]),
    ("Iveco E-Way 12", "Atac", 12.1, 87, [(5000, 5409)]),
    ("Ford Transit Custom", "Atac", 5.3, None, [(5816, 5817)]),
    ("Solaris Trollino 18 (filobus)", "Atac", 18.0, None, [(8501, 8530)]),
    ("BredaMenarinibus Avancity+ HTB (filobus)", "Atac", 17.8, 135, [(8601, 8645)]),
    ("King Long PEV9", "privati", 9.0, None, [(7402, 7402)]),
    ("King Long PEV8", "privati", 8.0, 58, [(7410, 7490), (7630, 7644)]),
    ("King Long PEV12", "privati", 12.0, 75, [(7401, 7401), (7500, 7552), (7595, 7597), (7650, 7685), (9999, 9999)]),
    ("King Long E12", "privati", 12.2, 75, [(7700, 7729)]),
    ("King Long E10", "privati", 10.5, 73, [(7730, 7744), (9998, 9998)]),
    ("Iveco Urbanway 12", "privati", 12.0, None, [(9900, 9979)]),
    ("Temsa Avenue Plus", "Troiani", 12.0, None, [("A442", "A446"), ("A540", "A541")]),
    ("Mercedes Sprinter Electric", "Troiani", 7.0, None, [("A493", "A494")]),
    ("Mercedes Citaro C2 Hybrid", "Troiani", 12.1, 108, [("A500", "A539"), ("A713", "A747")]),
    ("Mercedes eCitaro", "Troiani", 12.1, 88, [("A600", "A664")]),
    ("BMC Neocity 8.5", "Troiani", 8.5, None, [("A710", "A712")]),
]


def modello(v):
    """Indice in PARCO della vettura con questa matricola, -1 se non riconosciuta."""
    v = str(v).strip().upper()
    if not v or v == "NAN": return -1
    n = int(v) if v.isdigit() else None
    for i, (_, _, _, _, rr) in enumerate(PARCO):
        for a, b in rr:
            if isinstance(a, int):
                if n is not None and a <= n <= b: return i
            elif n is None and len(v) == len(a) and a <= v <= b: return i
    return -1


def scrivi(rif):
    (rif / "parco.json").write_text(json.dumps([{"n": m, "g": g, "m": lun, "p": p} for m, g, lun, p, _ in PARCO], ensure_ascii=False, separators=(",", ":")))
