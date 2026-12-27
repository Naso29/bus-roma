// node build.mjs [cartella] [pages]
// Senza "pages": pagina con percorsi relativi, per l'anteprima. Con "pages": sito vero su dominio proprio,
// con indirizzi diretti (/301, /municipio/15, /preferenziali) e, se esiste accesso.json, schermata con password.
import { build } from "esbuild"; import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url"; import { resolve } from "node:path";
import { NOME, ORIGINE, ROMANI, testata, percorso } from "./src/pagine.js";
const out = process.argv[2] || "../dist", pages = process.argv[3] === "pages"; mkdirSync(out, { recursive: true });
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/app.js", logLevel: "warning" });
await build({ entryPoints: ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/maplibre-worker.js", logLevel: "warning" });
const c = (a, b) => cpSync(a, out + "/" + b, { recursive: true });
c("index.html", "index.html"); c("src/stile.css", "stile.css"); c("node_modules/maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"); c("node_modules/@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2", "sofia-sans.woff2"); c("node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2", "sofia-extra.woff2"); c("public/base.pmtiles", "base.pmtiles.bin");

if (pages) {
  // Interruttore unico: finché esiste accesso.json il sito è un'anteprima (password, noindex su tutto, niente sitemap,
  // niente testo scritto nelle pagine). Tolto quel file il sito è pubblico: pagine scritte per intero, sitemap, robots.
  const accesso = existsSync("accesso.json") ? JSON.parse(readFileSync("accesso.json", "utf8")) : null, aperto = !accesso || process.argv.includes("aperto");
  const sito = { base: "/", ...(aperto ? { pagine: true } : { sale: accesso.sale, impronta: accesso.impronta }) };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  // il tag claude:search serve solo all'anteprima su claude.ai: sul sito vero non è uno standard e si toglie
  const base = readFileSync("index.html", "utf8").replace(/<meta name="claude:search"[^>]*>\n?/, "").replace(/<meta name="description"[^>]*>\n?/, "");
  const AUTORE = "https://giovanniforti.it/chi-sono.html#persona";
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
  /** Una pagina: r è la vista (null = home), canonico il percorso a cui punta, corpo l'HTML scritto dentro #app. */
  function pagina({ r, t, canonico, corpo, noindex, extra = "" }) {
    const url = ORIGINE + "/" + (canonico ?? percorso(r)), tema = t.titolo.replace(" | " + NOME, "");
    const robots = !aperto || noindex ? "noindex,nofollow" : "max-snippet:-1, max-image-preview:large";
    const testa = `<title>${esc(t.titolo)}</title><base href="/">
<meta name="description" content="${esc(t.descr)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${robots}">
<meta property="og:type" content="website"><meta property="og:locale" content="it_IT"><meta property="og:site_name" content="${NOME}">
<meta property="og:title" content="${esc(tema)}"><meta property="og:description" content="${esc(t.descr)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${ORIGINE}/img/anteprima.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>window.SITO=${JSON.stringify(sito)}</script>${extra}`;
    let h = base.replace(/<title>[^<]*<\/title>/, () => testa);
    if (corpo) h = h.replace(/<div id="app">[\s\S]*?<\/div><script/, () => `<div id="app">${corpo}</div><script`);
    return h;
  }
  const scrivi = (dove, o) => { mkdirSync(`${out}/${dove}`, { recursive: true }); writeFileSync(`${out}/${dove}/index.html`, pagina(o)); };
  const linee = JSON.parse(readFileSync("../public/dati/rif/linee.json", "utf8"));

  // Testo delle schede: lo stesso codice del sito, eseguito qui (src/pre.js). Con la password accesa si prova su due linee
  // e si butta, così un guasto si vede nel log della build prima del giorno in cui il sito apre.
  let pre = null, info = null;
  try {
    const tmp = resolve("node_modules/.pre.mjs");
    await build({ entryPoints: ["src/pre.js"], bundle: true, format: "esm", platform: "node", target: "node20", outfile: tmp, logLevel: "warning",
      plugins: [{ name: "senza-mappa", setup(b) { b.onResolve({ filter: /\/mappa\.js$/ }, () => ({ path: resolve("src/mappa-vuota.js") })); } }] });
    pre = await import(pathToFileURL(tmp).href + "?t=" + Date.now()); info = await pre.prepara(resolve("../public/dati"));
    if (!aperto) { for (const l of Object.keys(linee).slice(0, 2)) await pre.linea(l); console.log("prova di scrittura delle pagine: riuscita (sito con password: il testo non viene pubblicato)"); pre = null; }
  } catch (e) { console.log("ATTENZIONE: scrittura delle pagine non riuscita:", e.message); if (aperto) throw e; pre = null; }
  const prova = async (f) => { try { return await f(); } catch (e) { console.log("ATTENZIONE pagina non scritta:", e.message); return null; } };

  const mappa = [], oggi = info ? `${info.ultimo.slice(0, 4)}-${info.ultimo.slice(4, 6)}-${info.ultimo.slice(6)}` : null, inMappa = (p) => mappa.push(p);
  // home, con la firma dell'autore (uguale sui tre siti)
  const firma = ld({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: NOME, url: ORIGINE + "/", inLanguage: "it", author: { "@id": AUTORE } },
    { "@type": "Person", "@id": AUTORE, name: "Giovanni Forti", jobTitle: "Consigliere del Municipio XV di Roma", url: "https://giovanniforti.it/chi-sono.html" }] });
  writeFileSync(out + "/index.html", pagina({ r: null, t: testata(null), corpo: pre && await prova(() => pre.home()), extra: firma })); inMappa("");
  writeFileSync(out + "/404.html", pagina({ r: null, t: testata(null), noindex: true }));
  // una pagina per linea, così romaconimezzi.it/301/ risponde davvero (anche in minuscolo: /c3/, che rimanda a /C3/)
  const fatti = new Set(["dati", "municipio", "preferenziali", "linee", "metodo", "img", "fermata"]), nomi = pre ? pre.ordine() : Object.keys(linee);
  let gruppo = null, n = 0; const t0 = Date.now();
  for (const l of nomi) {
    const r = { t: "linea", id: l }, P = pre && await prova(() => pre.linea(l));
    const o = { r, t: testata(r, linee, { pieni: P ? P.pieni : true }), corpo: P?.html, noindex: P ? !P.corse : false };
    for (const p of new Set([l, l.toLowerCase()])) { if (fatti.has(p)) continue; fatti.add(p); scrivi(p, o); }
    if (P?.corse) inMappa(percorso(r));
    if (pre && ++n % 27 === 0) pre.libera();   // la memoria non cresce con l'archivio
  }
  if (pre) console.log(`pagine delle linee scritte: ${n} in ${Math.round((Date.now() - t0) / 1000)} s, ${mappa.length - 1} con corse nel periodo`);
  for (let m = 0; m <= 15; m++) {
    if (m) { const r = { t: "mun", id: m }; scrivi(`municipio/${m}`, { r, t: testata(r), corpo: pre && await prova(() => pre.municipio(m)) }); inMappa(percorso(r)); }
    const r = { t: "pref", id: m || null }; scrivi(m ? `preferenziali/${m}` : "preferenziali", { r, t: testata(r), corpo: pre && await prova(() => pre.preferenziali(m || null)) }); inMappa(percorso(r));
  }
  if (pre) {   // pagine di solo testo, senza mappa: tabella di tutte le linee e metodo, con i dati da scaricare
    const senzaMappa = (h) => h.replace(/<script type="module" src="app.js"><\/script>/, "").replace(/<link rel="stylesheet" href="maplibre-gl.css">/, "");
    const L = await pre.linee(), rl = { t: "linee" }, rm = { t: "metodo" };
    mkdirSync(out + "/linee", { recursive: true }); writeFileSync(out + "/linee/index.html", senzaMappa(pagina({ r: rl, t: testata(rl), corpo: L.html }))); inMappa(percorso(rl));
    mkdirSync(out + "/dati", { recursive: true }); writeFileSync(out + "/dati/linee.csv", L.csv);
    const insieme = ld({ "@context": "https://schema.org", "@type": "Dataset", name: "Linee di autobus di Roma: frequenza, corse con posizione GPS e affollamento",
      description: "Per ogni linea di autobus di Roma: capolinea, corse all'ora di punta e fuori punta previste dall'orario, residenti entro 300 metri dalle fermate, corse previste, corse con posizione GPS trasmessa e passaggi con bus pieno. Elaborazione di Giovanni Forti sui dati aperti di Roma Servizi per la Mobilità.",
      url: ORIGINE + "/metodo/", inLanguage: "it", spatialCoverage: "Roma, Italia", dateModified: oggi, isBasedOn: "https://romamobilita.it/sistemi-e-tecnologie/open-data/",
      creator: { "@type": "Person", "@id": AUTORE, name: "Giovanni Forti" }, distribution: { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: ORIGINE + "/dati/linee.csv" } });
    mkdirSync(out + "/metodo", { recursive: true }); writeFileSync(out + "/metodo/index.html", senzaMappa(pagina({ r: rm, t: testata(rm), corpo: await pre.metodo(), extra: insieme }))); inMappa(percorso(rm));
  }
  cpSync("statici", out, { recursive: true });   // icona e immagine per i link condivisi
  // robots.txt c'è sempre (serve perché i motori leggano il noindex); la sitemap solo a sito aperto, con le sole pagine indicizzabili
  writeFileSync(out + "/robots.txt", "User-agent: *\nAllow: /\n" + (aperto ? `\nSitemap: ${ORIGINE}/sitemap.xml\n` : ""));
  if (aperto) writeFileSync(out + "/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${mappa.map((p) => `<url><loc>${ORIGINE}/${p}</loc>${oggi ? `<lastmod>${oggi}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`);
  else rmSync(out + "/sitemap.xml", { force: true });
  writeFileSync(out + "/.nojekyll", "");
}
