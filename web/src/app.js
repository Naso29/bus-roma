import { html, render, useState, useEffect, useMemo, useRef, useDati } from "./h.js";
import { CLASSI_BUS, vettureDi, ordLinee, lineePerFermata, avvia, rif, interroga, corseDi, velocita, fmt, MISURE, CLASSI, classeLinea, FASCE, giorniDi, parziale, orePresenti, dataLunga, dataBreve, piu, settimana, NOMI_GESTORI, tipoGiorno, buchiDi, ROM } from "./dati.js";
import { Preferenziali, Municipio, Fermata } from "./viste.js";
import { Pezzo, SceltaGiorni, testoGiorni } from "./filtri.js";
import { Linee, COL } from "./grafici.js";
import { MappaLinee } from "./mappa.js";
import { Orario } from "./orario.js";
import { Porta, aperta } from "./porta.js";
import { indirizzo, testata, FIRMA } from "./pagine.js";

const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const capo = (l) => Object.values(rif.linee[l]?.capolinea || {}).join(" – ");
const pc = (a, b) => b ? Math.round(100 * a / b) + "%" : "–";
const ogni = (corseOra) => corseOra > 0 ? (60 / corseOra < 10 ? fmt(60 / corseOra, 1) : fmt(60 / corseOra, 0)) + " min" : "–";

/** Casella di ricerca della linea: i suggerimenti partono dal secondo carattere. */
// Fermate per la ricerca: nome senza accenti, preparato una volta sola.
let _ferm; const fermateCerca = () => (_ferm ??= Object.entries(rif.fermate).map(([id, f]) => ({ id, nome: f[0], n: normF(f[0]) })));
// I nomi delle fermate abbreviano ("P.za", "V.le", "S.") o saltano il tipo di strada: nella ricerca quelle parole non contano.
const normF = (s) => norm(s).replace(/[.'’]/g, " ").replace(/\s+/g, " ").trim();
const GENERICHE = new Set("via viale piazza piazzale largo lungotevere stazione corso vicolo circonvallazione di del della dei delle degli da".split(" "));
const SANTI = new Set(["san", "santa", "santo", "sant"]), SANTO = /(^|[ /])s([ /]|$)/;
function trovaFermate(t, idx) {
  if (t.length < 3) return [];
  const linee = (f) => [...new Set((idx?.get(f.id) || []).map((x) => x.l))].sort(ordLinee);
  const con = (ff) => ff.map((f) => ({ ...f, linee: linee(f) })).filter((f) => !idx || f.linee.length);
  if (/^\d+$/.test(t)) return con(fermateCerca().filter((f) => f.id.startsWith(t))).slice(0, 6);
  const tt = normF(t).split(/[\s/]+/).filter(Boolean), utili = tt.filter((p) => !GENERICHE.has(p)), pp = utili.length ? utili : tt;
  const ok = (f) => pp.every((p) => (SANTI.has(p) ? SANTO.test(f.n) || f.n.includes(p) : f.n.includes(p)));
  // prima le fermate dove passano più linee: sono quasi sempre quelle cercate
  return con(fermateCerca().filter(ok)).sort((a, b) => b.linee.length - a.linee.length || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0)).slice(0, 8);
}
/** Casella unica: numero di linea, capolinea, nome o numero di fermata. scegli riceve la linea oppure "fermata:ID". */
function CercaLinea({ scegli, id, auto, breve }) {
  const [q, setQ] = useState(""), [i, setI] = useState(0), t = norm(q.trim()), ref = useRef();
  useEffect(() => { if (auto) ref.current?.focus(); }, []);
  const [idx, setIdx] = useState(null); useEffect(() => { if (t.length >= 3 && !idx) lineePerFermata().then(setIdx, () => {}); }, [t.length >= 3]);
  const esatta = rif.nomiLinee.find((l) => norm(l) === t);
  const linee = t.length < 2 ? (esatta ? [esatta] : []) : [...rif.nomiLinee.filter((l) => norm(l).startsWith(t)), ...rif.nomiLinee.filter((l) => !norm(l).startsWith(t) && (norm(l).includes(t) || (t.length > 2 && norm(capo(l)).includes(t))))].slice(0, 6);
  const ferm = trovaFermate(t, idx), ris = [...linee.slice(0, ferm.length ? 4 : 6).map((l) => ({ l })), ...ferm.map((f) => ({ f }))];
  const vai = (r) => { if (r) { setQ(""); scegli(r.l || "fermata:" + r.f.id); } };
  return html`<div class="cerca"><input id=${id} ref=${ref} type="search" inputmode="search" autocomplete="off" placeholder=${breve ? "Cerca una linea o una fermata" : "Linea o fermata, es. 913"} aria-label="Numero della linea, oppure nome o numero della fermata" value=${q}
      onInput=${(e) => { setQ(e.target.value); setI(0); }} onKeyDown=${(e) => { if (e.key === "Enter") vai(ris[i] || (esatta && { l: esatta })); else if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(i + 1, ris.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(i - 1, 0)); } }}/>
    ${t && html`<div class="lista" role="listbox">${ris.map((r, k) => r.l
        ? html`<button key=${r.l} role="option" aria-selected=${k === i} class=${k === i ? "on" : ""} onClick=${() => vai(r)}><b class=${"targa" + (r.l[0] === "n" ? " notte" : "")}>${r.l}</b><em>${capo(r.l)}</em></button>`
        : html`<button key=${"f" + r.f.id} role="option" aria-selected=${k === i} class=${k === i ? "on" : ""} onClick=${() => vai(r)}><b class="palo">${r.f.id}</b><em>${r.f.nome}<small>Fermata${r.f.linee.length ? ", linee " + r.f.linee.slice(0, 8).join(", ") + (r.f.linee.length > 8 ? "…" : "") : ""}</small></em></button>`)}
      ${!ris.length && html`<p>${t.length < 2 ? "Scrivi almeno due caratteri." : "Nessuna linea o fermata trovata."}</p>`}</div>`}</div>`;
}

const COSTO = { Atac: 6.5 }; const COSTO_ALTRI = 5.4;   // euro per bus-km, contratti di servizio (ACoS 2024)
const ORE_PUNTA = 5, FERIALI = 250;

// costi in migliaia di euro, arrotondati a 10 mila: "390 mila €", "1 milione 250 mila €"
function euro(x) {
  const k = x < 1e5 ? Math.round(x / 1e3) : Math.round(x / 1e4) * 10, m = Math.floor(k / 1000), r = k % 1000;
  if (!m) return k + " mila €";
  return (m === 1 ? "1 milione" : m + " milioni") + (r ? " " + r + " mila €" : " di €");
}

export function Scheda({ l, chiudi, scegli, segna, periodo, statico }) {
  const L = rif.linee[l], ult = rif.giorni[rif.giorni.length - 1], c = classeLinea(l);
  const [per, setPer] = useState(periodo || { da: ult, a: ult, tipo: "tutti" }), F = { ...per, h0: 4, h1: 31, linee: [l], luogo: null, gestore: null };
  const gg = giorniDi(F), ggO = gg.filter((g) => rif.meta[g].orario), k = JSON.stringify([l, per]);
  const fas = useDati(() => interroga(F, "ora"), [k]), trend = useDati(() => interroga(F, "giorno"), [k]);
  const bus = useDati(() => vettureDi(giorniDi(F), l), [k]).d || null, POSTI = bus?.posti || null;
  const [g, setG] = useState(null), giorno = rif.giorni.includes(g) ? g : ult, iso = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`, [dir, setD] = useState(0);
  const corse = useDati(() => giorno ? corseDi(giorno, l).then((d) => d && { ...d, l }) : Promise.resolve(null), [giorno, l]);
  const dirs = Object.keys(L.capolinea).map(Number), nd = Math.max(1, Object.keys(L.min || L.capolinea).length), d = dirs.includes(dir) ? dir : dirs[0];
  const [obb, setObb] = useState(null);
  const vel = useDati(() => gg.length ? velocita(l, gg) : Promise.resolve(null), [k]), VV = vel.d ? Object.entries(vel.d.dir) : [], nomeF = (i) => rif.fermate[i]?.[0] || i;
  useEffect(() => { segna(VV.flatMap(([, V]) => V.lenti.map((x) => x.f))); return () => segna([]); }, [vel.d]);
  const buchi = useDati(() => Promise.all(gg.map((x) => buchiDi(x).then((b) => b[l] && [...b[l], x]))).then((v) => v.filter(Boolean).sort((x, y) => y[0] - x[0])[0] || null), [k]);
  const pieni = useDati(() => interroga(F, "fermata", "dir"), [k]);
  const storia = useDati(() => interroga({ da: rif.giorni[0], a: ult, tipo: "tutti", h0: 4, h1: 31, linee: [l], luogo: null, gestore: null }, "giorno"), [l]);
  const hhmm = (s_) => `${Math.floor(s_ / 3600) % 24}:${String(Math.floor(s_ % 3600 / 60)).padStart(2, "0")}`;
  const minuti = (s_) => fmt(s_ / 60, 0), secondi = (s_) => s_ >= 90 ? fmt(s_ / 60, 1) + " min" : Math.round(s_ / 5) * 5 + " secondi";
  const scegliDir = (id) => dirs.length > 1 && html`<select id=${id} aria-label="Direzione" value=${d} onChange=${(e) => setD(+e.target.value)}>${dirs.map((x) => html`<option value=${x}>verso ${L.capolinea[x]}</option>`)}</select>`;
  const t = trend.d?.tot, rapidi = [["Ieri", ult, ult], ["Ultimi 7 giorni", piu(ult, -6), ult], ["Questo mese", ult.slice(0, 6) + "01", ult], ["Tutto l'archivio", rif.giorni[0], ult]].map(([n, a, b]) => [n, a < rif.giorni[0] ? rif.giorni[0] : a, b]);
  const ng = Math.max(1, ggO.length);
  // ora per ora: corse per direzione previste dall'orario e quota vista
  const ore = fas.d ? Array.from({ length: 21 }, (_, i) => { const h = i + 5, o = fas.d.get(h); if (!o || !o.ct) return { h, prev: 0 }; const prev = o.ct / (ng * nd), q = o.cs ? o.cv / o.cs : null; return { h, prev, q, eff: q == null ? null : prev * q, cs: o.cs }; }) : [];
  const maxPrev = Math.max(...ore.map((r) => r.prev), 0.01), notte = l[0] === "n", pct = t && t.cs && !notte ? Math.round(100 * t.cv / t.cs) : null;
  const terne = ore.slice(0, -2).map((r, i) => { const v = ore.slice(i, i + 3); if (v.some((x) => !x.prev || x.cs == null)) return null; const cs = v.reduce((x, y) => x + y.cs, 0), cv = v.reduce((x, y) => x + y.cs * y.q, 0); return cs >= 6 * ng ? { h: r.h, q: cv / cs } : null; }).filter(Boolean);
  const peggio = terne.sort((x, y) => x.q - y.q)[0];
  const [oraSel, setOra] = useState(null), sel = ore.find((r) => r.h === oraSel && r.prev) || null;
  const tra = (h) => `tra le ${h % 24} e le ${(h + 1) % 24}`;
  const TINTE = ["#8a1538", "#ffd500", "#111111", "#8b8f91", "#c56f84", "#c9cccd"];
  const quando = per.da === per.a ? dataLunga(per.da) : testoGiorni(per);
  // rinforzo ipotizzato in punta
  const punta = L.punta || 0, intPunta = punta ? 60 / punta : null, giro = Object.values(L.min || {}).reduce((x, y) => x + y, 0) * 1.12, kmGiro = Object.values(L.km || {}).reduce((x, y) => x + y, 0);
  const tgt = obb ?? (intPunta ? Math.max(3, Math.round(intPunta * 0.75)) : null), costo = COSTO[L.gestore] || COSTO_ALTRI;
  const vett = (i) => Math.ceil(giro / i), dKm = tgt && intPunta ? (60 / tgt - 60 / intPunta) * ORE_PUNTA * FERIALI * kmGiro : 0;
  const ROM = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"], totM = Object.values(L.mun || {}).reduce((x, y) => x + y, 0);
  const mun = totM ? Object.entries(L.mun).map(([i, x]) => ["Municipio " + ROM[+i], x]).sort((x, y) => y[1] - x[1]) : [];
  return html`<aside class="scheda" aria-label=${"Linea " + l}>
    <header class="palina"><b class=${"num" + (l[0] === "n" ? " notte" : "")}>${l}</b><div><h1>${capo(l) ? html`<span class="vh">Linea ${l}: </span>${capo(l)}` : "Linea " + l}</h1><p>${NOMI_GESTORI[L.gestore] || L.gestore}, ${CLASSI[c].nome.toLowerCase()}</p></div><button class="chiudi" aria-label="Chiudi la scheda" onClick=${chiudi}>×</button></header>
    ${!statico && html`<div class="altra"><${CercaLinea} scegli=${scegli} id="cerca-scheda" breve/></div>`}
    <div class="banda esito">${!gg.length ? "Nessun giorno in archivio in questo periodo" : notte ? "Linea notturna: il confronto con l'orario non è ancora disponibile" : pct == null ? (trend.carica ? "Carico…" : "Per questi giorni manca l'orario ufficiale") : html`<strong>${pct}%</strong><span>delle corse previste con posizione GPS trasmessa, ${quando}</span>`}</div>
    ${!statico && html`<div class="periodi">${rapidi.map(([n, a, b]) => html`<button class=${per.da === a && per.a === b && per.tipo === "tutti" ? "on" : ""} onClick=${() => setPer({ da: a, a: b, tipo: "tutti" })}>${n}</button>`)}<${Pezzo} testo="altro periodo" largo>${(ch) => html`<${SceltaGiorni} F=${per} cambia=${(x) => setPer((p) => ({ ...p, ...x }))} chiudi=${ch}/>`}<//></div>`}
    ${pct != null && html`<p class="grande">L'orario prevedeva ${fmt(t.cs, 0)} corse: in ${fmt(t.cv, 0)} il bus ha trasmesso la posizione GPS.${peggio && peggio.q < t.cv / t.cs - 0.04 ? ` Le tre ore peggiori sono dalle ${peggio.h % 24} alle ${(peggio.h + 3) % 24}: ${Math.round(100 * peggio.q)}%.` : ""}</p>
      <h3 class="tit3">Corse all'ora per direzione, ora per ora</h3>
      <div class="ore" role="img" aria-label="Corse previste e corse con posizione GPS per ogni ora">${ore.map((r) => html`<button class=${(r.h === oraSel ? "on" : "") + (r.prev && r.q == null ? " manca" : "")} disabled=${!r.prev} onClick=${() => setOra(r.h === oraSel ? null : r.h)} aria-label=${tra(r.h)}><i style=${{ height: 100 * r.prev / maxPrev + "%" }}><u style=${{ height: 100 * (r.q ?? 0) + "%" }}></u></i><span>${r.h % 3 === 0 || r.h === 5 ? r.h % 24 : ""}</span></button>`)}</div>
      ${statico ? html`<table class="fasce"><thead><tr><th>Ora</th><th>Una corsa ogni (da orario)</th><th>Corse con GPS</th></tr></thead><tbody>${ore.filter((r) => r.prev).map((r) => html`<tr><td>${r.h % 24}-${(r.h + 1) % 24}</td><td>${ogni(r.prev)}</td><td>${r.q == null ? "–" : Math.round(100 * r.q) + "%"}</td></tr>`)}</tbody></table>` : html`<p class="letto">${sel ? html`<strong>${tra(sel.h)[0].toUpperCase() + tra(sel.h).slice(1)}</strong>: da orario una corsa ogni ${ogni(sel.prev)}${sel.eff ? html`, effettiva una ogni ${ogni(sel.eff)} (${Math.round(100 * sel.q)}% delle corse con GPS)` : sel.q === 0 ? ", nessuna posizione GPS trasmessa" : ", non valutabile"}.` : "Tocca un'ora per leggere ogni quanti minuti passa il bus, da orario ed effettivamente."}</p>`}
      <p class="nota">Grigio: corse previste. Colorato: corse con posizione GPS trasmessa.${ore.some((r) => r.prev && r.q == null) ? " Tratteggiato: ore senza dati." + (ggO.some((g) => !rif.meta[g].chiuso) ? " Le corse dopo le 23 dell'ultimo giorno arrivano la mattina seguente." : "") : t.ct > t.cs ? ` ${fmt(t.ct - t.cs, 0)} corse escluse per raccolta dati interrotta.` : ""}${gg.length > ggO.length ? (gg.length - ggO.length === 1 ? " 1 giorno escluso perché manca l'orario ufficiale." : ` ${gg.length - ggO.length} giorni esclusi perché manca l'orario ufficiale.`) : ""}</p>
`}
    ${t && t.hn >= 100 && !notte && html`<h2>Bus in coda e buchi</h2>
    <p class="grande">Il <strong>${Math.round(100 * t.hc / t.hn)}%</strong> dei bus arriva attaccato a quello prima. Il <strong>${Math.round(100 * t.hb / t.hn)}%</strong> arriva dopo un buco lungo almeno il doppio dell'intervallo previsto${t.hi ? html`; per un altro ${Math.round(100 * t.hi / t.hn)}% il buco non è certo, perché in mezzo c'erano passaggi senza GPS` : ""}.${buchi.d ? ` Il buco più lungo: ${buchi.d[0]} minuti, ${dataLunga(buchi.d[4])} dalle ${hhmm(buchi.d[2])}, alla fermata ${rif.fermate[buchi.d[1]]?.[0] || buchi.d[1]}.` : ""}</p>
    <p class="nota">Misurato a tutte le fermate della linea, dalle 6 alle 22.</p>`}

    ${giorno && !statico && html`<div class="tit"><h2>Tutti i bus di ${dataLunga(giorno)}</h2><div class="scelte"><input type="date" id="giorno-orario" aria-label="Giorno" value=${iso(giorno)} min=${iso(rif.giorni[0])} max=${iso(ult)} onChange=${(e) => { const x = e.target.value.replaceAll("-", ""); if (rif.giorni.includes(x)) setG(x); }}/>
      ${scegliDir("direzione")}</div></div>
    <p class="nota">Ogni linea inclinata è un bus che scende lungo il percorso. Due linee vicine sono bus in coda, un vuoto largo è un buco nel servizio.</p>
    ${corse.d && corse.d.l === l ? html`<${Orario} dati=${corse.d} dir=${d} h0=${Math.max(7, orePresenti(giorno)[0])} h1=${Math.max(7, orePresenti(giorno)[0]) + 3} alt=${430}/>` : html`<div class="attesa">${corse.carica ? "Carico le corse…" : "Dettaglio delle corse non disponibile."}</div>`}`}

    ${t && t.on > 200 && (() => { const hh = ore.map((r) => { const o = fas.d.get(r.h); return { h: r.h, q: o && o.on >= 30 ? o.of / o.on : null }; }), mx = Math.max(...hh.map((x) => x.q || 0), 0.01);
      const ff = pieni.d ? pieni.d.serie.flatMap((dd) => pieni.d.chiavi.map((f) => { const o = pieni.d.get(f, dd); return o && o.on >= 20 ? { f, dd, q: o.of / o.on } : null; })).filter(Boolean).sort((x, y) => y.q - x.q).slice(0, 5).filter((x) => x.q >= 0.05) : [];
      return html`<h2>Quando e dove è pieno</h2>
      <h3 class="tit3">Passaggi con bus pieno o con soli posti in piedi, ora per ora</h3>
      <div class="ore basse" role="img" aria-label="Quota di passaggi con bus pieno per ogni ora">${hh.map((x) => html`<button disabled><i style=${{ height: 100 * (x.q || 0) / mx + "%", background: "var(--rosso)" }}></i><span>${x.h % 3 === 0 || x.h === 5 ? x.h % 24 : ""}</span></button>`)}</div>
      <p class="grande">In tutta la giornata è pieno il <strong>${Math.round(100 * t.of / t.on)}%</strong> dei passaggi. L'ora più piena è ${tra(hh.reduce((x, y) => (y.q || 0) > (x.q || 0) ? y : x).h)}: <strong>${Math.round(100 * mx)}%</strong>.</p>
      ${ff.length > 0 && html`<table class="fasce lenti"><thead><tr><th>Le fermate dove è più pieno</th><th>Passaggi pieni</th></tr></thead><tbody>${ff.map((x) => html`<tr><td><span class="fn">${rif.fermate[x.f]?.[0] || x.f} <small>verso ${L.capolinea[x.dd] || ""}</small></span><span class="bin"><u style=${{ width: 100 * x.q + "%" }}></u></span></td><td>${Math.round(100 * x.q)}%</td></tr>`)}</tbody></table>`}
      <p class="nota">Affollamento trasmesso dal bus: dato presente nel ${Math.round(100 * t.on / Math.max(t.pv, t.on))}% dei passaggi. Ore con meno di 30 passaggi misurati non mostrate.</p>`; })()}

    <h2>Chi serve</h2>
    <p class="grande">Entro 300 metri dalle sue fermate abitano <strong>${fmt(L.pop, 0)}</strong> persone${punta > 0 && POSTI ? html`. All'ora di punta l'orario offre <strong>${fmt(punta * POSTI, 0)}</strong> posti l'ora per direzione` : ""}${t && t.on > 50 && t.on <= 200 ? html`. Il <strong>${Math.round(100 * t.of / t.on)}%</strong> dei passaggi è con bus pieno o con soli posti in piedi` : ""}.</p>
    ${mun.length > 0 && html`<h3 class="tit3">Dove abitano</h3><div class="pila" role="img" aria-label="Residenti serviti per municipio">${mun.map(([n, x], i) => html`<i title=${n} style=${{ width: 100 * x / totM + "%", background: TINTE[Math.min(i, 5)] }}></i>`)}</div>
    <ul class="voci">${mun.map(([n, x], i) => html`<li><i style=${{ background: TINTE[Math.min(i, 5)] }}></i><span>${n}</span><b>${x < 10 ? "meno di 10" : fmt(Math.round(x / 10) * 10, 0)}</b></li>`)}</ul>`}
    ${bus && html`<h3 class="tit3">Con che bus</h3><div class="pila" role="img" aria-label="Corse per lunghezza del bus">${bus.classi.map((q, i) => q > 0 && html`<i title=${CLASSI_BUS[i]} style=${{ width: 100 * q + "%", background: TINTE[i] }}></i>`)}</div>
    <ul class="voci">${bus.classi.map((q, i) => q > 0 && html`<li><i style=${{ background: TINTE[i] }}></i><span>${CLASSI_BUS[i]}</span><b>${q < 0.01 ? "meno dell'1%" : Math.round(100 * q) + "%"}</b></li>`)}</ul>
    <p>${bus.posti ? html`In media <strong>${bus.posti} posti</strong> per bus, seduti e in piedi. ` : ""}${bus.modelli.length === 1 ? "Modello" : "Modelli più usati"}: ${bus.modelli.slice(0, 3).map((m) => m.nome).join(", ")}.</p>`}
    <p class="nota">Residenti ISTAT 2021, in linea d'aria. ${bus ? "Tipo di bus: dalla matricola trasmessa, quota sulle corse con GPS. Posti di omologazione." : "Tipo di bus non riconosciuto dalle matricole trasmesse."} I passeggeri saliti non sono pubblici.${t && t.on > 50 ? "" : " Su questa linea i bus non trasmettono l'affollamento."}</p>

    ${punta > 0 && giro > 0 && html`<h2>Con più corse</h2>
    <label class="cursore" for="obiettivo">All'ora di punta una corsa ogni <strong>${tgt} minuti</strong> invece di ${ogni(punta).replace(" min", "")}</label>
    <input id="obiettivo" type="range" min="3" max=${Math.max(4, Math.floor(intPunta))} step="1" value=${tgt} onInput=${(e) => setObb(+e.target.value)}/>
    <dl class="conti frasi">${POSTI && html`<dt>Posti l'ora per direzione</dt><dd>Diventerebbero <strong>${fmt(60 / tgt * POSTI, 0)}</strong>, oggi l'orario ne offre <strong>${fmt(punta * POSTI, 0)}</strong>.</dd>`}<dt>Vetture in servizio</dt><dd>Per questa frequenza ne servirebbero <strong>${vett(tgt)}</strong>, oggi sulla linea sono <strong>${vett(intPunta)}</strong>.</dd><dt>Costo in più all'anno</dt><dd>Circa <strong>${euro(dKm * costo)}</strong>, per ${fmt(dKm / 1000, 0)} mila km in più.</dd></dl>
    <p class="nota">Stima basata su: ${ORE_PUNTA} ore di punta al giorno, ${FERIALI} giorni feriali l'anno, ${fmt(costo, 1)} € a km, sosta al capolinea 12% del tempo di viaggio.</p>`}

    ${VV.length > 0 && html`<h2>Dove perde tempo nel traffico</h2>
    ${VV.map(([dd, V]) => html`<h3 class="verso">Verso ${L.capolinea[dd]}</h3>
      <p class="grande">L'ora di punta più lenta è ${tra(V.H)}: il viaggio da capolinea a capolinea dura <strong>${minuti(V.T)} minuti</strong>, di cui ${minuti(V.F)} fermo alle fermate.${V.sera ? ` La sera, tra le 21 e le 23, bastano ${minuti(V.T * V.sera.te / V.sera.tp)} minuti, di cui ${minuti(V.F * V.sera.fe / Math.max(1, V.sera.fp))} alle fermate.` : ""}</p>
      ${V.lenti.length ? html`<table class="fasce lenti"><thead><tr><th>I tratti più lenti</th><th>Ora di punta</th></tr></thead><tbody>${V.lenti.map((x) => html`<tr><td><span class="fn">Da ${nomeF(x.f[0])} a ${nomeF(x.f[x.f.length - 1])} <small>${x.f.length > 2 ? x.f.length - 1 + " fermate, " : ""}${fmt(Math.round(x.m / 10) * 10, 0)} m</small></span><span class="bin"><u style=${{ width: Math.min(100, 100 * x.kmh / 30) + "%" }}></u></span></td><td>${fmt(x.kmh, 1)} km/h</td></tr>`)}</tbody></table>` : html`<p class="nota">In questa direzione nessun tratto è molto più lento della media della linea.</p>`}`)}
    <p class="nota">Tratti lenti segnati in rosso sulla mappa. Dati basati sulla media dei giorni feriali.</p>

    <h2>Con una corsia preferenziale</h2>
    ${VV.map(([dd, V]) => html`<h3 class="verso">Verso ${L.capolinea[dd]}</h3>
      ${V.cand.length ? html`<p class="grande">In ${fmt(V.kmDue, 1)} km sui ${fmt(V.M / 1000, 1)} km totali del percorso, la strada ha più di una corsia ma non ha nessuna preferenziale. Se lì il bus viaggiasse libero dal traffico, il viaggio all'ora di punta durerebbe <strong>${minuti(V.T - V.risp)} minuti invece di ${minuti(V.T)}</strong>.</p>` : html`<p class="grande">In questa direzione non ci sono tratti con più di una corsia in cui il bus, all'ora di punta, perda tempo rispetto alla sera.</p>`}`)}
    ${punta > 0 && vel.d.rapporto < 0.995 && html`<p class="grande">Con le stesse vetture, sommando le due direzioni, all'ora di punta passerebbe una corsa ogni <strong>${ogni(punta / vel.d.rapporto)}</strong> invece di ${ogni(punta)}.</p>`}
    <p class="nota">Fonte sul numero di corsie: OpenStreetMap.</p>`}

    ${(() => { if (!storia.d) return null; const dd = storia.d.chiavi.filter((x) => rif.meta[x].orario && storia.d.get(x)?.cs >= 10); if (dd.length < 3) return null;
      const q = (x) => { const o = storia.d.get(x); return 100 * o.cv / o.cs; }, tipi = [["feriali", "Giorni feriali"], ["sabato", "Sabato"], ["festivi", "Domeniche e festivi"]].map(([tp, n]) => { const v = dd.filter((x) => tipoGiorno(x) === tp); let cs = 0, cv = 0; v.forEach((x) => { const o = storia.d.get(x); cs += o.cs; cv += o.cv; }); return cs ? [n, v.length, 100 * cv / cs] : null; }).filter(Boolean);
      return html`<h2>Com'è andata nel tempo</h2>
      <h3 class="tit3">Corse con posizione GPS trasmessa, giorno per giorno</h3>
      <${Linee} misura="servizio" alt=${180} eti=${dd.map(dataBreve)} titoli=${dd.map(dataLunga)} serie=${[{ nome: "Corse con GPS", colore: COL.reale, spesso: 2.5, val: dd.map(q) }]}/>
      <table class="fasce lenti"><thead><tr><th>Tipo di giorno</th><th>Giorni</th><th>Corse con GPS</th></tr></thead><tbody>${tipi.map(([n, g_, v]) => html`<tr><td>${n}</td><td>${g_}</td><td>${Math.round(v)}%</td></tr>`)}</tbody></table>`; })()}
  </aside>`;
}

function Metodo({ chiudi }) {
  return html`<div class="velo" onClick=${(e) => e.target === e.currentTarget && chiudi()}><div class="dialogo largo" role="dialog" aria-modal="true" aria-label="Dati e metodo"><button class="chiudi" aria-label="Chiudi" onClick=${chiudi}>×</button><${TestoMetodo}/>
    ${SITO?.pagine && html`<p class="nota"><a href="/metodo/">Questo testo su una pagina a sé, con i dati per linea da scaricare</a></p>`}</div></div>`;
}
/** Il testo di "Dati e metodo": nella finestra del sito e nella pagina /metodo/ scritta dalla build. */
export function TestoMetodo() {
  return html`<h1>Dati e metodo</h1>
    <p>Roma Servizi per la Mobilità pubblica la posizione dei bus e la sovrascrive di continuo. Questo sito la registra ogni 30 secondi, la confronta con l'orario ufficiale valido quel giorno e ogni mattina aggiunge la giornata precedente.</p>
    <h2>La funzione delle linee</h2><p>Dipende dalle corse previste per direzione tra le 7 e le 9 di un giorno feriale.</p><ul>${CLASSI.map((c) => html`<li><b>${c.nome}</b>: ${c.descr}.</li>`)}</ul>
    <h2>Previsto ed effettivo</h2><p>Una corsa prevista conta come effettuata se il suo bus ha trasmesso la posizione GPS. Quando la posizione non è trasmessa, la corsa può essere saltata oppure fatta da un bus che non trasmetteva: i dati non distinguono i due casi, quindi il risultato è una stima per difetto del servizio fatto. Sono escluse le ore in cui la raccolta si è interrotta.</p>
    <h2>Persone servite</h2><p>I residenti sono quelli del censimento ISTAT 2021 che abitano entro 300 metri in linea d'aria da una fermata della linea. I passeggeri saliti non sono pubblici. L'affollamento è trasmesso solo da una parte dei bus.</p>
    <h2>Tipo di bus e posti</h2><p>Ogni bus trasmette la sua matricola. Il modello e la lunghezza vengono dai gruppi di matricole censiti da <a href="https://romaatac.altervista.org/mezzi-di-roma/">Trasporti a Roma</a>, un sito indipendente di appassionati. I posti sono quelli di omologazione, seduti e in piedi, presi dalle stesse schede e dai comunicati dei costruttori. Le matricole non censite, circa il 5% delle corse, non contano.</p>
    <h2>Bus in coda e buchi</h2><p>A ogni fermata, dalle 6 alle 22, si confronta il tempo tra un bus e il successivo con l'intervallo previsto dall'orario. In coda: il bus arriva entro un quarto dell'intervallo previsto. Buco: il bus arriva dopo almeno il doppio dell'intervallo previsto e almeno 10 minuti. Se in mezzo c'era un passaggio previsto senza GPS, il buco non è certo e viene contato a parte.</p>
    <h2>Preferenziali</h2><p>Per ogni tratto tra due fermate si confronta il tempo di viaggio di giorno, dalle 7 alle 20, con quello della sera, dalle 21 alle 23, senza contare le soste alle fermate. La differenza, moltiplicata per i bus che passano, è il tempo perso nel traffico. Contano solo i tratti in cui la strada ha almeno due corsie nel verso del bus e nessuna preferenziale, secondo OpenStreetMap. Una preferenziale non recupera per forza tutto quel tempo.</p>
    <h2>Giorni in archivio</h2><table class="tab"><thead><tr><th>Giorno</th><th>Ore</th><th>Corse con GPS</th><th>Orario</th></tr></thead><tbody>${[...rif.ind.giorni].reverse().map((d) => { const o = orePresenti(d.giorno); return html`<tr><td>${dataLunga(d.giorno)}</td><td class="n">${o[0]}–${o[1]}</td><td class="n">${fmt(d.corse_viste, 0)}</td><td>${d.orario ? "presente" : "mancante"}</td></tr>`; })}</tbody></table>
    <h2>Fonti</h2><p>Orari e tempo reale: <a href="https://romamobilita.it">Roma Servizi per la Mobilità</a>. Popolazione: <a href="https://www.istat.it">ISTAT</a>, basi territoriali 2021. Mappa: <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> tramite <a href="https://overturemaps.org">Overture Maps</a>. Sito indipendente, non è un servizio di Roma Capitale né dei gestori.</p>`;
}

// Lettura dell'indirizzo: sul sito vero è un percorso (/301/, /municipio/15/, /preferenziali/), nell'anteprima sta dopo il cancelletto.
const SITO = globalThis.SITO || null;
const leggi = () => { let p = location.hash.replace(/^#\/?/, ""), m;
  if (!p && SITO) { p = location.pathname; try { p = decodeURIComponent(p); } catch {} p = p.replace(/^\/+|\/+$/g, ""); if (p && !p.includes("/") && !/^(preferenziali|linee|metodo)$/i.test(p)) p = "linea/" + p; }
  if ((m = p.match(/^linea\/([^?/]+)/i))) { let l = m[1]; try { l = decodeURIComponent(l); } catch {} l = rif.linee[l] ? l : Object.keys(rif.linee).find((k) => k.toLowerCase() === l.toLowerCase()); return l ? { t: "linea", id: l } : null; }
  if ((m = p.match(/^fermata\/([^?/]+)/i)) && rif.fermate[m[1]]) return { t: "fermata", id: m[1] };
  if ((m = p.match(/^municipio\/(\d+)/i)) && +m[1] >= 1 && +m[1] <= 15) return { t: "mun", id: +m[1] };
  if ((m = p.match(/^preferenziali(?:\/(\d+))?/i))) return { t: "pref", id: m[1] && +m[1] >= 1 && +m[1] <= 15 ? +m[1] : null };
  return null; };
// il titolo della scheda del browser segue la vista aperta
const intesta = (r) => { if (SITO) document.title = testata(r, rif.linee, { nomeFermata: r?.t === "fermata" ? rif.fermate[r.id]?.[0] : null }).titolo; };
function App() {
  const [via, setVia] = useState(leggi), [intro, setIntro] = useState(() => !leggi()), [met, setMet] = useState(false), [lenti, setLenti] = useState([]), [fuoco, setFuoco] = useState(null), [vis, setVis] = useState([0, 1, 2, 3]);
  const l = via?.t === "linea" ? via.id : null, munAperto = via?.t === "mun" || via?.t === "pref" ? via.id : null, palo = via?.t === "fermata" ? via.id : null;
  const [largo, setLargo] = useState(() => matchMedia("(min-width:901px)").matches), [leg, setLeg] = useState(false);
  useEffect(() => { const q = matchMedia("(min-width:901px)"), f = () => setLargo(q.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  useEffect(() => { const f = () => { const x = leggi(); setVia(x); intesta(x); if (x) setIntro(false); }; addEventListener("hashchange", f); addEventListener("popstate", f); return () => { removeEventListener("hashchange", f); removeEventListener("popstate", f); }; }, []);
  const vai = (r) => { setVia(r); setIntro(false); setLenti([]); setFuoco(null); if (r?.t === "linea" && r.id[0] === "n") setVis((v) => v.includes(4) ? v : [...v, 4]); try { history.pushState(null, "", indirizzo(r)); } catch {} intesta(r); document.querySelector(".scheda")?.scrollTo?.(0, 0); };
  const scegli = (x) => vai(!x ? null : x.startsWith("fermata:") ? { t: "fermata", id: x.slice(8) } : { t: "linea", id: x }), apriMun = (m) => vai(m ? { t: "mun", id: m } : null), apriPref = (m) => vai({ t: "pref", id: m || null });
  const segna = (tratti, zoom) => { setLenti(tratti || []); setFuoco(zoom || null); };
  const Municipi = ({ id }) => html`<select id=${id} class="nav" aria-label="Scegli un municipio" value="" onChange=${(e) => e.target.value && apriMun(+e.target.value)}><option value="">Scegli un municipio</option>${ROM.slice(1).map((r, i) => html`<option value=${i + 1}>Municipio ${r}</option>`)}</select>`;
  const [guasto, setGuasto] = useState(null);
  useEffect(() => intesta(via), []);   // una fermata si apre dalla pagina di riserva, che ha il titolo della home
  return html`<div class=${"pagina" + (via ? " con-scheda" : "")}>
    <div class="mapbox"><${MappaLinee} guasto=${setGuasto} lenti=${lenti} fuoco=${palo ? [{ f: [palo, palo] }] : fuoco} punto=${palo} contorno=${munAperto} spenta=${!!via && !l && !palo} scelta=${l} scegli=${scegli} visibili=${vis} vista=${(intro ? 0 : 1) + (largo ? 2 : 0) + (via ? 4 : 0)} margini=${via ? { top: largo ? 30 : 50 } : largo ? { left: 300 } : { top: 170, bottom: 30 }}/>
      <div class="insegna"><div class="banda"><a href=${indirizzo(null)} onClick=${(e) => { e.preventDefault(); vai(null); }}>Roma con i mezzi</a><small>${FIRMA}</small></div>
        <div class="dentro"><${CercaLinea} scegli=${scegli} id="cerca-mappa" breve/>
        <div class="navi"><${Municipi} id="mun-mappa"/><button class="bot" onClick=${() => apriPref(null)}>Dove serve una preferenziale</button></div>
        ${!largo && !via && html`<button class="testo apri" aria-expanded=${leg} onClick=${() => setLeg(!leg)}>${leg ? "Chiudi la legenda" : "Legenda: cosa vogliono dire i colori"}</button>`}
        <div class=${"classi" + (largo || leg ? "" : " chiusa")}>${CLASSI.map((c, i) => html`<label><input type="checkbox" checked=${vis.includes(i)} onChange=${() => setVis((v) => v.includes(i) ? v.filter((x) => x !== i) : [...v, i].sort())}/><i style=${{ background: c.colore, height: Math.max(2, c.largh * 1.6) + "px" }}></i><span>${c.nome}<small>${c.descr}</small></span></label>`)}</div>
        <button class=${"testo" + (largo || leg ? "" : " chiusa")} onClick=${() => setMet(true)}>Dati e metodo</button>${SITO?.pagine && html` <a class=${"testo tutte" + (largo || leg ? "" : " chiusa")} href="/linee/">Tutte le linee</a>`}</div></div>
      <a class="chi" href="https://giovanniforti.it" target="_blank" rel="noopener">Chi sono</a></div>
    ${l && html`<${Scheda} key=${l} l=${l} chiudi=${() => vai(null)} scegli=${scegli} segna=${segna}/>`}
    ${via?.t === "mun" && html`<${Municipio} key=${"m" + via.id} m=${via.id} apriLinea=${scegli} apriPref=${apriPref} segna=${segna} chiudi=${() => vai(null)}/>`}
    ${palo && html`<${Fermata} key=${"f" + palo} id=${palo} apri=${scegli} chiudi=${() => vai(null)}/>`}
    ${via?.t === "pref" && html`<${Preferenziali} mun=${via.id} cambiaMun=${apriPref} apriLinea=${scegli} apriMun=${apriMun} segna=${segna} chiudi=${() => vai(null)}/>`}
    ${intro && html`<div class="velo"><div class="dialogo giallo" role="dialog" aria-modal="true" aria-labelledby="t-intro"><div class="banda"><b>Roma con i mezzi</b><small>Giovanni Forti - Una città delle persone</small></div>
      <h1 id="t-intro">Analizza la tua linea</h1><${CercaLinea} scegli=${scegli} id="cerca-intro" auto=${largo}/>
      <h2 class="voce">Guarda il tuo municipio</h2><div class="romani">${ROM.slice(1).map((r, i) => html`<a href=${indirizzo({ t: "mun", id: i + 1 })} onClick=${(e) => { e.preventDefault(); apriMun(i + 1); }} aria-label=${"Municipio " + r}>${r}</a>`)}</div>
      <h2 class="voce">Tutta la città</h2><div class="due"><button class="bot grande" onClick=${() => apriPref(null)}>Dove serve una preferenziale</button><button class="bot grande chiaro" onClick=${() => setIntro(false)}>Esplora la mappa</button></div></div></div>`}
    ${met && html`<${Metodo} chiudi=${() => setMet(false)}/>`}
    ${guasto && html`<p class="avviso senza-mappa">${guasto}</p>`}</div>`;
}
// Nella build (pre.js) questo file si carica senza pagina: lì servono solo i componenti esportati.
const app = globalThis.document?.getElementById("app");
const entra = () => avvia().then(() => (app.textContent = "", render(html`<${App}/>`, app))).catch((e) => { console.error(e); const m = "Non riesco a caricare i dati. Ricarica la pagina tra poco.";
  // se la pagina ha già il suo testo scritto dalla build, resta: si aggiunge solo l'avviso
  if (app.querySelector(".statica")) { const p = document.createElement("p"); p.className = "avviso"; p.textContent = m; app.prepend(p); } else app.textContent = m; });
if (!app) {} else if (SITO?.impronta && !aperta(SITO)) { app.textContent = ""; render(html`<${Porta} sito=${SITO} entra=${() => { render(null, app); app.textContent = "Carico i dati dei bus…"; entra(); }}/>`, app); } else entra();
