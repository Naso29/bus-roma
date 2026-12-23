import { build } from "esbuild"; import { cpSync, mkdirSync } from "node:fs";
const out = process.argv[2] || "../dist"; mkdirSync(out, { recursive: true });
await build({ entryPoints: ["src/app.js"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/app.js", logLevel: "warning" });
await build({ entryPoints: ["node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"], bundle: true, format: "esm", target: "es2022", minify: true, outfile: out + "/maplibre-worker.js", logLevel: "warning" });
const c = (a, b) => cpSync(a, out + "/" + b, { recursive: true });
c("index.html", "index.html"); c("src/stile.css", "stile.css"); c("node_modules/maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"); c("node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2", "archivo.woff2"); c("public/base.pmtiles", "base.pmtiles.bin");
