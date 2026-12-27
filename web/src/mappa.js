import { html, useRef, useEffect, useState } from "./h.js";
import * as ml from "maplibre-gl";
import { PMTiles, Protocol } from "pmtiles";
import { rif, json, CLASSI, classeLinea, ordLinee } from "./dati.js";

ml.setWorkerUrl(new URL("maplibre-worker.js", document.baseURI).href);
// Legge l'archivio della mappa a pezzi se il server lo permette, altrimenti lo scarica intero.
const URLB = "base.pmtiles.bin"; let intero;
const fonte = { getKey: () => "base", async getBytes(o, l, signal) {
  if (!intero) { const r = await fetch(URLB, { headers: { Range: `bytes=${o}-${o + l - 1}` }, signal }); if (r.status === 206) return { data: await r.arrayBuffer() }; intero = Promise.resolve(r.arrayBuffer()); }
  return { data: (await intero).slice(o, o + l) };
} };
const prot = new Protocol(); prot.add(new PMTiles(fonte)); ml.addProtocol("pmtiles", prot.tile);
const F = ["Sofia Sans"], larg = (a, b, c) => ["interpolate", ["exponential", 1.6], ["zoom"], 9, a, 13, b, 17, c];
const VIE = ["match", ["get", "c"], ["motorway", "trunk"], 3, ["primary"], 2.2, ["secondary"], 1.6, ["tertiary"], 1.1, 0.6];
const lv = (k) => ["interpolate", ["exponential", 1.6], ["zoom"], 9, ["*", 0.35 * k, VIE], 13, ["*", 1.1 * k, VIE], 17, ["*", 6 * k, VIE]];
// fondo stradale chiaro: strade bianche con bordo grigio su fondo grigio chiarissimo
const stile = () => ({ version: 8, sources: { base: { type: "vector", url: "pmtiles://base", attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>' } }, layers: [
  { id: "fondo", type: "background", paint: { "background-color": "#f1f1ef" } },
  { id: "verde", type: "fill", source: "base", "source-layer": "verde", paint: { "fill-color": "#e7ebe3" } },
  { id: "acqua", type: "fill", source: "base", "source-layer": "acqua", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#d3dde1" } },
  { id: "strade-b", type: "line", source: "base", "source-layer": "strade", minzoom: 11, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#d9d9d6", "line-width": lv(1.5) } },
  { id: "strade", type: "line", source: "base", "source-layer": "strade", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": lv(1) } },
  { id: "ferrovia", type: "line", source: "base", "source-layer": "ferrovia", paint: { "line-color": "#b9bdbd", "line-width": larg(0.5, 1, 2), "line-dasharray": [4, 2] } },
  { id: "vie", type: "symbol", source: "base", "source-layer": "strade", minzoom: 14, layout: { "symbol-placement": "line", "text-field": ["get", "n"], "text-font": F, "text-size": 11 }, paint: { "text-color": "#7b8387", "text-halo-color": "#ffffff", "text-halo-width": 1.2 } },
  { id: "luoghi", type: "symbol", source: "base", "source-layer": "luoghi", minzoom: 11.5, layout: { "text-field": ["get", "n"], "text-font": F, "text-size": 12 }, paint: { "text-color": "#59666c", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } },
] });
const vuota = { type: "FeatureCollection", features: [] };
const ROMA = [[12.235, 41.655], [12.855, 42.14]];
function bordi(geo) { const b = [180, 90, -180, -90]; const g = (c) => typeof c[0] === "number" ? (b[0] = Math.min(b[0], c[0]), b[1] = Math.min(b[1], c[1]), b[2] = Math.max(b[2], c[0]), b[3] = Math.max(b[3], c[1])) : c.forEach(g); g(geo); return [[b[0], b[1]], [b[2], b[3]]]; }
const colori = ["match", ["get", "c"], ...CLASSI.flatMap((c, i) => [i, c.colore]), "#999"];
const spess = (k) => ["interpolate", ["exponential", 1.5], ["zoom"], 9, ["*", 0.45 * k, ["get", "w"]], 13, ["*", k, ["get", "w"]], 16, ["*", 2.2 * k, ["get", "w"]]];

/** Tutte le linee, spesse e scure secondo la loro funzione. scelta: linea evidenziata; visibili: classi accese. */
const CENTRO = [[12.33, 41.78], [12.68, 42.02]];   // dentro e attorno al raccordo: dove stanno quasi tutte le linee
export function MappaLinee({ scelta, scegli, visibili, margini, lenti = [], vista = 0, fuoco = null, contorno = null, spenta = false, punto = null, guasto }) {
  const div = useRef(), st = useRef({}), [pronta, setP] = useState(false), [err, setErr] = useState(null);
  st.current.scegli = scegli; st.current.margini = margini;
  useEffect(() => {
    let m; try { m = new ml.Map({ container: div.current, style: stile(), bounds: ROMA, fitBoundsOptions: { padding: 10 }, minZoom: 8.5, maxZoom: 17, maxBounds: [[11.7, 41.35], [13.4, 42.45]], attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, locale: { "NavigationControl.ZoomIn": "Ingrandisci", "NavigationControl.ZoomOut": "Riduci" } }); }
    catch (e) { const m = "Il browser non riesce a disegnare la mappa (WebGL non disponibile)."; guasto ? guasto(m) : setErr(m); return; }
    st.current.m = m; m.touchZoomRotate.disableRotation();
    m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-left");
    const pop = new ml.Popup({ closeButton: false, closeOnClick: false, className: "popm", maxWidth: "280px" });
    const scelte = new ml.Popup({ closeButton: true, className: "pops", maxWidth: "280px" });
    m.on("load", async () => {
      const t = await json("rif/tracciati.json");
      const fs = Object.keys(t).sort(ordLinee).flatMap((l) => { const c = classeLinea(l); return Object.values(t[l]).map((g) => ({ type: "Feature", properties: { l, c, w: CLASSI[c].largh }, geometry: { type: "LineString", coordinates: g } })); });
      st.current.fs = fs;
      m.addSource("linee", { type: "geojson", data: { type: "FeatureCollection", features: fs } }); m.addSource("ferm", { type: "geojson", data: vuota }); m.addSource("lenti", { type: "geojson", data: vuota }); m.addSource("punto", { type: "geojson", data: vuota }); m.addSource("mun", { type: "geojson", data: vuota });
      const lay = { "line-join": "round", "line-cap": "round", "line-sort-key": ["-", 5, ["get", "c"]] };
      m.addLayer({ id: "linee", type: "line", source: "linee", layout: lay, paint: { "line-color": colori, "line-width": spess(1), "line-opacity": 0.9 } }, "vie");
      m.addLayer({ id: "sel-b", type: "line", source: "linee", filter: ["==", ["get", "l"], ""], layout: lay, paint: { "line-color": "#ffd500", "line-width": larg(5, 9, 16) } }, "vie");
      m.addLayer({ id: "sel", type: "line", source: "linee", filter: ["==", ["get", "l"], ""], layout: lay, paint: { "line-color": "#111111", "line-width": larg(2, 3.6, 7) } }, "vie");
      m.addLayer({ id: "mun", type: "line", source: "mun", paint: { "line-color": "#111111", "line-width": 2.5 } });
      m.addLayer({ id: "lenti", type: "line", source: "lenti", layout: { "line-cap": "round" }, paint: { "line-color": "#d5002b", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5, 14, 9, 17, 14] } });
      m.addLayer({ id: "ferm", type: "circle", source: "ferm", minzoom: 11.5, paint: { "circle-color": "#ffffff", "circle-stroke-color": "#111111", "circle-stroke-width": 1.5, "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 1.6, 15, 5] } });
      m.addLayer({ id: "ferm-n", type: "symbol", source: "ferm", minzoom: 14.5, layout: { "text-field": ["get", "n"], "text-font": F, "text-size": 11, "text-offset": [0, 1], "text-anchor": "top" }, paint: { "text-color": "#1b2529", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      const sotto = (e) => { const f = m.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ["linee"] }); const u = new Map(); f.forEach((x) => u.has(x.properties.l) || u.set(x.properties.l, x.properties.c)); return [...u].sort((a, b) => a[1] - b[1] || ordLinee(a[0], b[0])).map((x) => x[0]); };
      const targa = (l) => { const b = document.createElement("b"); b.className = "targa" + (l[0] === "n" ? " notte" : ""); b.textContent = l; return b; };
      m.on("mousemove", (e) => { const ls = sotto(e); m.getCanvas().style.cursor = ls.length ? "pointer" : ""; if (!ls.length || scelte.isOpen()) return pop.remove(); const d = document.createElement("div"); d.className = "righe"; ls.slice(0, 8).forEach((l) => d.append(targa(l))); if (ls.length > 8) d.append(` +${ls.length - 8}`); if (ls.length === 1) { const s = document.createElement("span"); s.textContent = Object.values(rif.linee[ls[0]].capolinea).join(" – "); d.append(s); } pop.setLngLat(e.lngLat).setDOMContent(d).addTo(m); });
      m.on("mouseout", () => pop.remove());
      m.on("click", (e) => { const ls = sotto(e); pop.remove(); if (!ls.length) return; if (ls.length === 1) return st.current.scegli(ls[0]);
        const d = document.createElement("div"), p = document.createElement("p"); p.textContent = `Qui passano ${ls.length} linee. Quale apro?`; const r = document.createElement("div"); r.className = "righe"; ls.forEach((l) => { const b = document.createElement("button"); b.className = "targa" + (l[0] === "n" ? " notte" : ""); b.textContent = l; b.title = Object.values(rif.linee[l].capolinea).join(" – "); b.addEventListener("click", () => { scelte.remove(); st.current.scegli(l); }); r.append(b); }); d.append(p, r); scelte.setLngLat(e.lngLat).setDOMContent(d).addTo(m); });
      setP(true);
    });
    m.on("error", (e) => console.warn("mappa:", e.error?.message));
    const o = new ResizeObserver(() => m.resize()); o.observe(div.current);
    return () => { o.disconnect(); m.remove(); };
  }, []);
  useEffect(() => { if (!pronta) return; const m = st.current.m;
    m.setFilter("linee", ["in", ["get", "c"], ["literal", visibili]]);
    m.setPaintProperty("linee", "line-color", scelta || spenta ? "#c3c7c8" : colori); m.setPaintProperty("linee", "line-opacity", scelta || spenta ? 0.7 : 0.9);
    m.setFilter("sel", ["==", ["get", "l"], scelta || ""]); m.setFilter("sel-b", ["==", ["get", "l"], scelta || ""]);
    if (!scelta) { m.getSource("ferm").setData(vuota); return; }
    const g = st.current.fs.filter((f) => f.properties.l === scelta).map((f) => f.geometry.coordinates), mg = st.current.margini || {};
    if (g.length) m.fitBounds(bordi(g), { padding: { top: 70, bottom: 40, left: 40, right: 40, ...mg }, duration: 600, maxZoom: 14.5 });
    json("rif/percorsi.json").then((p) => { const ids = [...new Set(Object.values(p[scelta] || {}).flat())]; if (st.current.m.getSource("ferm")) m.getSource("ferm").setData({ type: "FeatureCollection", features: ids.filter((i) => rif.fermate[i]).map((i) => ({ type: "Feature", properties: { n: rif.fermate[i][0] }, geometry: { type: "Point", coordinates: [rif.fermate[i][1], rif.fermate[i][2]] } })) }); });
  }, [pronta, scelta, spenta, visibili.join()]);
  // quando si chiude il popup iniziale o cambia la forma dello schermo, la mappa si rimette su Roma
  useEffect(() => { if (!pronta || scelta) return; const m = st.current.m, mg = st.current.margini || {}; m.resize();
    // inquadratura: i tratti indicati, altrimenti il municipio, altrimenti Roma
    const pt = (fuoco || []).flatMap((x) => x.f).map((i) => rif.fermate[i]).filter(Boolean).map((f) => [f[1], f[2]]), geo = contorno && rif.munGeo.features.find((f) => f.properties.id === contorno);
    const b = pt.length ? bordi([pt]) : geo ? bordi(geo.geometry.type === "Polygon" ? geo.geometry.coordinates : geo.geometry.coordinates.flat()) : CENTRO;
    m.fitBounds(b, { padding: { top: 30, bottom: 30, left: 20, right: 20, ...mg }, duration: pt.length || geo ? 500 : 0, maxZoom: 15 }); }, [pronta, vista, !scelta, contorno, JSON.stringify(fuoco)]);
  useEffect(() => { if (!pronta) return; const m = st.current.m, f = punto && rif.fermate[punto];
    if (!m.getLayer("punto")) m.addLayer({ id: "punto", type: "circle", source: "punto", paint: { "circle-radius": 9, "circle-color": "#ffd500", "circle-stroke-color": "#111111", "circle-stroke-width": 3 } });
    m.getSource("punto").setData(f ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [f[1], f[2]] }, properties: {} }] } : vuota); }, [pronta, punto]);
  useEffect(() => { if (!pronta) return; const geo = contorno && rif.munGeo.features.find((f) => f.properties.id === contorno); st.current.m.getSource("mun").setData(geo ? { type: "FeatureCollection", features: [geo] } : vuota); }, [pronta, contorno]);
  useEffect(() => { if (!pronta) return;
    // ogni tratto lento si disegna lungo il tracciato della linea, dalla prima all'ultima fermata
    const tutte = st.current.fs, q2 = (p, c) => { const dx = (p[0] - c[0]) * 0.745, dy = p[1] - c[1]; return dx * dx + dy * dy; };
    const lungo = (x) => { const ids = Array.isArray(x) ? x : x.f, lin = Array.isArray(x) ? scelta : x.l, fs = tutte.filter((f) => f.properties.l === lin); const pt = ids.map((i) => rif.fermate[i]).filter(Boolean).map((f) => [f[1], f[2]]); if (pt.length < 2) return null; const A = pt[0], B = pt[pt.length - 1]; let meglio = null;
      for (const f of fs) for (const c of (f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates])) {
        let ia = 0; c.forEach((p, i) => { if (q2(p, A) < q2(c[ia], A)) ia = i; }); if (ia >= c.length - 1) continue;
        let ib = -1; for (let j = ia + 1; j < c.length; j++) { if (ib < 0 || q2(c[j], B) < q2(c[ib], B)) ib = j; if (q2(c[ib], B) < 2e-7 && j > ib + 3) break; }   // primo passaggio vicino alla fermata di arrivo
        const costo = q2(c[ia], A) + q2(c[ib], B); if (!meglio || costo < meglio.costo) meglio = { costo, linea: [A, ...c.slice(ia, ib + 1), B] };
      }
      return meglio && meglio.costo < 4e-6 ? meglio.linea : pt; };
    st.current.m.getSource("lenti").setData({ type: "FeatureCollection", features: lenti.map(lungo).filter(Boolean).map((c) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c } })) }); }, [pronta, scelta, JSON.stringify(lenti)]);
  return html`<div class="mappa" ref=${div}>${err && html`<p class="avviso">${err}</p>`}</div>`;
}
