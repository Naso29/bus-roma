import { h, render, Fragment } from "preact";
import htm from "htm";
export * from "preact/hooks";
export { h, render, Fragment };
export const html = htm.bind(h);
import { useState, useEffect } from "preact/hooks";
/** Esegue una promessa quando cambiano le dipendenze; tiene il risultato precedente mentre carica. */
export function useDati(f, deps) {
  const [s, setS] = useState({ d: null, carica: true, err: null });
  useEffect(() => { let vivo = true; setS((x) => ({ ...x, carica: true })); f().then((d) => vivo && setS({ d, carica: false, err: null }), (err) => { console.error(err); vivo && setS({ d: null, carica: false, err }); }); return () => { vivo = false; }; }, deps);
  return s;
}
