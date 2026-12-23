import { html, useState, useRef, useEffect } from "./h.js";
import { rif, nomeLuogo, dataBreve, dataLunga, dataDi, codice, piu, mese, FASCE, NOMI_GESTORI, parziale, giorniDi, settimana } from "./dati.js";

/** Un pezzo di frase cliccabile che apre un pannello. */
export function Pezzo({ testo, attivo, children, largo, sotto }) {
  const [ap, setA] = useState(false), ref = useRef(), [dx, setDx] = useState(0);
  useEffect(() => { if (!ap) return; const f = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setA(false); }; document.addEventListener("pointerdown", f); document.addEventListener("keydown", f);
    const p = ref.current.querySelector(".pan"), r = p.getBoundingClientRect(); setDx(Math.min(0, innerWidth - 10 - r.right + dx)); return () => { document.removeEventListener("pointerdown", f); document.removeEventListener("keydown", f); }; }, [ap]);
  return html`<span class="pezzo" ref=${ref}><button class=${"apri" + (attivo ? " on" : "")} aria-expanded=${ap} onClick=${() => { setDx(0); setA(!ap); }}>${testo}</button>
    ${ap && html`<div class=${"pan" + (largo ? " largo" : "")} style=${{ transform: `translateX(${dx}px)` }}>${typeof children === "function" ? children(() => setA(false)) : children}</div>`}</span>`;
}
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function SceltaLinee({ val, cambia, chiudi, singola }) {
  const [q, setQ] = useState(""), t = norm(q.trim());
  const lista = rif.nomiLinee.filter((l) => !t || norm(l).startsWith(t) || (t.length > 2 && Object.values(rif.linee[l].capolinea).some((c) => norm(c).includes(t))));
  const tocca = (l) => { if (singola) { cambia(l); chiudi && chiudi(); return; } cambia(val.includes(l) ? val.filter((x) => x !== l) : [...val, l]); };
  return html`<div class="sel"><input id="cerca-linea" type="search" placeholder="Numero o capolinea" value=${q} onInput=${(e) => setQ(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && lista[0] && tocca(lista[0])} autofocus/>
    ${!singola && html`<div class="due"><button class="testo" disabled=${!val.length} onClick=${() => cambia([])}>Tutte le linee</button>${val.length > 0 && html`<span class="nota">${val.length} scelte</span>`}</div>`}
    <div class="targhe">${lista.slice(0, 450).map((l) => html`<button key=${l} class=${"targa" + (val?.includes?.(l) && !singola ? " on" : "") + (l[0] === "n" ? " notte" : "")} title=${Object.values(rif.linee[l].capolinea).join(" / ")} onClick=${() => tocca(l)}>${l}</button>`)}${!lista.length && html`<p class="nota">Nessuna linea trovata.</p>`}</div></div>`;
}
export function SceltaLuogo({ val, cambia, chiudi }) {
  const [q, setQ] = useState(""), t = norm(q.trim());
  const zone = Object.values(rif.zone).sort((a, b) => a.nome.localeCompare(b.nome, "it"));
  const vai = (v) => { cambia(v); chiudi && chiudi(); };
  return html`<div class="sel"><input id="cerca-luogo" type="search" placeholder="Municipio o quartiere" value=${q} onInput=${(e) => setQ(e.target.value)} autofocus/>
    <div class="lista">${!t && html`<button class=${!val ? "on" : ""} onClick=${() => vai(null)}>Tutta Roma</button>`}
    ${Object.values(rif.mun).filter((m) => !t || norm(m.nome).includes(t)).map((m) => html`<button class=${val === "m" + m.id ? "on" : ""} onClick=${() => vai("m" + m.id)}>${m.nome}</button>`)}
    ${zone.filter((z) => !t || norm(z.nome).includes(t)).map((z) => html`<button class=${val === "z" + z.id ? "on" : ""} onClick=${() => vai("z" + z.id)}>${z.nome}<span>${rif.mun[z.mun].nome.replace("Municipio", "Mun.")}</span></button>`)}</div></div>`;
}
const TIPI = { tutti: "tutti i giorni", feriali: "solo feriali", sabato: "solo sabati", festivi: "solo domeniche e festivi" };
export function SceltaGiorni({ F, cambia, chiudi }) {
  const ult = rif.giorni[rif.giorni.length - 1], pri = rif.giorni[0];
  const [m, setM] = useState(F.a.slice(0, 6)), [ini, setI] = useState(null);
  const primo = m + "01", off = (dataDi(primo).getDay() + 6) % 7, nd = new Date(+m.slice(0, 4), +m.slice(4), 0).getDate();
  const spm = (n) => { const d = dataDi(primo); d.setMonth(d.getMonth() + n); setM(codice(d).slice(0, 6)); };
  const set = (da, a) => cambia({ da: da < pri ? pri : da, a: a > ult ? ult : a });
  const clic = (g) => { if (!ini) { setI(g); set(g, g); } else { set(ini < g ? ini : g, ini < g ? g : ini); setI(null); } };
  const rapidi = [["Ultimo giorno", ult, ult], ["Ultimi 7 giorni", piu(ult, -6), ult], ["Ultimi 30 giorni", piu(ult, -29), ult], ["Questa settimana", settimana(ult), ult], ["Questo mese", ult.slice(0, 6) + "01", ult], ["Tutto l'archivio", pri, ult]];
  return html`<div class="cal"><div class="rapidi">${rapidi.map(([n, a, b]) => html`<button onClick=${() => { set(a, b); setI(null); chiudi && chiudi(); }}>${n}</button>`)}</div>
    <div><div class="mese"><button aria-label="Mese precedente" onClick=${() => spm(-1)}>‹</button><b>${mese(primo)}</b><button aria-label="Mese successivo" onClick=${() => spm(1)}>›</button></div>
    <div class="gg">${["l", "m", "m", "g", "v", "s", "d"].map((x) => html`<i>${x}</i>`)}${Array.from({ length: off }, () => html`<span></span>`)}
    ${Array.from({ length: nd }, (_, i) => { const g = m + String(i + 1).padStart(2, "0"), c = !!rif.meta[g]; return html`<button disabled=${!c} class=${(g >= F.da && g <= F.a && c ? "on" : "") + (c && parziale(g) ? " parz" : "")} title=${c && parziale(g) ? "Raccolta parziale" : null} onClick=${() => clic(g)}>${i + 1}</button>`; })}</div>
    <p class="nota">${ini ? "Ora scegli l'ultimo giorno." : "Clicca il primo e l'ultimo giorno."} Sottolineati: raccolta parziale.</p>
    <label class="riga2">Tipo di giorno <select id="tipo-giorno" value=${F.tipo} onChange=${(e) => cambia({ tipo: e.target.value })}>${Object.entries(TIPI).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select></label></div></div>`;
}
export function SceltaOre({ F, cambia }) {
  const op = (a, b, v, f, id) => html`<select id=${id} value=${v} onChange=${(e) => f(+e.target.value)}>${Array.from({ length: b - a + 1 }, (_, i) => html`<option value=${a + i}>${a + i}:00</option>`)}</select>`;
  return html`<div class="sel"><div class="lista">${[[5, 24, "Tutta la giornata"], ...FASCE].map(([a, b, n]) => html`<button class=${F.h0 === a && F.h1 === b ? "on" : ""} onClick=${() => cambia({ h0: a, h1: b })}>${n}<span>${a}–${b}</span></button>`)}</div>
    <div class="riga2">dalle ${op(4, 23, F.h0, (v) => cambia({ h0: v, h1: Math.max(F.h1, v + 1) }), "ora-da")} alle ${op(5, 24, F.h1, (v) => cambia({ h1: v, h0: Math.min(F.h0, v - 1) }), "ora-a")}</div></div>`;
}
export const testoGiorni = (F) => (F.da === F.a ? dataLunga(F.da) : `dal ${dataBreve(F.da)} al ${dataBreve(F.a)}`) + (F.tipo !== "tutti" ? `, ${TIPI[F.tipo]}` : "");
export const testoLinee = (F) => F.linee.length ? (F.linee.length === 1 ? `linea ${F.linee[0]}` : F.linee.length < 5 ? `linee ${F.linee.join(", ")}` : `${F.linee.length} linee`) : "tutte le linee";
export const testoOre = (F) => F.h0 === 5 && F.h1 === 24 ? "tutto il giorno" : `dalle ${F.h0} alle ${F.h1}`;

export function Frase({ F, cambia, senzaLinee, senzaLuogo }) {
  const gg = giorniDi(F), soloParz = gg.length > 0 && gg.every(parziale);
  return html`<div class="frase">
    ${!senzaLinee && html`<${Pezzo} testo=${testoLinee(F)} attivo=${F.linee.length} largo>${() => html`<${SceltaLinee} val=${F.linee} cambia=${(v) => cambia({ linee: v })}/>`}<//>`}
    ${!senzaLuogo && html`<${Pezzo} testo=${nomeLuogo(F.luogo)} attivo=${F.luogo}>${(c) => html`<${SceltaLuogo} val=${F.luogo} cambia=${(v) => cambia({ luogo: v })} chiudi=${c}/>`}<//>`}
    <${Pezzo} testo=${testoGiorni(F)} attivo=${true} largo>${(c) => html`<${SceltaGiorni} F=${F} cambia=${cambia} chiudi=${c}/>`}<//>
    <${Pezzo} testo=${testoOre(F)} attivo=${F.h0 !== 5 || F.h1 !== 24}>${() => html`<${SceltaOre} F=${F} cambia=${cambia}/>`}<//>
    ${!senzaLinee && html`<${Pezzo} testo=${F.gestore ? NOMI_GESTORI[F.gestore] || F.gestore : "tutti i gestori"} attivo=${F.gestore}>${(c) => html`<div class="sel"><div class="lista">${[null, ...rif.gestori].map((g) => html`<button class=${F.gestore === g ? "on" : ""} onClick=${() => { cambia({ gestore: g }); c(); }}>${g ? NOMI_GESTORI[g] || g : "Tutti i gestori"}</button>`)}</div></div>`}<//>`}
    ${soloParz && html`<span class="nota">Raccolta parziale</span>`}
  </div>`;
}
