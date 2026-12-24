// Schermata di accesso dell'anteprima: ferma chi capita qui per caso, non protegge i dati.
// Nel sito c'è solo l'impronta della password (SHA-256 ripetuto con un sale), mai la password.
import { html, useState } from "./h.js";

const K = Uint32Array.from([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
const r = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 di una stringa, in esadecimale. Scritto qui perché crypto.subtle non c'è finché il sito non è in https. */
export function sha256(testo) {
  const b = new TextEncoder().encode(testo), n = b.length, m = new Uint8Array(((n + 9 + 63) >> 6) << 6), v = new DataView(m.buffer);
  m.set(b); m[n] = 0x80; v.setUint32(m.length - 8, Math.floor(n / 0x20000000)); v.setUint32(m.length - 4, (n << 3) >>> 0);
  const h = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(o + 4 * i);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], c = w[i - 2]; w[i] = (w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(c, 17) ^ r(c, 19) ^ (c >>> 10))) >>> 0; }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return [...h].map((x) => x.toString(16).padStart(8, "0")).join("");
}

export const GIRI = 2000;
/** Impronta della password: maiuscole e spazi ai bordi non contano. */
export function impronta(sale, parola) { let x = sha256(sale + ":" + parola.trim().toLowerCase()); for (let i = 0; i < GIRI; i++) x = sha256(x + sale); return x; }

const CHIAVE = "rcm-accesso";
export const aperta = (s) => { try { return localStorage.getItem(CHIAVE) === s.impronta; } catch { return false; } };

export function Porta({ sito, entra }) {
  const [p, setP] = useState(""), [no, setNo] = useState(false);
  const prova = (e) => { e.preventDefault(); if (impronta(sito.sale, p) !== sito.impronta) return setNo(true); try { localStorage.setItem(CHIAVE, sito.impronta); } catch {} entra(); };
  return html`<div class="velo porta"><form class="dialogo giallo" onSubmit=${prova} aria-labelledby="t-porta"><div class="banda"><b>Roma con i mezzi</b><small>Giovanni Forti - Una città delle persone</small></div>
    <h1 id="t-porta">Sito in anteprima</h1><p>Per entrare serve la password che ti è stata data.</p>
    <label for="parola">Password</label><input id="parola" type="password" autocomplete="current-password" autofocus value=${p} onInput=${(e) => { setP(e.target.value); setNo(false); }} aria-invalid=${no} aria-describedby=${no ? "parola-no" : null}/>
    ${no && html`<p id="parola-no" class="errore" role="alert">Password sbagliata. Riprova.</p>`}
    <button class="bot grande" type="submit">Entra</button></form></div>`;
}
