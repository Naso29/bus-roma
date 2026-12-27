import { h, render, Fragment } from "preact";
import htm from "htm";
export * from "preact/hooks";
export { h, render, Fragment };
export const html = htm.bind(h);
import { useState, useEffect } from "preact/hooks";
/** Esegue una promessa quando cambiano le dipendenze; tiene il risultato precedente mentre carica. */
/** Quando la build scrive le pagine (pre.js) non ci sono effetti: i dati si raccolgono in più passate e si leggono da qui. */
export const PRE = { on: false, dati: new Map(), attese: new Map() };
export function useDati(f, deps) {
  if (PRE.on) { const k = f.toString() + "|" + JSON.stringify(deps); if (PRE.dati.has(k)) return { d: PRE.dati.get(k), carica: false, err: null }; if (!PRE.attese.has(k)) PRE.attese.set(k, f().catch(() => null)); return { d: null, carica: true, err: null }; }
  const [s, setS] = useState({ d: null, carica: true, err: null });
  useEffect(() => { let vivo = true; setS((x) => ({ ...x, carica: true })); f().then((d) => vivo && setS({ d, carica: false, err: null }), (err) => { console.error(err); vivo && setS({ d: null, carica: false, err }); }); return () => { vivo = false; }; }, deps);
  return s;
}
