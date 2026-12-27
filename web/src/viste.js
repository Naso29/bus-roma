// Le due viste oltre la linea: graduatoria delle strade per le preferenziali e scheda del municipio.
import { html, useState, useEffect, useDati } from "./h.js";
import { indirizzo } from "./pagine.js";
import { rif, json, fmt, strade, interroga, ROM, ordLinee, dataLunga, piu, lineePerFermata, munFermata } from "./dati.js";

const capo = (l) => Object.values(rif.linee[l]?.capolinea || {}).join(" – ");
// link vero alla pagina della linea: lo seguono anche i motori di ricerca; nel sito apre la scheda senza ricaricare
const Targa = ({ l, apri }) => html`<a class=${"targa" + (l[0] === "n" ? " notte" : "")} href=${indirizzo({ t: "linea", id: l })} onClick=${(e) => { e.preventDefault(); apri(l); }} aria-label=${"Linea " + l}>${l}</a>`;
const ore = (x) => x >= 10 ? fmt(x, 0) : fmt(x, 1);

/** Elenco delle strade. mun: solo quel municipio. quante: righe mostrate prima di "tutte". */
export function Strade({ mun, apriLinea, segna, quante = 12, titolo, statico }) {
  const R = useDati(() => strade(mun), [mun]), [sel, setSel] = useState(null), [tutte, setT] = useState(!!statico);
  const vie = R.d?.vie || [], vis = tutte ? vie.slice(0, 60) : vie.slice(0, quante), scelta = vie.find((v) => v.via === sel);
  useEffect(() => { if (!R.d) return; segna(scelta ? scelta.tratti : vie.slice(0, quante).flatMap((v) => v.tratti), scelta ? scelta.tratti : null); }, [R.d, sel]);
  useEffect(() => () => segna([], null), []);
  if (!R.d) return html`<div class="attesa">${R.carica ? "Carico le strade…" : "Dati non disponibili."}</div>`;
  if (!vie.length) return html`<p class="nota">Qui non risultano strade con più di una corsia in cui i bus perdano tempo rispetto alla sera.</p>`;
  const max = vie[0].ore, dieci = vie.slice(0, 10).reduce((x, y) => x + y.ore, 0);
  return html`${titolo}
    <p class="grande">Tra le 7 e le 20 di un giorno feriale i bus perdono nel traffico <strong>${fmt(R.d.totale, 0)} ore</strong> su strade che hanno più di una corsia e nessuna preferenziale.${vie.length > 12 ? ` Le prime dieci strade ne valgono il ${Math.round(100 * dieci / R.d.totale)}%.` : ""}</p>
    <table class="fasce lenti strade"><thead><tr><th>Strada</th><th>Ore perse al giorno</th><th>Bus al giorno</th></tr></thead><tbody>${vis.map((v, i) => html`<tr class=${v.via === sel ? "on" : ""} onClick=${() => setSel(v.via === sel ? null : v.via)}>
      <td><span class="fn"><button class="via" aria-expanded=${v.via === sel}>${i + 1}. ${v.via}</button></span><span class="bin"><u style=${{ width: 100 * v.ore / max + "%" }}></u></span>
        ${v.via === sel && html`<div class="dett" onClick=${(e) => e.stopPropagation()}><p>${!mun && v.mun.size ? `${v.mun.size === 1 ? "Nel municipio" : "Nei municipi"} ${[...v.mun].sort((a, b) => a - b).map((m) => ROM[m]).join(", ")}. ` : ""}Ci passano:</p><div class="righe">${[...v.linee].filter((l) => l[0] !== "n").sort(ordLinee).map((l) => html`<${Targa} l=${l} apri=${apriLinea}/>`)}</div></div>`}</td>
      <td>${ore(v.ore)}</td><td>${fmt(Math.round(v.bus / 10) * 10, 0)}</td></tr>`)}</tbody></table>
    ${vie.length > quante && !statico && html`<button class="testo" onClick=${() => setT(!tutte)}>${tutte ? "Mostra meno strade" : `Mostra altre strade (${Math.min(60, vie.length) - quante})`}</button>`}
    <p class="nota">${statico ? "" : "Tocca una strada per vederla sulla mappa. "}Tempo perso: differenza con la sera, fermate escluse. Fonte sul numero di corsie: OpenStreetMap. Media di ${R.d.giorni === 1 ? "un giorno feriale" : R.d.giorni + " giorni feriali"}.</p>`;
}

export function Preferenziali({ mun, cambiaMun, apriLinea, apriMun, segna, chiudi, statico }) {
  return html`<aside class="scheda" aria-label="Dove serve una preferenziale">
    <header class="palina"><div><h1>Dove serve una preferenziale<span class="vh"> ${mun ? "nel Municipio " + ROM[mun] + " di Roma" : "a Roma"}</span></h1><p>${mun ? "Municipio " + ROM[mun] : "Tutta Roma"}</p></div><button class="chiudi" aria-label="Chiudi" onClick=${chiudi}>×</button></header>
    <div class="altra"><select id="pref-mun" aria-label="Municipio" value=${mun || ""} onChange=${(e) => cambiaMun(+e.target.value || null)}><option value="">Tutta Roma</option>${ROM.slice(1).map((r, i) => html`<option value=${i + 1}>Municipio ${r}</option>`)}</select></div>
    <${Strade} key=${mun || 0} mun=${mun} apriLinea=${apriLinea} segna=${segna} quante=${15} statico=${statico}/>
    ${mun && html`<p class="nota"><a class="testo" href=${indirizzo({ t: "mun", id: mun })} onClick=${(e) => { e.preventDefault(); apriMun(mun); }}>Apri la scheda del Municipio ${ROM[mun]}</a></p>`}
  </aside>`;
}

export function Municipio({ m, apriLinea, apriPref, segna, chiudi, statico, periodo }) {
  const ult = rif.giorni[rif.giorni.length - 1], stat = useDati(() => json("rif/municipi.json"), []);
  const [per, setPer] = useState(periodo || { da: ult, a: ult }), k = JSON.stringify([m, per]);
  const rapidi = [["Ieri", ult, ult], ["Ultimi 7 giorni", piu(ult, -6), ult], ["Tutto l'archivio", rif.giorni[0], ult]].map(([n, a, b]) => [n, a < rif.giorni[0] ? rif.giorni[0] : a, b]);
  const Q = useDati(() => interroga({ ...per, tipo: "tutti", h0: 4, h1: 31, linee: [], luogo: "m" + m, gestore: null }, "linea"), [k]);
  const S = stat.d?.[m], giorno = Q.d ? Q.d.chiavi.filter((l) => l[0] !== "n").reduce((t, l) => { const o = Q.d.get(l); return o ? { ps: t.ps + o.ps, pv: t.pv + o.pv } : t; }, { ps: 0, pv: 0 }) : null, pct = giorno?.ps ? Math.round(100 * giorno.pv / giorno.ps) : null;
  const posto = (c) => stat.d ? 1 + Object.values(stat.d).filter((x) => x[c] / x.pop > S[c] / S.pop).length : null;
  const linee = Object.keys(rif.linee).filter((l) => (rif.linee[l].mun || {})[m] >= 50).sort((a, b) => (a[0] === "n") - (b[0] === "n") || rif.linee[b].mun[m] - rif.linee[a].mun[m]);
  const [tutte, setT] = useState(!!statico), vis = tutte ? linee : linee.slice(0, 12), maxPop = Math.max(1, ...linee.map((l) => rif.linee[l].mun[m]));
  const quando = per.da === per.a ? dataLunga(per.da) : `da ${dataLunga(per.da)} a ${dataLunga(per.a)}`;
  return html`<aside class="scheda" aria-label=${"Municipio " + ROM[m]}>
    <header class="palina"><b class="num">${ROM[m]}</b><div><h1>Municipio ${ROM[m]}<span class="vh"> di Roma: come vanno gli autobus</span></h1><p>${S ? fmt(S.pop, 0) + " residenti, " : ""}${linee.length} linee di bus</p></div><button class="chiudi" aria-label="Chiudi la scheda" onClick=${chiudi}>×</button></header>
    <div class="banda esito">${pct == null ? (Q.carica ? "Carico…" : "Per questi giorni manca l'orario ufficiale") : html`<strong>${pct}%</strong><span>dei passaggi previsti alle fermate con posizione GPS trasmessa, ${quando}</span>`}</div>
    ${!statico && html`<div class="periodi">${rapidi.map(([n, a, b]) => html`<button class=${per.da === a && per.a === b ? "on" : ""} onClick=${() => setPer({ da: a, a: b })}>${n}</button>`)}</div>`}
    ${S && html`<p class="grande">Su ${fmt(S.pop, 0)} residenti, <strong>${fmt(S.vicino, 0)}</strong> abitano entro 300 metri da una fermata (${Math.round(100 * S.vicino / S.pop)}%, ${posto("vicino")}° municipio su 15) e <strong>${fmt(S.frequente, 0)}</strong> da una fermata con almeno un bus ogni 15 minuti all'ora di punta (${Math.round(100 * S.frequente / S.pop)}%, ${posto("frequente")}° su 15).</p>
    <div class="pila" role="img" aria-label="Residenti per distanza dalla fermata"><i style=${{ width: 100 * S.frequente / S.pop + "%", background: "#8a1538" }}></i><i style=${{ width: 100 * (S.vicino - S.frequente) / S.pop + "%", background: "#c56f84" }}></i><i style=${{ width: 100 * (S.pop - S.vicino) / S.pop + "%", background: "#c9cccd" }}></i></div>
    <ul class="voci"><li><i style=${{ background: "#8a1538" }}></i><span>Fermata con un bus ogni 15 minuti o meno</span><b>${fmt(S.frequente, 0)}</b></li><li><i style=${{ background: "#c56f84" }}></i><span>Solo fermate con meno bus</span><b>${fmt(S.vicino - S.frequente, 0)}</b></li><li><i style=${{ background: "#c9cccd" }}></i><span>Nessuna fermata entro 300 metri</span><b>${fmt(S.pop - S.vicino, 0)}</b></li></ul>`}

    <h2>Dove serve una preferenziale</h2>
    <${Strade} key=${m} mun=${m} apriLinea=${apriLinea} segna=${segna} quante=${6} statico=${statico}/>

    <h2>Le linee del municipio</h2>
    <table class="fasce lenti"><thead><tr><th>Linea</th><th>Residenti serviti</th><th>Passaggi con GPS</th></tr></thead><tbody>${vis.map((l) => { const o = Q.d?.get(l); return html`<tr><td><span class="fn riga-l"><${Targa} l=${l} apri=${apriLinea}/><span>${capo(l)}</span></span><span class="bin"><u style=${{ width: 100 * rif.linee[l].mun[m] / maxPop + "%" }}></u></span></td><td>${fmt(Math.round(rif.linee[l].mun[m] / 10) * 10, 0)}</td><td>${o && o.ps >= 20 && l[0] !== "n" ? Math.round(100 * o.pv / o.ps) + "%" : "–"}</td></tr>`; })}</tbody></table>
    ${linee.length > 12 && html`<button class="testo" onClick=${() => setT(!tutte)}>${tutte ? "Mostra meno linee" : `Mostra tutte le ${linee.length} linee`}</button>`}
    <p class="nota">Residenti ISTAT 2021 del municipio entro 300 metri in linea d'aria dalle fermate della linea. Passaggi alle fermate del municipio, linee notturne escluse.</p>
  </aside>`;
}

/** Scheda di una fermata: le linee che ci passano, con i passaggi dell'ultimo giorno in archivio. */
export function Fermata({ id, apri, chiudi }) {
  const f = rif.fermate[id], mun = munFermata(id);
  // ultimo giorno completo: quello più recente non ha ancora le corse della tarda sera
  const ult = [...rif.giorni].reverse().find((g) => rif.meta[g].chiuso && rif.meta[g].orario) || rif.giorni[rif.giorni.length - 1];
  const L = useDati(() => lineePerFermata().then((m) => m.get(id) || []), [id]);
  const Q = useDati(() => interroga({ da: ult, a: ult, tipo: "tutti", h0: 4, h1: 31, linee: [], luogo: null, gestore: null, fermata: id }, "linea", "dir"), [id]);
  const righe = (L.d || []).map((x) => ({ ...x, o: Q.d?.get(x.l, +x.d) })).sort((a, b) => (b.o?.ps || 0) - (a.o?.ps || 0) || ordLinee(a.l, b.l));
  const linee = [...new Set(righe.map((x) => x.l))], tot = righe.reduce((t, x) => t + (x.o?.ps || 0), 0);
  return html`<aside class="scheda" aria-label=${"Fermata " + f[0]}>
    <header class="palina"><div><h1>${f[0]}</h1><p>Fermata n. ${id}${mun ? ", Municipio " + ROM[mun] : ""}</p></div><button class="chiudi" aria-label="Chiudi la scheda" onClick=${chiudi}>×</button></header>
    ${!L.d ? html`<div class="attesa">${L.carica ? "Carico le linee…" : "Dati non disponibili."}</div>` : !righe.length ? html`<p class="grande">Nell'orario in vigore da questa fermata non passa nessuna linea.</p>` : html`
    <p class="grande">Qui ${linee.length === 1 ? "passa" : "passano"} <strong>${linee.length === 1 ? "una linea" : linee.length + " linee"}</strong>${tot ? html`: ${dataLunga(ult)} l'orario prevedeva <strong>${fmt(tot, 0)}</strong> passaggi` : ""}.</p>
    <table class="fasce lenti"><thead><tr><th>Linea</th><th>Passaggi previsti</th><th>Con GPS</th></tr></thead><tbody>${righe.map((x) => html`<tr><td><span class="fn riga-l"><${Targa} l=${x.l} apri=${apri}/><span>${x.ultima ? "capolinea di arrivo" : "verso " + (rif.linee[x.l]?.capolinea?.[x.d] || "")}</span></span></td><td>${x.o?.ps ? fmt(x.o.ps, 0) : "–"}</td><td>${x.o && x.o.ps >= 10 && x.l[0] !== "n" ? Math.round(100 * x.o.pv / x.o.ps) + "%" : "–"}</td></tr>`)}</tbody></table>
    <p class="nota">Tocca una linea per aprire la sua scheda. Con GPS: passaggi in cui il bus ha trasmesso la posizione.</p>`}
  </aside>`;
}
