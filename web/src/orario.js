import { html, useState, useRef, useEffect, useMemo } from "./h.js";
import { rif } from "./dati.js";
import { useLargh, COL } from "./grafici.js";
const ora = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, "0")}`; };

/** Orario grafico (Marey): tempo in orizzontale, fermate in verticale, una linea per corsa. */
export function Orario({ dati, dir, h0, h1, alt = 520 }) {
  const [ref, w] = useLargh(), cv = useRef(), [vista, setV] = useState([h0 * 3600, h1 * 3600]), [att, setA] = useState(null), drag = useRef();
  useEffect(() => setV([h0 * 3600, h1 * 3600]), [h0, h1]);
  const M = useMemo(() => {
    const cont = {}; dati.corse.forEach((c) => { if (dati.percorsi[c[0]].d === dir) cont[c[0]] = (cont[c[0]] || 0) + 1; });
    const pi = Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0]; if (pi == null) return null;
    const P = dati.percorsi[pi], pos = new Map(P.f.map((f, i) => [f, P.m[i]])), len = P.m[P.m.length - 1];
    const corse = dati.corse.filter((c) => dati.percorsi[c[0]].d === dir).map((c) => {
      const p = dati.percorsi[c[0]], pp = [], rr = []; let t = c[1];
      // le varianti di percorso si leggono solo sulle fermate in comune con il percorso principale
      p.f.forEach((f, i) => { if (i) t += c[2][i - 1]; const y = c[0] == pi ? p.m[i] : pos.get(f); if (y == null) return; pp.push([t * 10, y, f]); if (c[4] && c[4][i] != null) rr.push([(t + c[4][i]) * 10, y, f, c[4][i] * 10]); });
      return { pp, rr, s: c[3] };
    });
    return { P, len, corse };
  }, [dati, dir]);
  const lat = w > 640 ? 168 : 92, W = Math.max(10, w - lat - 8), H = alt - 30;
  const X = (t) => lat + W * (t - vista[0]) / (vista[1] - vista[0]), Y = (m) => 14 + (H - 14) * m / M.len;
  useEffect(() => { if (!w || !M) return; const c = cv.current, r = Math.min(2, devicePixelRatio || 1); c.width = w * r; c.height = alt * r; const g = c.getContext("2d"); g.scale(r, r); g.clearRect(0, 0, w, alt);
    g.font = "13px 'Sofia Sans', sans-serif"; g.textBaseline = "middle";
    // etichette delle fermate, solo dove c'e' posto; i capolinea sempre
    let ult = -99; const n = M.P.f.length, yl = Y(M.len);
    M.P.f.forEach((f, i) => { const y = Y(M.P.m[i]), fine = i === n - 1; g.strokeStyle = "#e6e8e6"; g.lineWidth = 1; g.beginPath(); g.moveTo(lat, y); g.lineTo(w - 8, y); g.stroke(); if (!fine && (y - ult < 15 || (i && yl - y < 15))) return; ult = y; let s = rif.fermate[f]?.[0] || f; if (g.measureText(s).width > lat - 14) { while (s.length > 3 && g.measureText(s + "…").width > lat - 14) s = s.slice(0, -1).trimEnd(); s += "…"; } g.fillStyle = i === 0 || fine ? "#1b2529" : "#59666c"; g.textAlign = "right"; g.fillText(s, lat - 8, y); });
    const dur = (vista[1] - vista[0]) / 3600, pas = dur > 9 ? 7200 : dur > 3.5 ? 3600 : dur > 1.6 ? 1800 : 600; g.textAlign = "center";
    for (let t = Math.ceil(vista[0] / pas) * pas; t <= vista[1]; t += pas) { const x = X(t); g.strokeStyle = "#d5d9d8"; g.beginPath(); g.moveTo(x, 14); g.lineTo(x, H); g.stroke(); g.fillStyle = "#4a565c"; if (x > lat + 8 && x < w - 18) g.fillText(ora(t), x, H + 16); }
    g.save(); g.beginPath(); g.rect(lat, 8, W, H); g.clip();
    const tr = (pp) => { g.beginPath(); let gi = false; for (const [t, m] of pp) { const x = X(t), y = Y(m); gi ? g.lineTo(x, y) : g.moveTo(x, y); gi = true; } g.stroke(); };
    for (const k of M.corse) { if (!k.pp.length) continue; if (k.s === 0) { g.strokeStyle = "#223039"; g.lineWidth = 1.3; g.setLineDash([2, 4]); } else { g.strokeStyle = "#b4bcc0"; g.lineWidth = 1; g.setLineDash([]); } tr(k.pp); }
    g.setLineDash([]); for (const k of M.corse) { g.strokeStyle = COL.reale; g.globalAlpha = att && att.k !== k ? 0.35 : 0.95; g.lineWidth = att?.k === k ? 3.2 : 1.7; if (k.rr.length > 1) tr(k.rr); }
    g.globalAlpha = 1; if (att) { g.fillStyle = COL.reale; g.beginPath(); g.arc(X(att.p[0]), Y(att.p[1]), 5, 0, 7); g.fill(); }
    g.restore();
  }, [w, M, vista, att, alt]);
  const cerca = (e) => { const r = cv.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (drag.current) { const d = drag.current, dt = (d.x - x) / W * (d.v[1] - d.v[0]), L = d.v[1] - d.v[0]; const a = Math.min(Math.max(d.v[0] + dt, 4 * 3600), 25 * 3600 - L); if (Math.abs(d.x - x) > 3) setV([a, a + L]); return; }
    let b = null, bd = 18; for (const k of M.corse) for (const p of k.rr) { const d = Math.hypot(X(p[0]) - x, Y(p[1]) - y); if (d < bd) { bd = d; b = { k, p }; } }
    if (b) { let pr = null; for (const k of M.corse) if (k !== b.k) for (const p of k.rr) if (p[2] === b.p[2] && p[0] <= b.p[0] && (pr == null || p[0] > pr)) pr = p[0]; b.pr = pr; } setA(b); };
  const zoom = (f) => setV(([a, b]) => { const c = (a + b) / 2, L = Math.min(Math.max((b - a) * f, 1800), 20 * 3600); const s = Math.min(Math.max(c - L / 2, 4 * 3600), 25 * 3600 - L); return [s, s + L]; });
  if (!M) return html`<p class="nota" ref=${ref}>In questa direzione non ci sono corse registrate.</p>`;
  return html`<div class="orario" ref=${ref}><canvas ref=${cv} style=${{ width: "100%", height: alt + "px" }} role="img" aria-label="Orario grafico della linea: tempo in orizzontale, fermate in verticale"
      onPointerDown=${(e) => { drag.current = { x: e.clientX - cv.current.getBoundingClientRect().left, v: vista }; cv.current.setPointerCapture(e.pointerId); }} onPointerUp=${(e) => { drag.current = null; cerca(e); }} onPointerCancel=${() => (drag.current = null)} onPointerMove=${cerca} onPointerLeave=${() => !drag.current && setA(null)}></canvas>
    <div class="ctrl"><button aria-label="Ingrandisci il tempo" onClick=${() => zoom(0.5)}>+</button><button aria-label="Riduci il tempo" onClick=${() => zoom(2)}>−</button></div>
    ${att && html`<div class="tip" style=${{ left: Math.min(Math.max(X(att.p[0]), 110), w - 120) + "px", top: Math.max(0, Y(att.p[1]) - 84) + "px" }}><b>${rif.fermate[att.p[2]]?.[0]}</b><span>Passato alle <strong>${ora(att.p[0])}</strong></span>${att.pr != null && html`<span>${Math.round((att.p[0] - att.pr) / 60) === 0 ? "Attaccato al bus precedente" : html`<strong>${Math.round((att.p[0] - att.pr) / 60)} min</strong> dopo il bus precedente`}</span>`}<span>${Math.abs(att.p[3]) < 60 ? "In orario" : `${Math.round(Math.abs(att.p[3]) / 60)} min ${att.p[3] > 0 ? "dopo" : "prima del"}${att.p[3] > 0 ? " l'" : "l'"}orario`}</span></div>`}
    <div class="leg"><span><i style=${{ background: COL.reale }}></i>Passaggio reale</span><span><i style=${{ background: "#b4bcc0" }}></i>Orario ufficiale</span><span><i class="punt"></i>Corsa in orario, posizione GPS non trasmessa</span></div></div>`;
}

