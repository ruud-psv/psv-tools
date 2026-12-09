// packages/fotomoment-edge/src/main.ts
import * as BunnySDK from "https://esm.sh/@bunny.net/edgescript-sdk@0.13.0";

// lib/fotomoment/code.ts
var CODE_ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
var CODE_LENGTE = 8;
var CODE_PATROON = new RegExp(`^[${CODE_ALFABET}]{${CODE_LENGTE}}$`);
var MIN_LENGTE = 6;
var MAX_LENGTE = 24;
var VRIJ_PATROON = new RegExp(`^[A-Z0-9]{${MIN_LENGTE},${MAX_LENGTE}}$`);
function normaliseerCode(invoer) {
  if (typeof invoer !== "string") return null;
  let tekst = invoer.trim();
  const uitLink = /[#?&]code=([A-Za-z0-9.\s-]+)/.exec(tekst);
  if (uitLink) tekst = uitLink[1];
  const kaal = tekst.toUpperCase().replace(/[\s.-]+/g, "");
  return VRIJ_PATROON.test(kaal) ? kaal : null;
}
function toonCode(code) {
  return CODE_PATROON.test(code) ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}
async function codeSleutel(event, code) {
  const data = new TextEncoder().encode(`fotomoment:${event}:${code}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  let hex = "";
  for (const b of hash.subarray(0, 16)) hex += b.toString(16).padStart(2, "0");
  return hex;
}
var isFotoId = (s) => typeof s === "string" && /^[a-z0-9]{6,32}$/.test(s);
var bunnyPaden = {
  config: (event) => `fotomoment/${event}/config.json`,
  /** De hashes van alle gedrukte codes, zodat het script "onbekend" en "nog niet klaar" uit elkaar houdt. */
  geldig: (event) => `fotomoment/${event}/geldig.json`,
  code: (event, sleutel) => `fotomoment/${event}/codes/${sleutel}.json`,
  fotoMap: (event, sleutel) => `fotomoment/${event}/fotos/${sleutel}/`,
  foto: (event, sleutel, id) => `fotomoment/${event}/fotos/${sleutel}/${id}.jpg`,
  toestemmingMap: (event) => `fotomoment/${event}/toestemming/`,
  toestemming: (event, sleutel) => `fotomoment/${event}/toestemming/${sleutel}.json`
};
function promotieAan(logboek) {
  const laatste = [...logboek?.gebeurtenissen ?? []].reverse().find((g) => g.soort === "promotie-aan" || g.soort === "promotie-uit");
  return laatste?.soort === "promotie-aan";
}

// packages/groepsfoto-edge/src/ticket.ts
var TICKET_GELDIG_MS = 60 * 60 * 1e3;
function naarBase64Url(bytes) {
  let tekst = "";
  for (const b of bytes) tekst += String.fromCharCode(b);
  return btoa(tekst).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function vanBase64Url(tekst) {
  const b64 = tekst.replace(/-/g, "+").replace(/_/g, "/");
  const ruw = atob(b64 + "=".repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(ruw, (c) => c.charCodeAt(0));
}
async function maakTicketSleutel(base64) {
  const ruw = Uint8Array.from(atob(base64.trim()), (c) => c.charCodeAt(0));
  if (ruw.length !== 32) throw new Error("TICKET_SLEUTEL moet 32 bytes zijn, als base64.");
  return crypto.subtle.importKey("raw", ruw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function maakTicket(sleutel, inhoud) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(inhoud));
  const versleuteld = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, sleutel, data));
  const samen = new Uint8Array(iv.length + versleuteld.length);
  samen.set(iv);
  samen.set(versleuteld, iv.length);
  return naarBase64Url(samen);
}
async function leesTicket(sleutel, ticket, campagne, nu) {
  if (!/^[A-Za-z0-9_-]{30,400}$/.test(ticket)) return null;
  try {
    const bytes = vanBase64Url(ticket);
    const iv = bytes.slice(0, 12);
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, sleutel, bytes.slice(12));
    const inhoud = JSON.parse(new TextDecoder().decode(data));
    if (typeof inhoud.p !== "string" || inhoud.c !== campagne || !(inhoud.v > nu)) return null;
    return inhoud;
  } catch {
    return null;
  }
}

// packages/fotomoment-edge/src/handler.ts
var SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
var MAX_BODY_BYTES = 4e3;
var CONFIG_CACHE_MS = 3e4;
var SESSIE_GELDIG_MS = 2 * 60 * 60 * 1e3;
var MAX_FOUT = 10;
var FOUT_VENSTER_MS = 15 * 60 * 1e3;
var MAX_GEBEURTENISSEN = 200;
function corsHeaders(origin) {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin"
  };
}
function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(origin)
    }
  });
}
function fout(code, status, origin) {
  return json({ code, melding: MELDING[code] }, status, origin);
}
var MELDING = {
  onbekend: "Deze pagina bestaat niet.",
  gesloten: "Het bekijken van de foto's is gesloten.",
  akkoord: "Vink eerst aan dat je 16 jaar of ouder bent en de foto mag bekijken.",
  code: "Deze code kennen we niet. Controleer de code op je kaartje en vul hem precies zo in.",
  teVaak: "Je hebt te vaak een verkeerde code ingevuld. Probeer het over een kwartier opnieuw.",
  nogNiet: "Je foto staat er nog niet. We zetten de foto's zo snel mogelijk online. Probeer het later nog eens.",
  verwijderd: "De foto bij deze code is op verzoek verwijderd.",
  verlopen: "Deze code is verlopen. De foto's zijn niet meer beschikbaar.",
  sessie: "Je sessie is verlopen. Vul je code opnieuw in.",
  foto: "Deze foto bestaat niet (meer).",
  bevestig: "Vink eerst aan dat iedereen op de foto hiermee instemt.",
  ongeldig: "Er ging iets mis. Ververs de pagina en probeer het opnieuw.",
  storing: "Er ging iets mis. Probeer het over een paar minuten opnieuw."
};
function geheugenPogingen() {
  const perIp = /* @__PURE__ */ new Map();
  return {
    geblokkeerd(ip, nu) {
      const p = perIp.get(ip);
      if (!p) return false;
      if (nu - p.sinds > FOUT_VENSTER_MS) {
        perIp.delete(ip);
        return false;
      }
      return p.aantal >= MAX_FOUT;
    },
    fout(ip, nu) {
      if (perIp.size > 5e4) perIp.clear();
      const p = perIp.get(ip);
      if (!p || nu - p.sinds > FOUT_VENSTER_MS) perIp.set(ip, { aantal: 1, sinds: nu });
      else p.aantal++;
    }
  };
}
var standaardPogingen = geheugenPogingen();
var cache = /* @__PURE__ */ new Map();
async function laadConfig(slug, omg) {
  const nu = omg.nu();
  const gecacht = cache.get(slug);
  if (gecacht && nu - gecacht.op < CONFIG_CACHE_MS) return gecacht;
  const [ruwConfig, ruwGeldig] = await Promise.all([
    omg.opslag.leesTekst(bunnyPaden.config(slug)),
    omg.opslag.leesTekst(bunnyPaden.geldig(slug))
  ]);
  let config = null;
  if (ruwConfig) {
    const gelezen = JSON.parse(ruwConfig);
    if (gelezen?.schema === 1 && gelezen.event === slug && Array.isArray(gelezen.origins)) config = gelezen;
  }
  const geldig = new Set(ruwGeldig ? JSON.parse(ruwGeldig) : []);
  const nieuw = { config, geldig, op: nu };
  cache.set(slug, nieuw);
  return nieuw;
}
async function leesJsonBestand(omg, pad) {
  const ruw = await omg.opslag.leesTekst(pad);
  if (!ruw) return null;
  return JSON.parse(ruw);
}
async function leesLogboek(omg, event, sleutel) {
  const logboek = await leesJsonBestand(omg, bunnyPaden.toestemming(event, sleutel));
  return { gebeurtenissen: Array.isArray(logboek?.gebeurtenissen) ? logboek.gebeurtenissen : [] };
}
async function schrijfInLogboek(omg, config, sleutel, logboek, soort) {
  const gebeurtenis = { soort, tijd: new Date(omg.nu()).toISOString(), tekst: config.tekstversie };
  let gebeurtenissen = [...logboek.gebeurtenissen, gebeurtenis];
  if (gebeurtenissen.length > MAX_GEBEURTENISSEN) {
    gebeurtenissen = [gebeurtenissen[0], ...gebeurtenissen.slice(-(MAX_GEBEURTENISSEN - 1))];
  }
  const nieuw = { gebeurtenissen };
  await omg.opslag.schrijf(bunnyPaden.toestemming(config.event, sleutel), JSON.stringify(nieuw), "application/json");
  return nieuw;
}
function isVoorbij(einde, nu) {
  const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(nu));
  return vandaag > einde;
}
function ipVan(req, header) {
  const waarde = req.headers.get(header) ?? req.headers.get("x-forwarded-for") ?? "";
  return waarde.split(",")[0].trim().slice(0, 64);
}
async function leesBody(req) {
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return null;
  try {
    const tekst = await req.text();
    if (tekst.length > MAX_BODY_BYTES) return null;
    const body = JSON.parse(tekst);
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}
async function open(req, config, geldig, origin, omg) {
  const nu = omg.nu();
  const ip = ipVan(req, omg.ipHeader);
  const pogingen = omg.pogingen ?? standaardPogingen;
  if (ip && pogingen.geblokkeerd(ip, nu)) return fout("teVaak", 429, origin);
  const body = await leesBody(req);
  if (!body) return fout("ongeldig", 400, origin);
  if (body.akkoord !== true) return fout("akkoord", 400, origin);
  const code = normaliseerCode(body.code);
  const sleutel = code ? await codeSleutel(config.event, code) : null;
  if (!code || !sleutel || !geldig.has(sleutel)) {
    if (ip) pogingen.fout(ip, nu);
    return fout("code", 404, origin);
  }
  const bestand = await leesJsonBestand(omg, bunnyPaden.code(config.event, sleutel));
  if (bestand?.verwijderdOp) return fout("verwijderd", 410, origin);
  if (!bestand || !Array.isArray(bestand.fotos) || bestand.fotos.length === 0) return fout("nogNiet", 404, origin);
  let logboek = await leesLogboek(omg, config.event, sleutel);
  const alGeopend = logboek.gebeurtenissen.some((g) => g.soort === "bekijken");
  if (!alGeopend && isVoorbij(config.einde, nu)) return fout("verlopen", 410, origin);
  logboek = await schrijfInLogboek(omg, config, sleutel, logboek, "bekijken");
  const sessie = await maakTicket(omg.sessieSleutel, { p: sleutel, c: config.event, v: nu + SESSIE_GELDIG_MS });
  return json(
    {
      sessie,
      code: toonCode(code),
      fotos: bestand.fotos.map((f) => ({ id: f.id, breedte: f.breedte, hoogte: f.hoogte })),
      promotie: promotieAan(logboek)
    },
    200,
    origin
  );
}
async function sessieVan(omg, config, sessie) {
  if (typeof sessie !== "string") return null;
  const inhoud = await leesTicket(omg.sessieSleutel, sessie, config.event, omg.nu());
  return inhoud?.p ?? null;
}
async function foto(sessie, id, config, origin, omg) {
  const sleutel = await sessieVan(omg, config, sessie);
  if (!sleutel) return fout("sessie", 401, origin);
  if (!isFotoId(id)) return fout("foto", 404, origin);
  const bestand = await leesJsonBestand(omg, bunnyPaden.code(config.event, sleutel));
  if (!bestand?.fotos?.some((f) => f.id === id)) return fout("foto", 404, origin);
  const bytes = await omg.opslag.leesBytes(bunnyPaden.foto(config.event, sleutel, id));
  if (!bytes) return fout("foto", 404, origin);
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(origin)
    }
  });
}
async function promotie(req, config, origin, omg) {
  const body = await leesBody(req);
  if (!body || typeof body.aan !== "boolean") return fout("ongeldig", 400, origin);
  const sleutel = await sessieVan(omg, config, body.sessie);
  if (!sleutel) return fout("sessie", 401, origin);
  if (body.aan && body.bevestig !== true) return fout("bevestig", 400, origin);
  const bestand = await leesJsonBestand(omg, bunnyPaden.code(config.event, sleutel));
  if (!bestand || bestand.verwijderdOp) return fout("verwijderd", 410, origin);
  let logboek = await leesLogboek(omg, config.event, sleutel);
  if (promotieAan(logboek) !== body.aan) {
    logboek = await schrijfInLogboek(omg, config, sleutel, logboek, body.aan ? "promotie-aan" : "promotie-uit");
  }
  return json({ promotie: promotieAan(logboek) }, 200, origin);
}
async function verwijder(req, config, origin, omg) {
  const body = await leesBody(req);
  if (!body || body.bevestig !== true) return fout("ongeldig", 400, origin);
  const sleutel = await sessieVan(omg, config, body.sessie);
  if (!sleutel) return fout("sessie", 401, origin);
  const bestand = await leesJsonBestand(omg, bunnyPaden.code(config.event, sleutel));
  const tijd = new Date(omg.nu()).toISOString();
  if (bestand && !bestand.verwijderdOp) {
    const leeg = { fotos: [], gekoppeldOp: bestand.gekoppeldOp, verwijderdOp: tijd };
    await omg.opslag.schrijf(bunnyPaden.code(config.event, sleutel), JSON.stringify(leeg), "application/json");
    for (const f of bestand.fotos ?? []) {
      if (isFotoId(f.id)) await omg.opslag.verwijder(bunnyPaden.foto(config.event, sleutel, f.id));
    }
    const logboek = await leesLogboek(omg, config.event, sleutel);
    const naPromotie = promotieAan(logboek) ? await schrijfInLogboek(omg, config, sleutel, logboek, "promotie-uit") : logboek;
    await schrijfInLogboek(omg, config, sleutel, naPromotie, "verwijderd");
  }
  return json({ verwijderd: true }, 200, origin);
}
async function verwerk(req, omg) {
  const url = new URL(req.url);
  const delen = url.pathname.split("/").filter(Boolean);
  if (delen[0] !== "fotomoment" || !SLUG.test(delen[1] ?? "")) {
    return new Response("Not found", { status: 404 });
  }
  const slug = delen[1];
  const actie = delen[2];
  let gecacht;
  try {
    gecacht = await laadConfig(slug, omg);
  } catch (err) {
    omg.log?.("Config lezen mislukt", slug, err);
    return fout("storing", 503, null);
  }
  const config = gecacht.config;
  if (!config) return fout("onbekend", 404, null);
  const origin = req.headers.get("origin");
  if (!origin || !config.origins.includes(origin)) return fout("onbekend", 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  try {
    if ((actie === "open" || actie === "foto") && !config.actief) return fout("gesloten", 503, origin);
    if (actie === "open" && delen.length === 3 && req.method === "POST") {
      return await open(req, config, gecacht.geldig, origin, omg);
    }
    if (actie === "foto" && delen.length === 5 && req.method === "GET") {
      return await foto(delen[3], delen[4], config, origin, omg);
    }
    if (actie === "promotie" && delen.length === 3 && req.method === "POST") {
      return await promotie(req, config, origin, omg);
    }
    if (actie === "verwijder" && delen.length === 3 && req.method === "POST") {
      return await verwijder(req, config, origin, omg);
    }
  } catch (err) {
    omg.log?.("Fout bij", actie, slug, err);
    return fout("storing", 502, origin);
  }
  return fout("onbekend", 404, origin);
}

// packages/fotomoment-edge/src/opslag.ts
function bunnyOpslag(opties) {
  const f = opties.fetch ?? fetch;
  const basis = `https://${opties.host || "storage.bunnycdn.com"}/${opties.zone}/`;
  async function haal(pad) {
    const res = await f(basis + pad, { headers: { AccessKey: opties.sleutel } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Opslag lezen mislukt (HTTP ${res.status}) voor ${pad}`);
    return res;
  }
  return {
    async leesTekst(pad) {
      const res = await haal(pad);
      return res ? res.text() : null;
    },
    async leesBytes(pad) {
      const res = await haal(pad);
      return res ? new Uint8Array(await res.arrayBuffer()) : null;
    },
    async schrijf(pad, inhoud, contentType) {
      const res = await f(basis + pad, {
        method: "PUT",
        headers: { AccessKey: opties.sleutel, "Content-Type": contentType },
        body: inhoud
      });
      if (!res.ok) throw new Error(`Opslag schrijven mislukt (HTTP ${res.status}) voor ${pad}`);
    },
    async verwijder(pad) {
      const res = await f(basis + pad, { method: "DELETE", headers: { AccessKey: opties.sleutel } });
      if (!res.ok && res.status !== 404) throw new Error(`Opslag verwijderen mislukt (HTTP ${res.status}) voor ${pad}`);
    }
  };
}

// packages/fotomoment-edge/src/main.ts
function env(naam) {
  try {
    if (typeof Deno !== "undefined") return Deno.env.get(naam);
  } catch {
  }
  return globalThis.process?.env?.[naam];
}
function verplicht(naam) {
  const waarde = env(naam)?.trim();
  if (!waarde) throw new Error(`${naam} ontbreekt in de omgeving van het script.`);
  return waarde;
}
async function bouwOmgeving() {
  return {
    opslag: bunnyOpslag({
      zone: verplicht("STORAGE_ZONE"),
      sleutel: verplicht("STORAGE_KEY"),
      host: env("STORAGE_HOST")
    }),
    sessieSleutel: await maakTicketSleutel(verplicht("SESSIE_SLEUTEL")),
    ipHeader: env("IP_HEADER")?.trim().toLowerCase() || "x-real-ip",
    nu: () => Date.now(),
    log: (...args) => console.error("[fotomoment]", ...args)
  };
}
var omgeving = null;
BunnySDK.net.http.serve(async (req) => {
  try {
    omgeving ??= bouwOmgeving();
    return await verwerk(req, await omgeving);
  } catch (err) {
    console.error("[fotomoment] Script niet ingesteld:", err);
    omgeving = null;
    return new Response(JSON.stringify({ code: "storing", melding: "Er ging iets mis. Probeer het later opnieuw." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
});
