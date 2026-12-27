// Scrittura delle pagine al momento della build: lo stesso codice delle schede del sito, eseguito in Node,
// produce l'HTML che sta nel file prima che parta la mappa. Così motori di ricerca e assistenti leggono il testo
// anche senza eseguire JavaScript, e le cifre sono le stesse dell'interfaccia.
import renderToString from "preact-render-to-string";
import { readFileSync, existsSync } from "node:fs";
import { html, PRE } from "./h.js";
import * as D from "./dati.js";
import { Scheda, TestoMetodo } from "./app.js";
import { Municipio, Preferenziali } from "./viste.js";
import { NOME, FIRMA, ROMANI, ORIGINE, percorso } from "./pagine.js";

const { rif, fmt } = D, nulla = () => {};
let periodo, F0;
const giornoMeseAnno = (g) => D.dataDi(g).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

/** Legge i dati dalla cartella invece che dalla rete e carica i riferimenti. */
export async function prepara(cartella) {
  globalThis.fetch = async (u) => { const f = cartella + "/" + u.replace(/^dati\//, ""); if (!existsSync(f)) return { ok: false, status: 404 }; const t = readFileSync(f, "utf8"); return { ok: true, status: 200, json: async () => JSON.parse(t) }; };
  globalThis.SITO = { base: "/", pagine: true }; PRE.on = true;
  await D.avvia();
  const ult = rif.giorni[rif.giorni.length - 1], da = D.piu(ult, -29);   // testo fisso: gli ultimi 30 giorni in archivio
  periodo = { da: da < rif.giorni[0] ? rif.giorni[0] : da, a: ult, tipo: "tutti" };
  F0 = { ...periodo, h0: 4, h1: 31, linee: [], luogo: null, gestore: null };
  return { periodo, giorni: D.giorniDi(F0).length, ultimo: ult };
}
/** I dati arrivano da promesse: si disegna, si aspettano quelle chieste, si ridisegna finché non ne servono altre. */
async function rendi(v) {
  PRE.dati.clear();
  for (let i = 0; i < 8; i++) { PRE.attese.clear(); const s = renderToString(v); if (!PRE.attese.size) return s; await Promise.all([...PRE.attese].map(async ([k, p]) => PRE.dati.set(k, await p))); }
  throw new Error("dati che non si fermano");
}
const nG = () => D.giorniDi(F0).length;
const notaPeriodo = () => `Periodo: dal ${giornoMeseAnno(periodo.da)} al ${giornoMeseAnno(periodo.a)}, ${nG()} giorni in archivio.${nG() < 30 ? " L'archivio è partito da poco: con più giorni le cifre cambieranno." : ""} Fonte: orario e posizioni GPS pubblicati da Roma Servizi per la Mobilità.`;
const piede = () => html`<nav class="piede" aria-label="Altre pagine"><a href="/">Mappa delle linee</a><a href="/linee/">Tutte le linee</a><a href="/preferenziali/">Dove serve una preferenziale</a><a href="/metodo/">Dati e metodo</a><a href="https://giovanniforti.it">Chi sono</a></nav>`;
const guscio = (dentro) => html`<div class="statica"><div class="banda"><a href="/">${NOME}</a><small>${FIRMA}</small></div>${dentro}${piede()}</div>`;

export const ordine = () => [...rif.nomiLinee].sort((a, b) => D.gruppoDi(a) - D.gruppoDi(b));
export const libera = () => D.svuota(/tratti_|corse_/);

/** Pagina di una linea. corse: corse previste nel periodo (0 = pagina da non indicizzare); pieni: c'è il dato di affollamento. */
export async function linea(l) {
  const t = (await D.interroga({ ...F0, linee: [l] }, "giorno")).tot || {};
  const corpo = await rendi(guscio(html`<${Scheda} l=${l} periodo=${periodo} statico chiudi=${nulla} scegli=${nulla} segna=${nulla}/><p class="nota testo-s">${notaPeriodo()}</p>`));
  return { html: corpo, corse: t.ct || 0, pieni: (t.on || 0) > 200 };
}
export const municipio = async (m) => rendi(guscio(html`<${Municipio} m=${m} periodo=${{ da: periodo.da, a: periodo.a }} statico apriLinea=${nulla} apriPref=${nulla} segna=${nulla} chiudi=${nulla}/><p class="nota testo-s"><a href=${"/" + percorso({ t: "pref", id: m })}>Dove serve una preferenziale nel Municipio ${ROMANI[m]}</a>. ${notaPeriodo()}</p>`));
export const preferenziali = async (m) => rendi(guscio(html`<${Preferenziali} mun=${m} statico cambiaMun=${nulla} apriLinea=${nulla} apriMun=${nulla} segna=${nulla} chiudi=${nulla}/>
  <div class="testo-s"><h2 id="criterio">Come è fatta la classifica</h2><p>Per ogni tratto tra due fermate si confronta il tempo di viaggio dei bus di giorno, dalle 7 alle 20 dei giorni feriali, con quello della sera, dalle 21 alle 23, senza contare le soste alle fermate. La differenza, moltiplicata per i bus che passano, è il tempo perso nel traffico. Contano solo i tratti in cui la strada ha almeno due corsie nel verso del bus e nessuna preferenziale, secondo OpenStreetMap.</p>
  ${!m && html`<h2 id="municipi">Municipio per municipio</h2><ul class="colonne">${ROMANI.slice(1).map((r, i) => html`<li><a href=${"/" + percorso({ t: "pref", id: i + 1 })}>Municipio ${r}</a></li>`)}</ul>`}
  <p class="nota">${notaPeriodo()}</p></div>`));

/** Una riga per linea, per la tabella di /linee/ e per il file da scaricare. */
async function righe() {
  const Q = await D.interroga(F0, "linea");
  return rif.nomiLinee.map((l) => { const L = rif.linee[l], o = Q.get(l) || {}, notte = l[0] === "n";
    return { l, gestore: D.NOMI_GESTORI[L.gestore] || L.gestore || "", capolinea: Object.values(L.capolinea || {}).join(" – "), funzione: D.CLASSI[D.classeLinea(l)].nome, punta: L.punta || 0, morbida: L.morbida || 0, pop: L.pop || 0,
      ct: o.ct || 0, cs: notte ? 0 : o.cs || 0, cv: notte ? 0 : o.cv || 0, on: o.on || 0, of: o.of || 0 }; });
}
const quota = (a, b) => b ? Math.round(100 * a / b) : null;
const elide = (n) => n === 1 || n === 8 || n === 11 || (n >= 80 && n < 90);   // l'8%, l'11%, l'80%
const nel = (n) => (elide(n) ? "nell'" : "nel ") + n + "%", il = (n) => (elide(n) ? "l'" : "il ") + n + "%";
export async function linee() {
  const R = await righe(), attive = R.filter((r) => r.ct > 0);
  const corpo = await rendi(guscio(html`<div class="testo-s"><h1>Tutte le linee di autobus di Roma</h1>
    <p class="grande">${attive.length} linee con corse in orario dal ${giornoMeseAnno(periodo.da)} al ${giornoMeseAnno(periodo.a)}. Per ognuna: capolinea, corse all'ora di punta previste dall'orario, quota di corse in cui il bus ha trasmesso la posizione GPS, quota di passaggi con bus pieno.</p></div>
    <div class="scorri"><table class="fasce lenti"><thead><tr><th>Linea</th><th>Corse l'ora per direzione, 7-9 feriali</th><th>Corse con posizione GPS</th><th>Passaggi con bus pieno</th></tr></thead>
    <tbody>${attive.map((r) => html`<tr><td><span class="fn riga-l"><a class=${"targa" + (r.l[0] === "n" ? " notte" : "")} href=${"/" + percorso({ t: "linea", id: r.l })}>${r.l}</a><span>${r.capolinea}<br/><small>${r.gestore}, ${r.funzione.toLowerCase()}</small></span></span></td>
      <td>${r.punta ? fmt(r.punta, 1) : "–"}</td><td>${quota(r.cv, r.cs) == null ? "–" : quota(r.cv, r.cs) + "%"}</td><td>${r.on > 50 ? quota(r.of, r.on) + "%" : "–"}</td></tr>`)}</tbody></table></div>
    <p class="nota testo-s">Corse con posizione GPS trasmessa: non equivale a corse fatte, perché un bus può viaggiare senza trasmettere. Linee notturne: confronto con l'orario non ancora disponibile. Bus pieno: passaggi con bus pieno o con soli posti in piedi, dove il bus trasmette l'affollamento. ${notaPeriodo()} <a href="/dati/linee.csv">Scarica la tabella (CSV)</a>.</p>`));
  const v = (x) => /[",;\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : String(x);
  const csv = ["linea,gestore,capolinea,funzione,corse_ora_punta,corse_ora_fuori_punta,residenti_300m,corse_previste,corse_valutabili,corse_con_gps,passaggi_con_affollamento,passaggi_pieni,dal,al",
    ...R.map((r) => [r.l, r.gestore, r.capolinea, r.funzione, r.punta, r.morbida, r.pop, r.ct, r.cs, r.cv, r.on, r.of, periodo.da, periodo.a].map(v).join(","))].join("\n") + "\n";
  return { html: corpo, csv, attive: attive.length };
}
export const metodo = async () => rendi(guscio(html`<div class="testo-s"><${TestoMetodo}/>
  <h2 id="scarica">Dati da scaricare</h2><p><a href="/dati/linee.csv">linee.csv</a>: una riga per linea, con capolinea, funzione, corse all'ora di punta e fuori punta, residenti entro 300 metri, corse previste, corse con posizione GPS e passaggi con bus pieno nel periodo indicato. ${notaPeriodo()}</p></div>`));

export async function home() {
  const R = await righe(), cs = R.reduce((x, r) => x + r.cs, 0), cv = R.reduce((x, r) => x + r.cv, 0), on = R.reduce((x, r) => x + r.on, 0), of = R.reduce((x, r) => x + r.of, 0);
  return rendi(guscio(html`<div class="testo-s"><h1>Come vanno gli autobus di Roma, linea per linea</h1>
    <p class="grande">Dal ${giornoMeseAnno(periodo.da)} al ${giornoMeseAnno(periodo.a)} l'orario degli autobus di Roma prevedeva ${fmt(cs, 0)} corse: ${nel(quota(cv, cs))} dei casi il bus ha trasmesso la posizione GPS.${on > 1000 ? ` Dove il bus trasmette l'affollamento, ${il(quota(of, on))} dei passaggi alle fermate è con bus pieno o con soli posti in piedi.` : ""}</p>
    <p>${NOME} è una mappa di tutte le linee di autobus di Roma, disegnate per importanza. Si cerca o si tocca una linea e si apre la sua scheda: corse previste e corse con posizione GPS, bus in coda e buchi nel servizio, fermate dove il bus è pieno, tratti dove perde tempo nel traffico, residenti serviti e stima di un rinforzo.</p>
    <h2 id="linee">Le linee</h2><p><a href="/linee/">Tabella di tutte le ${R.filter((r) => r.ct > 0).length} linee</a>, con frequenza, corse con GPS e bus pieni.</p>
    <h2 id="municipi">I municipi</h2><ul class="colonne">${ROMANI.slice(1).map((r, i) => html`<li><a href=${"/" + percorso({ t: "mun", id: i + 1 })}>Municipio ${r}</a></li>`)}</ul>
    <h2 id="preferenziali">Dove serve una preferenziale</h2><p><a href="/preferenziali/">La classifica delle strade di Roma</a> dove i bus perdono più tempo nel traffico e non c'è una corsia riservata.</p>
    <p class="nota">${notaPeriodo()} <a href="/metodo/">Dati e metodo</a>.</p></div>`));
}
