import { html, useState, useRef, useEffect, useLayoutEffect } from "./h.js";
import { MISURE, mostra, fmt, classe, tinte, soglieDi, VUOTO } from "./dati.js";
export const COL = { reale: "#8a1538", orario: "#223039", muto: "#8b979d" };
export const SERIE = ["#9f2f45", "#1f6f8b", "#c98a1b", "#4d7a3a", "#6b5b95", "#223039", "#c55f6c", "#7d8a91"];

export function useLargh() {
  const ref = useRef(), [w, setW] = useState(0);
  useLayoutEffect(() => { const f = () => ref.current && setW(ref.current.clientWidth); f(); const o = new ResizeObserver(f); o.observe(ref.current); return () => o.disconnect(); }, []);
  return [ref, w];
}
export function tacche(max, n = 4) {
  if (!(max > 0)) return [0, 1];
  const g = max / n, p = 10 ** Math.floor(Math.log10(g)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= g);
  const o = []; for (let v = 0; v < max + s * 0.999; v += s) o.push(+v.toFixed(6)); return o;
}
const asse = (v) => fmt(v, v % 1 ? 1 : 0);

/** serie: [{nome, colore, tratto, val:[numero|null]}] su etichette comuni. Niente curve ammorbidite, i buchi restano buchi. */
export function Linee({ eti, titoli, serie, misura, alt = 200, barre = false }) {
  const [ref, w] = useLargh(), [i, setI] = useState(null);
  const vv = serie.flatMap((s) => s.val).filter((v) => v != null), T = tacche(Math.max(...vv, 0)), max = T[T.length - 1];
  const lat = !barre && serie.length > 1 && w > 420, mx = 34, md = lat ? 104 : 12, W = Math.max(0, w - mx - md), H = alt - 34;
  const n = eti.length, passo = W / Math.max(1, n), X = (k) => mx + passo * (k + 0.5), Y = (v) => 8 + H * (1 - v / max);
  const ogni = Math.ceil((Math.max(...eti.map((e) => String(e).length), 1) * 7 + 8) / passo) || 1;
  const muovi = (e) => { const r = ref.current.getBoundingClientRect(); const k = Math.floor((e.clientX - r.left - mx) / passo); setI(k >= 0 && k < n ? k : null); };
  // etichette finali all'altezza della linea, distanziate senza cambiare l'ordine
  let fin = [];
  if (lat) {
    fin = serie.map((s) => { let k = n - 1; while (k >= 0 && s.val[k] == null) k--; return k < 0 ? null : { s, y: Y(s.val[k]) }; }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (let k = 1; k < fin.length; k++) fin[k].y = Math.max(fin[k].y, fin[k - 1].y + 14);
    const over = fin.length ? fin[fin.length - 1].y - (H + 8) : 0; if (over > 0) for (let k = fin.length - 1; k >= 0; k--) fin[k].y = Math.min(fin[k].y, H + 8 - (fin.length - 1 - k) * 14);
  }
  const bw = Math.max(1, passo * 0.72 / (barre ? serie.length : 1));
  return html`<div class="graf" ref=${ref} style=${{ height: alt + "px" }} onPointerMove=${muovi} onPointerDown=${muovi} onPointerLeave=${() => setI(null)}>
    ${w > 0 && html`<svg width=${w} height=${alt} role="img" aria-label=${`Grafico: ${MISURE[misura].nome}`}>
      ${T.map((t) => html`<g><line x1=${mx} x2=${mx + W} y1=${Y(t)} y2=${Y(t)} class="gr"/><text x=${mx - 6} y=${Y(t) + 4} text-anchor="end">${asse(t)}</text></g>`)}
      ${eti.map((e, k) => k % ogni === 0 && html`<text x=${X(k)} y=${alt - 8} text-anchor="middle">${e}</text>`)}
      ${i != null && html`<line x1=${X(i)} x2=${X(i)} y1="8" y2=${H + 8} class="cur"/>`}
      ${barre ? serie.map((s, j) => s.val.map((v, k) => v != null && html`<rect x=${X(k) - passo * 0.36 + j * bw} width=${Math.max(1, bw - 1)} y=${Y(v)} height=${H + 8 - Y(v)} fill=${s.colore}/>`))
      : serie.map((s) => { let d = "", su = false; const soli = []; s.val.forEach((v, k) => { if (v == null) { su = false; return; } d += (su ? "L" : "M") + X(k).toFixed(1) + " " + Y(v).toFixed(1); su = true; if (s.val[k - 1] == null && s.val[k + 1] == null) soli.push(k); });
        return html`<g><path d=${d} fill="none" stroke=${s.colore} stroke-width=${s.spesso || 2} stroke-dasharray=${s.tratto || null}/>${soli.map((k) => html`<circle cx=${X(k)} cy=${Y(s.val[k])} r="3.5" fill=${s.colore}/>`)}${i != null && s.val[i] != null && html`<circle cx=${X(i)} cy=${Y(s.val[i])} r="4" fill=${s.colore}/>`}</g>`; })}
      ${fin.map((f) => html`<text x=${mx + W + 6} y=${f.y + 4} style=${{ fill: f.s.colore, fontWeight: 600 }}>${f.s.nome.length > 15 ? f.s.nome.slice(0, 14) + "…" : f.s.nome}</text>`)}
    </svg>`}
    ${i != null && html`<div class="tip" style=${{ left: Math.min(Math.max(X(i), 70), w - 90) + "px" }}><b>${(titoli || eti)[i]}</b>${serie.map((s) => html`<span><i style=${{ background: s.colore }}></i>${s.nome} <strong>${mostra(misura, s.val[i])}</strong></span>`)}</div>`}
    ${!lat && serie.length > 1 && html`<div class="leg">${serie.map((s) => html`<span><i style=${{ background: s.colore }}></i>${s.nome}</span>`)}</div>`}
  </div>`;
}

export function Barre({ righe, misura, scegli, max: nmax = 12, colore, rif }) {
  const [tutte, setT] = useState(false);
  const vis = tutte ? righe : righe.slice(0, nmax), M = Math.max(...righe.map((r) => Math.max(r.v || 0, r.p || 0)), 0.0001);
  return html`<div class="barre">${vis.map((r) => html`<button class="riga" disabled=${!scegli} onClick=${() => scegli && scegli(r)} key=${r.k}>
      <span class="et">${r.targa ? html`<b class="targa">${r.nome}</b>` : r.nome}</span>
      <span class="ba"><i style=${{ width: Math.max(0, 100 * r.v / M) + "%", background: r.colore || colore || COL.reale }}></i>${r.p != null && html`<u style=${{ left: 100 * r.p / M + "%" }}></u>`}</span>
      <span class="va">${mostra(misura, r.v)}</span></button>`)}
    ${righe.length > nmax && html`<button class="testo" onClick=${() => setT(!tutte)}>${tutte ? "Mostra meno" : `Mostra tutte (${righe.length})`}</button>`}</div>`;
}

export function Calore({ q, dimX, dimY, misura, etX, etY }) {
  const vals = q.serie.flatMap((s) => q.chiavi.map((k) => q.val(k, s))), so = soglieDi(misura, vals), C = tinte(misura);
  return html`<div class="scorri"><table class="calore"><thead><tr><th></th>${q.chiavi.map((k) => html`<th>${etX(k)}</th>`)}</tr></thead><tbody>
    ${q.serie.map((s) => html`<tr><th>${etY(s)}</th>${q.chiavi.map((k) => { const v = q.val(k, s), c = classe(misura, v, so); return html`<td title=${`${etY(s)}, ${etX(k)}: ${mostra(misura, v)}`} style=${{ background: c < 0 ? VUOTO : C[c], color: c > 2 ? "#fff" : "#1b2529" }}>${v == null ? "" : fmt(v, v < 10 && MISURE[misura].dec ? 1 : 0)}</td>`; })}</tr>`)}</tbody></table></div>`;
}
export function Scala({ misura, soglie }) {
  const M = MISURE[misura], so = soglie || M.soglie, C = tinte(misura), inv = M.verso === -1;
  const et = so.map((s) => fmt(s, s % 1 ? 1 : 0));
  return html`<div class="scala"><div class="cl">${C.map((c) => html`<i style=${{ background: c }}></i>`)}</div><div class="nu">${et.map((e) => html`<span>${e}</span>`)}</div>
    <p>${M.unita ? M.unita + ". " : ""}${M.verso === 0 ? "Più scuro: più passaggi." : "Più scuro: peggio."}</p></div>`;
}
