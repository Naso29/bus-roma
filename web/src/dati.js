// Caricamento dei file giornalieri e motore di interrogazione.
// Ogni colonna e' una somma: si filtra, si somma, e solo alla fine si fa il rapporto.
export const RADICE = "dati/";
const cache = new Map();
export const json = (u) => {
  if (!cache.has(u)) cache.set(u, fetch(RADICE + u).then((r) => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }).catch((e) => { cache.delete(u); throw e; }));
  return cache.get(u);
};
export const rif = {};
export async function avvia() {
  const [ind, linee, fermate, zone, mun, parco] = await Promise.all([json("indice.json"), json("rif/linee.json"), json("rif/fermate.json"), json("rif/zone.geojson"), json("rif/municipi.geojson"), json("rif/parco.json").catch(() => [])]);
  Object.assign(rif, { ind, linee, fermate, zoneGeo: zone, munGeo: mun, parco });
  rif.giorni = ind.giorni.map((g) => g.giorno);
  rif.meta = Object.fromEntries(ind.giorni.map((g) => [g.giorno, g]));
  rif.zone = Object.fromEntries(zone.features.map((f) => [f.properties.id, f.properties]));
  rif.mun = Object.fromEntries(mun.features.map((f) => [f.properties.id, f.properties]));
  rif.gestori = [...new Set(Object.values(linee).map((l) => l.gestore))].filter(Boolean).sort();
  rif.nomiLinee = Object.keys(linee).sort(ordLinee);
}
export const ordLinee = (a, b) => a.localeCompare(b, "it", { numeric: true });
export const NOMI_GESTORI = { Atac: "Atac", BIS: "BIS", TROIANI: "Troiani", "ATR Mobility": "ATR Mobility", TUSCIA: "Tuscia" };

// ---------- misure ----------
// verso: 1 = valori alti peggiori, -1 = valori bassi peggiori, 0 = neutra
const fmt = (n, d = 1) => n == null || !isFinite(n) ? "–" : n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
export { fmt };
// sotto le 10 ore complessive di osservazione alle fermate l'attesa non viene mostrata
const MIN_MINUTI = 600;
export const MISURE = {
  attesa: { nome: "Attesa media", unita: "min", dec: 1, verso: 1, soglie: [8, 12, 16, 20, 30], num: "wr", den: "tr", rif: "programmata", descr: "minuti che aspetta in media chi arriva alla fermata senza guardare l'orario" },
  programmata: { nome: "Attesa secondo l'orario", unita: "min", dec: 1, verso: 1, soglie: [8, 12, 16, 20, 30], num: "wp", den: "tp", orario: true, descr: "la stessa attesa se tutti i bus passassero come da orario ufficiale" },
  extra: { nome: "Attesa in più", unita: "min", dec: 1, verso: 1, soglie: [1, 3, 5, 8, 12], orario: true, f: (s) => s.trS >= MIN_MINUTI && s.tp ? s.wrS / s.trS - s.wp / s.tp : null, descr: "differenza tra attesa reale e attesa secondo l'orario" },
  servizio: { nome: "Passaggi con GPS", unita: "%", dec: 0, verso: -1, soglie: [95, 90, 80, 70, 50], num: "pv", den: "ps", k: 100, orario: true, descr: "passaggi previsti con posizione GPS trasmessa" },
  pieni: { nome: "Bus pieni", unita: "%", dec: 0, verso: 1, soglie: [5, 10, 20, 30, 45], num: "of", den: "on", k: 100, descr: "passaggi con soli posti in piedi o senza posto, sui bus che lo comunicano" },
  velocita: { nome: "Velocità", unita: "km/h", dec: 1, verso: -1, soglie: [22, 18, 15, 12, 10], num: "km", den: "mi", k: 60, descr: "velocità tra una fermata e l'altra, soste comprese" },
  ritardo: { nome: "Passaggi in ritardo", unita: "%", dec: 0, verso: 1, soglie: [5, 10, 20, 30, 45], num: "dr", den: "dn", k: 100, descr: "passaggi oltre 5 minuti dopo l'orario; gli orari alle fermate intermedie sono poco affidabili" },
  passaggi: { nome: "Passaggi al giorno", unita: "", dec: 0, verso: 0, f: (s) => s.po && s.gg ? s.po / s.gg : null, descr: "passaggi di bus alle fermate registrati, media giornaliera" },
};
MISURE.corse = { nome: "Corse all'ora", unita: "", dec: 1, verso: 0, descr: "corse all'ora, somma delle due direzioni" };
// funzione della linea, letta dalle corse all'ora per direzione nella punta 7-9 di un feriale
export const CLASSI = [
  { nome: "Linea di forza", descr: "almeno una corsa ogni 8 minuti", colore: "#5e0a22", largh: 3.6 },
  { nome: "Linea principale", descr: "una corsa ogni 8-15 minuti", colore: "#9a1b3c", largh: 2.4 },
  { nome: "Linea di collegamento", descr: "una corsa ogni 15-30 minuti", colore: "#c56f84", largh: 1.5 },
  { nome: "Linea locale", descr: "meno di due corse all'ora", colore: "#dba6b3", largh: 1 },
  { nome: "Linea notturna", descr: "in servizio di notte", colore: "#1d3a63", largh: 1.2 },
];
export const classeLinea = (l) => { const p = rif.linee[l]?.punta || 0; return l[0] === "n" ? 4 : p >= 7.5 ? 0 : p >= 4 ? 1 : p >= 2 ? 2 : 3; };
export function valore(m, s) {
  if (!s) return null;
  const M = MISURE[m];
  if (M.f) return M.f(s);
  if (!s[M.den] || (M.den[0] === "t" && s[M.den] < MIN_MINUTI)) return null;
  return (M.k || 1) * s[M.num] / s[M.den];
}
export const abbastanza = (s) => s && s.po >= 20;
// linee viste per meno di meta' delle corse: non si distingue tra corse saltate e bus che non trasmettono
export const pocoVista = (s) => s.ps > 0 && s.pv / s.ps < 0.5;
export const mostra = (m, v) => v == null ? "–" : fmt(v, MISURE[m].dec) + (MISURE[m].unita ? (MISURE[m].unita === "%" ? "%" : " " + MISURE[m].unita) : "");
export const TINTE = ["#f6e4e2", "#ecc0bd", "#dd9296", "#c55f6c", "#9f2f45", "#66142a"];
export const NEUTRE = ["#e4e8ea", "#c3ccd1", "#9aa8b0", "#6f808a", "#475862", "#223039"];
export const VUOTO = "#efefec";
export function classe(m, v, soglie) {
  const M = MISURE[m]; if (v == null) return -1;
  const t = soglie || M.soglie; let i = 0;
  if (M.verso === -1) while (i < t.length && v < t[i]) i++; else while (i < t.length && v >= t[i]) i++;
  return i;
}
export const tinte = (m) => MISURE[m].verso === 0 ? NEUTRE : TINTE;
export function soglieAuto(vals) {
  const v = vals.filter((x) => x != null).sort((a, b) => a - b); if (!v.length) return [1, 2, 3, 4, 5];
  return [1, 2, 3, 4, 5].map((i) => { const x = v[Math.floor(v.length * i / 6)]; const p = 10 ** Math.max(0, Math.floor(Math.log10(x || 1)) - 1); return Math.round(x / p) * p; });
}
export const soglieDi = (m, vals) => MISURE[m].soglie || soglieAuto(vals);

// ---------- tempo ----------
export const dataDi = (g) => new Date(+g.slice(0, 4), +g.slice(4, 6) - 1, +g.slice(6), 12);
export const codice = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
export const piu = (g, n) => { const d = dataDi(g); d.setDate(d.getDate() + n); return codice(d); };
function pasquetta(a) { const f = Math.floor, G = a % 19, C = f(a / 100), H = (C - f(C / 4) - f((8 * C + 13) / 25) + 19 * G + 15) % 30, I = H - f(H / 28) * (1 - f(29 / (H + 1)) * f((21 - G) / 11)), J = (a + f(a / 4) + I + 2 - C + f(C / 4)) % 7, L = I - J, m = 3 + f((L + 40) / 44), d = L + 28 - 31 * f(m / 4); return piu(`${a}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`, 1); }
const FESTE = ["0101", "0106", "0425", "0501", "0602", "0629", "0815", "1004", "1101", "1208", "1225", "1226"];
export const tipoGiorno = (g) => { const d = dataDi(g).getDay(); return d === 0 || FESTE.includes(g.slice(4)) || pasquetta(+g.slice(0, 4)) === g ? "festivi" : d === 6 ? "sabato" : "feriali"; };
export const settimana = (g) => piu(g, -((dataDi(g).getDay() + 6) % 7));
export const dataBreve = (g) => dataDi(g).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
export const dataLunga = (g) => dataDi(g).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
export const mese = (g) => dataDi(g.slice(0, 6) + "01").toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const GS = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
export const parziale = (g) => rif.meta[g].copertura.slice(5, 24).some((c) => c < 0.6);
export const orePresenti = (g) => { const c = rif.meta[g].copertura; let a = 5; while (a < 24 && c[a] < 0.6) a++; let b = 24; while (b > a && c[b - 1] < 0.6) b--; return [a, b]; };
export function giorniDi(F) {
  return rif.giorni.filter((g) => g >= F.da && g <= F.a && (F.tipo === "tutti" || tipoGiorno(g) === F.tipo));
}
export const FASCE = [[5, 7, "Prima mattina"], [7, 9, "Punta del mattino"], [9, 13, "Mattina"], [13, 17, "Pomeriggio"], [17, 20, "Punta della sera"], [20, 24, "Sera"]];
export const fasciaDi = (h) => FASCE.findIndex(([a, b]) => h >= a && h < b);

// ---------- dimensioni ----------
export const DIM = {
  giorno: { nome: "giorno", tempo: true, eti: dataBreve },
  settimana: { nome: "settimana", tempo: true, eti: (k) => "dal " + dataBreve(k) },
  mese: { nome: "mese", tempo: true, eti: (k) => mese(k) },
  giornosett: { nome: "giorno della settimana", tempo: true, eti: (k) => GS[k] },
  ora: { nome: "ora", tempo: true, eti: (k) => String(k % 24) },
  fascia: { nome: "fascia oraria", tempo: true, eti: (k) => FASCE[k] ? `${FASCE[k][0]}–${FASCE[k][1]}` : "notte" },
  linea: { nome: "linea", eti: (k) => k },
  gestore: { nome: "gestore", eti: (k) => NOMI_GESTORI[k] || k },
  municipio: { nome: "municipio", eti: (k) => rif.mun[k] ? rif.mun[k].nome.replace("Municipio ", "Mun. ") : "Fuori Roma" },
  zona: { nome: "quartiere", eti: (k) => rif.zone[k]?.nome || "Fuori Roma" },
  fermata: { nome: "fermata", eti: (k) => rif.fermate[k]?.[0] || k },
};
const SOMME = ["ps", "pv", "po", "wr", "tr", "wp", "tp", "wm", "tm", "dn", "da", "dr", "on", "of", "km", "mi", "cs", "cv", "ct", "hn", "hc", "hb", "hi"];

const cubi = new Map();
function cubo(g, tipo) {
  const k = g + tipo;
  if (!cubi.has(k)) cubi.set(k, json(`giorni/${g}/${tipo}.json`).then((o) => {
    cache.delete(`giorni/${g}/${tipo}.json`);
    const c = { n: o.righe, linee: o.linee, stop: o.col.stop_id };
    for (const x of ["l", "d", "z", "h"]) if (o.col[x]) c[x] = Int32Array.from(o.col[x]);
    for (const x of SOMME) if (o.col[x]) c[x] = Float64Array.from(o.col[x]);
    return c;
  }).catch((e) => { cubi.delete(k); throw e; }));
  return cubi.get(k);
}
export const luogoZone = (l) => !l ? null : l[0] === "m" ? new Set(Object.values(rif.zone).filter((z) => z.mun === +l.slice(1)).map((z) => z.id)) : new Set([+l.slice(1)]);
export const nomeLuogo = (l) => !l ? "tutta Roma" : l[0] === "m" ? rif.mun[l.slice(1)]?.nome : rif.zone[l.slice(1)]?.nome;

/** Somme per chiave. dim e serie sono nomi di DIM (serie facoltativa). Ritorna {chiavi, serie, get(k,s), tot} */
export async function interroga(F, dim, serie) {
  const giorni = giorniDi(F), dims = [dim, serie].filter(Boolean);
  const tipo = F.fermata || dims.includes("fermata") ? "fermate" : F.luogo || dims.includes("zona") || dims.includes("municipio") ? "zone" : "linee";
  const zone = luogoZone(F.luogo), lin = F.linee.length ? new Set(F.linee) : null;
  const cc = await Promise.all(giorni.map((g) => cubo(g, tipo)));
  const M = new Map(), nuovo = () => { const o = { gg: 0, _g: -1, wrS: 0, trS: 0 }; for (const s of SOMME) o[s] = 0; return o; };
  const tot = nuovo();
  giorni.forEach((g, gi) => {
    const c = cc[gi], orario = rif.meta[g].orario;
    const okL = c.linee.map((l) => (!lin || lin.has(l)) && (!F.gestore || rif.linee[l]?.gestore === F.gestore));
    const cols = SOMME.filter((s) => c[s]);
    const chi = (d) => {
      switch (d) {
        case "giorno": return () => g; case "settimana": { const s = settimana(g); return () => s; } case "mese": { const s = g.slice(0, 6) + "01"; return () => s; }
        case "giornosett": { const s = (dataDi(g).getDay() + 6) % 7; return () => s; }
        case "ora": return (i) => c.h[i]; case "fascia": return (i) => fasciaDi(c.h[i]);
        case "dir": return (i) => c.d ? c.d[i] : 0;
        case "linea": return (i) => c.linee[c.l[i]]; case "gestore": return (i) => rif.linee[c.linee[c.l[i]]]?.gestore;
        case "zona": return (i) => c.z[i]; case "municipio": return (i) => rif.zone[c.z[i]]?.mun ?? 0; case "fermata": return (i) => c.stop[i];
        default: return () => "";
      }
    };
    const k1 = chi(dim), k2 = chi(serie);
    const add = (o, i) => {
      if (o._g !== gi) { o._g = gi; o.gg++; }
      for (const s of cols) o[s] += c[s][i];
      if (orario) { o.wrS += c.wr[i]; o.trS += c.tr[i]; }
    };
    for (let i = 0; i < c.n; i++) {
      if (!okL[c.l[i]]) continue;
      if (c.h && (c.h[i] < F.h0 || c.h[i] >= F.h1)) continue;
      if (zone && !(c.z ? zone.has(c.z[i]) : zone.has(rif.fermate[c.stop[i]]?.[3]))) continue;
      if (F.fermata && c.stop[i] !== F.fermata) continue;
      const a = k1(i), b = k2(i);
      let m = M.get(b); if (!m) M.set(b, m = new Map());
      let o = m.get(a); if (!o) m.set(a, o = nuovo());
      add(o, i); add(tot, i);
    }
  });
  const ord = (d) => (a, b) => d === "linea" ? ordLinee(a, b) : a < b ? -1 : a > b ? 1 : 0;
  const ser = [...M.keys()].sort(ord(serie)), chiavi = [...new Set(ser.flatMap((s) => [...M.get(s).keys()]))].sort(ord(dim));
  return { chiavi, serie: ser, get: (k, s = ser[0]) => M.get(s)?.get(k), tot, giorni, tipo };
}
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (s) => { let c = ~0; for (const b of new TextEncoder().encode(s)) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
/** Gruppo di file (corse_NN, tratti_NN) in cui sta una linea; e pulizia della memoria, per la build che scrive tutte le pagine. */
export const gruppoDi = (l) => crc(l) % rif.ind.gruppi;
export const svuota = (re) => { for (const k of [...cache.keys()]) if (re.test(k)) cache.delete(k); };
export const corseDi = async (g, l) => (await json(`giorni/${g}/corse_${String(crc(l) % rif.ind.gruppi).padStart(2, "0")}.json`))[l];

// --- velocità tra fermate e corsie (OpenStreetMap)
export const trattiDi = async (g, l) => (await json(`giorni/${g}/tratti_${String(crc(l) % rif.ind.gruppi).padStart(2, "0")}.json`).catch(() => ({})))[l];
export const ORE_PUNTA_V = [7, 8, 9, 16, 17, 18, 19], ORE_SERA = [21, 22], MIN_PASSAGGI = 3;
/** Per direzione: ora di punta più lenta, tempi in movimento e alle fermate, confronto con la sera, tratti lenti (anche di più fermate), tratti dove una preferenziale è possibile. */
export async function velocita(l, giorni) {
  const fer = giorni.filter((g) => tipoGiorno(g) === "feriali"), gg = fer.length ? fer : giorni;
  const [corsie, percorsi, ...tt] = await Promise.all([json("rif/corsie.json"), json("rif/percorsi.json"), ...gg.map((g) => trattiDi(g, l))]);
  const acc = new Map();
  for (const q of tt) { if (!q) continue; for (let i = 0; i < q.a.length; i++) { const k = q.d[i] + "|" + q.a[i] + ">" + q.b[i]; let o = acc.get(k); if (!o) acc.set(k, o = { m: q.m[i], h: {} }); const x = o.h[q.h[i]] || (o.h[q.h[i]] = [0, 0, 0]); x[0] += q.s[i]; x[1] += q.n[i]; x[2] += q.f ? q.f[i] : 0; } }
  const dir = {};
  for (const [d, P] of Object.entries(percorsi[l] || {})) {
    const chiavi = P.slice(0, -1).map((a, i) => a + ">" + P[i + 1]).filter((k) => acc.has(d + "|" + k)); if (chiavi.length < 3) continue;
    // tempo medio per passaggio: [totale, di cui alla fermata]
    const media = (o, ore) => { let s = 0, n = 0, f = 0; for (const h of ore) if (o.h[h]) { s += o.h[h][0]; n += o.h[h][1]; f += o.h[h][2]; } return n >= MIN_PASSAGGI ? [s / n, f / n] : null; };
    const perOra = ORE_PUNTA_V.map((h) => { let t = 0, n = 0; for (const k of chiavi) { const v = media(acc.get(d + "|" + k), [h]); if (v) { t += v[0]; n++; } } return { h, t, n }; });
    const nmax = Math.max(...perOra.map((x) => x.n)); if (nmax < chiavi.length * 0.7) continue;
    const H = perOra.filter((x) => x.n >= nmax * 0.9).sort((x, y) => y.t / y.n - x.t / x.n)[0].h;
    const segs = chiavi.map((k) => { const o = acc.get(d + "|" + k), [a, b] = k.split(">"), c = corsie[k] || [o.m, 0, 0, 1, ""], p = media(o, [H]), e = media(o, ORE_SERA); if (!p) return null;
      const mp = Math.max(1, p[0] - p[1]), me = e ? Math.max(1, e[0] - e[1]) : null, perso = me == null ? 0 : Math.max(0, mp - me);   // in movimento: punta, sera; tempo perso nel traffico
      return { a, b, m: o.m, tp: p[0], fp: p[1], te: e ? e[0] : null, fe: e ? e[1] : null, mp, me, perso, c2: c[1], pref: c[2], nd: c[3], via: c[4], risp: c[1] >= 0.5 ? perso * c[1] : 0 }; });
    const buoni = segs.filter(Boolean), som = (v, f) => v.reduce((x, y) => x + f(y), 0);
    const T = som(buoni, (x) => x.tp), F = som(buoni, (x) => x.fp), M = som(buoni, (x) => x.m), kmhMov = M / (T - F) * 3.6;
    // tratti lenti: fermate consecutive tutte sotto i tre quarti della velocità media della linea in quell'ora
    const lenti = []; let cur = null;
    for (const x of segs) { const lento = x && x.m / x.mp * 3.6 <= 0.75 * kmhMov; if (lento) { if (!cur) lenti.push(cur = { f: [x.a], m: 0, mp: 0, me: 0, sera: true, perso: 0 }); cur.f.push(x.b); cur.m += x.m; cur.mp += x.mp; cur.perso += x.perso; if (x.me == null) cur.sera = false; else cur.me += x.me; } else cur = null; }
    lenti.forEach((r) => { r.kmh = r.m / r.mp * 3.6; r.kmhS = r.sera && r.me ? r.m / r.me * 3.6 : null; });
    const conSera = buoni.filter((x) => x.te != null);
    dir[d] = { H, T, F, M, kmh: M / T * 3.6, sera: conSera.length >= buoni.length * 0.8 ? { tp: som(conSera, (x) => x.tp), te: som(conSera, (x) => x.te), fp: som(conSera, (x) => x.fp), fe: som(conSera, (x) => x.fe) } : null,
      lenti: lenti.filter((r) => r.m >= 150).sort((x, y) => x.kmh - y.kmh).slice(0, 4), cand: buoni.filter((x) => x.risp >= 5).sort((x, y) => y.risp - x.risp), risp: som(buoni, (x) => x.risp),
      kmDue: som(buoni, (x) => x.m * x.c2) / 1000, kmPref: som(buoni, (x) => x.m * x.pref) / 1000, kmNd: som(buoni, (x) => x.m * x.nd) / 1000 };
  }
  const ds = Object.values(dir), Ttot = ds.reduce((x, y) => x + y.T, 0), Rtot = ds.reduce((x, y) => x + y.risp, 0);
  return { dir, giorni: gg.length, feriali: fer.length > 0, rapporto: Ttot ? (Ttot - Rtot) / Ttot : 1 };
}

// --- municipi e graduatoria delle strade
export const ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
export const munFermata = (id) => rif.zone[rif.fermate[id]?.[3]]?.mun;
export const buchiDi = (g) => json(`giorni/${g}/buchi.json`).catch(() => ({}));
const stradeDi = (g) => json(`giorni/${g}/strade.json`).catch(() => null);
/** Strade con più di una corsia e senza preferenziale, ordinate per ore di bus perse nel traffico in un giorno feriale (7-20).
 *  Il tempo perso è la differenza con la sera (21-23), fermate escluse, per la quota di tratto con più corsie. */
export async function strade(mun) {
  const fer = rif.giorni.filter((g) => tipoGiorno(g) === "feriali").slice(-20), gg = fer.length ? fer : rif.giorni.slice(-20);
  const [corsie, percorsi, ...ss] = await Promise.all([json("rif/corsie.json"), json("rif/percorsi.json"), ...gg.map(stradeDi)]);
  const lineeDi = new Map();
  for (const [l, dd] of Object.entries(percorsi)) for (const P of Object.values(dd)) for (let i = 0; i < P.length - 1; i++) { const k = P[i] + ">" + P[i + 1]; let s = lineeDi.get(k); if (!s) lineeDi.set(k, s = new Set()); s.add(l); }
  const acc = new Map();
  for (const S of ss) { if (!S) continue; for (let i = 0; i < S.a.length; i++) { const k = S.a[i] + ">" + S.b[i]; let o = acc.get(k); if (!o) acc.set(k, o = { mv: [0, 0, 0, 0], n: [0, 0, 0, 0] }); for (let j = 0; j < 4; j++) { o.mv[j] += S.mv[j][i]; o.n[j] += S.n[j][i]; } } }
  const vie = new Map(); let totale = 0;
  for (const [k, o] of acc) {
    const c = corsie[k]; if (!c || c[1] < 0.5 || !c[4] || o.n[3] < 3) continue;
    const [a, b] = k.split(">"), m_ = munFermata(a); if (mun && m_ !== mun) continue;
    const sera = o.mv[3] / o.n[3]; let persi = 0, bus = 0; for (let j = 0; j < 3; j++) { persi += Math.max(0, o.mv[j] - o.n[j] * sera); bus += o.n[j]; }
    persi = persi * c[1] / 3600 / gg.length; if (persi <= 0) continue;
    let v = vie.get(c[4]); if (!v) vie.set(c[4], v = { via: c[4], ore: 0, m: 0, bus: 0, tratti: [], linee: new Set(), mun: new Set() });
    const ll = [...(lineeDi.get(k) || [])];
    v.ore += persi; v.m += c[0] * c[1]; v.bus = Math.max(v.bus, bus / gg.length); v.tratti.push({ f: [a, b], l: ll[0] }); ll.forEach((x) => v.linee.add(x)); if (m_) v.mun.add(m_); totale += persi;
  }
  return { vie: [...vie.values()].sort((x, y) => y.ore - x.ore), totale, giorni: gg.length };
}

/** Fermata -> [{l, d, ultima}] delle linee che ci passano (ultima: è il capolinea di arrivo). Da rif/percorsi.json, una volta sola. */
let _perFermata;
export const lineePerFermata = () => (_perFermata ??= json("rif/percorsi.json").then((p) => { const m = new Map();
  for (const [l, dd] of Object.entries(p)) for (const [d, ss] of Object.entries(dd)) ss.forEach((s, i) => { let a = m.get(s); if (!a) m.set(s, a = []); const x = a.find((y) => y.l === l && y.d === d); if (x) x.ultima = false; else a.push({ l, d, ultima: i === ss.length - 1 }); });
  return m; }));

/** Che bus hanno fatto le corse di una linea nei giorni dati: quote per lunghezza e posti medi.
 *  Il modello viene dalla matricola trasmessa dal bus (rif/parco.json). null se le corse riconosciute sono troppo poche. */
export const CLASSI_BUS = ["Corti, meno di 11 metri", "Da 12 metri", "Snodati da 18 metri"];
export async function vettureDi(giorni, l) {
  const gg = await Promise.all(giorni.map((g) => json(`giorni/${g}/vetture.json`).catch(() => ({}))));
  const n = new Map(); let tot = 0;
  for (const g of gg) for (const [k, x] of Object.entries(g[l] || {})) { n.set(+k, (n.get(+k) || 0) + x); tot += x; }
  const note = [...n].filter(([k]) => k >= 0 && rif.parco[k]), ric = note.reduce((s, [, x]) => s + x, 0);
  if (ric < 20 || ric < 0.8 * tot) return null;
  const classi = [0, 0, 0]; let sp = 0, np = 0; const mod = new Map();
  for (const [k, x] of note) { const p = rif.parco[k]; classi[p.m < 11 ? 0 : p.m < 15 ? 1 : 2] += x; if (p.p) { sp += p.p * x; np += x; } mod.set(p.n, (mod.get(p.n) || 0) + x); }
  return { corse: ric, classi: classi.map((x) => x / ric), posti: np >= 0.8 * ric ? Math.round(sp / np) : null, modelli: [...mod].sort((a, b) => b[1] - a[1]).map(([nome, x]) => ({ nome, q: x / ric })) };
}
