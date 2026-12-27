// Indirizzi, titoli e descrizioni delle pagine. Li usano sia il sito nel browser sia la build (build.mjs e pre.js),
// così il titolo scritto nel file e quello che compare navigando restano uguali.
export const NOME = "Roma con i mezzi", ORIGINE = "https://romaconimezzi.it", FIRMA = "Giovanni Forti - Una città delle persone";
export const ROMANI = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];

/** Percorso di una vista, con la barra finale: GitHub Pages reindirizza comunque /64 a /64/. */
export const percorso = (r) => !r ? "" : r.t === "linea" ? encodeURIComponent(r.id) + "/" : r.t === "fermata" ? "fermata/" + r.id + "/" : r.t === "mun" ? "municipio/" + r.id + "/" : r.t === "pref" ? "preferenziali/" + (r.id ? r.id + "/" : "") : r.t + "/";
/** Sul sito vero (window.SITO, scritto da build.mjs) gli indirizzi sono percorsi; nell'anteprima restano dopo il cancelletto. */
export const indirizzo = (r) => globalThis.SITO ? "/" + percorso(r) : "#/" + (r?.t === "linea" ? "linea/" : "") + percorso(r).replace(/\/$/, "");

const tratta = (o) => { const c = Object.values(o?.capolinea || {}); return c.length > 1 ? `da ${c[1]} a ${c[0]}` : c.length ? `verso ${c[0]}` : ""; };
/** Titolo e descrizione di una vista. pieni: la linea ha dati di affollamento (lo sa solo la build); nomeFermata: per le fermate. */
export function testata(r, linee = {}, { pieni = true, nomeFermata } = {}) {
  const coda = " | " + NOME;
  if (!r) return { titolo: NOME + ": gli autobus di Roma linea per linea", descr: "Come va la tua linea di autobus a Roma: corse previste e corse con posizione GPS, bus pieni, tratti lenti, residenti serviti. Dai dati aperti di Roma Mobilità." };
  if (r.t === "linea") { const o = linee[r.id], tr = tratta(o), notte = r.id[0] === "n";
    return notte ? { titolo: `Linea ${r.id} Roma, notturna: percorso e residenti serviti` + coda, descr: `Linea notturna ${r.id}${tr ? " " + tr : ""}: percorso, residenti serviti e tratti lenti. Dati aperti di Roma Mobilità.` }
      : { titolo: `Linea ${r.id} Roma: corse${pieni ? ", bus pieni" : ""} e tratti lenti` + coda, descr: `Linea ${r.id}${tr ? " " + tr : ""}: quante corse risultano dal GPS${pieni ? ", dove i bus sono pieni" : ""} e dove rallentano. Dati aperti di Roma Mobilità.` }; }
  if (r.t === "mun") return { titolo: `Municipio ${ROMANI[r.id]} di Roma: come vanno gli autobus` + coda, descr: `Autobus nel Municipio ${ROMANI[r.id]} di Roma: quanti residenti hanno una fermata vicina, quali linee passano e dove i bus perdono tempo nel traffico. Dati aperti di Roma Mobilità.` };
  if (r.t === "pref") return r.id ? { titolo: `Dove serve una corsia preferenziale nel Municipio ${ROMANI[r.id]} di Roma` + coda, descr: `Le strade del Municipio ${ROMANI[r.id]} di Roma dove i bus perdono più tempo nel traffico e non c'è una corsia preferenziale. Classifica dai dati GPS dei bus.` }
    : { titolo: "Dove serve una corsia preferenziale a Roma" + coda, descr: "Le strade di Roma dove i bus perdono più tempo nel traffico e la carreggiata ha più di una corsia senza preferenziale. Classifica dai dati GPS dei bus." };
  if (r.t === "fermata") return { titolo: `Fermata ${nomeFermata || r.id}: le linee che passano` + coda, descr: `Le linee di autobus che passano alla fermata ${nomeFermata || r.id} di Roma, con i passaggi previsti e quelli con posizione GPS.` };
  if (r.t === "linee") return { titolo: "Tutte le linee di autobus di Roma: frequenza, corse con GPS e bus pieni" + coda, descr: "Tabella di tutte le linee di autobus di Roma: capolinea, corse all'ora di punta, quota di corse con posizione GPS trasmessa e passaggi con bus pieno. Dati aperti di Roma Mobilità." };
  if (r.t === "metodo") return { titolo: "Dati e metodo: da dove vengono i numeri sugli autobus di Roma" + coda, descr: "Come sono calcolati i dati di Roma con i mezzi: posizioni GPS dei bus, orario ufficiale, residenti ISTAT, corsie da OpenStreetMap. Con i dati per linea da scaricare." };
  return testata(null);
}
