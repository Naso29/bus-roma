// node build.mjs [cartella] [pages]
// Senza "pages": pagina con percorsi relativi, per l'anteprima. Con "pages": sito vero su dominio proprio,
// con indirizzi diretti (/301, /municipio/15, /preferenziali) e, se esiste accesso.json, schermata con password.
import { build } from "esbuild"; import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const out = process.argv[2] || "../dist", pages = process.argv[3] === "pages"; mkdirSync(out, { recursive: true });
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/app.js", logLevel: "warning" });
await build({ entryPoints: ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/maplibre-worker.js", logLevel: "warning" });
const c = (a, b) => cpSync(a, out + "/" + b, { recursive: true });
c("index.html", "index.html"); c("src/stile.css", "stile.css"); c("node_modules/maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"); c("node_modules/@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2", "sofia-sans.woff2"); c("node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2", "sofia-extra.woff2"); c("public/base.pmtiles", "base.pmtiles.bin");

if (pages) {
  const accesso = existsSync("accesso.json") ? JSON.parse(readFileSync("accesso.json", "utf8")) : null;
  const sito = { base: "/", ...(accesso ? { sale: accesso.sale, impronta: accesso.impronta } : {}) };
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const base = readFileSync("index.html", "utf8"), NOME = "Roma con i mezzi";
  // finché c'è la password il sito è un'anteprima: i motori di ricerca non devono mostrarlo
  const testa = `<base href="/">${accesso ? '<meta name="robots" content="noindex,nofollow">' : ""}<script>window.SITO=${JSON.stringify(sito)}</script>`;
  const pagina = (titolo) => base.replace(/<title>[^<]*<\/title>/, `<title>${esc(titolo)}</title><meta property="og:title" content="${esc(titolo)}">${testa}`);
  const scrivi = (percorso, titolo) => { mkdirSync(`${out}/${percorso}`, { recursive: true }); writeFileSync(`${out}/${percorso}/index.html`, pagina(titolo)); };
  const generale = base.match(/<title>([^<]*)<\/title>/)[1];
  writeFileSync(out + "/index.html", pagina(generale)); writeFileSync(out + "/404.html", pagina(generale));
  // una pagina per linea, così romaconimezzi.it/301 risponde davvero (anche in minuscolo: /c3)
  const linee = JSON.parse(readFileSync("../public/dati/rif/linee.json", "utf8")), fatti = new Set(["dati", "municipio", "preferenziali"]);
  for (const [l, o] of Object.entries(linee)) for (const p of new Set([l, l.toLowerCase()])) {
    if (fatti.has(p)) continue; fatti.add(p);
    scrivi(p, `Linea ${l}: ${[...new Set(Object.values(o.capolinea || {}))].join(" – ")} | ${NOME}`);
  }
  const ROM = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
  scrivi("preferenziali", `Dove serve una preferenziale | ${NOME}`);
  ROM.forEach((r, i) => { scrivi(`municipio/${i + 1}`, `Municipio ${r}: come vanno i bus | ${NOME}`); scrivi(`preferenziali/${i + 1}`, `Dove serve una preferenziale nel Municipio ${r} | ${NOME}`); });
  writeFileSync(out + "/.nojekyll", "");
}
