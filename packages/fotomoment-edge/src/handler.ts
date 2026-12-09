/**
 * Het publieke script van het fotomoment, los van de Bunny-runtime zodat het
 * te testen is. `main.ts` koppelt het aan Bunny.
 *
 * Routes (alles onder `/fotomoment/<event>/`):
 *
 * - `POST open`                 `{ code, akkoord: true }` → `{ sessie, code, fotos, promotie }`
 * - `GET  foto/<sessie>/<id>`   de foto zelf; ophalen met `fetch()`
 * - `POST promotie`             `{ sessie, aan, bevestig }` → `{ promotie }`
 * - `POST verwijder`            `{ sessie, bevestig: true }` → `{ verwijderd: true }`
 *
 * Elke stap met toestemming komt met tijdstempel en tekstversie in het
 * logboek van de code (`toestemming/<sleutel>.json`), vóórdat de fan iets
 * ziet. Lukt dat schrijven niet, dan ziet de fan ook niets.
 */

import {
  bunnyPaden,
  codeSleutel,
  isFotoId,
  normaliseerCode,
  promotieAan,
  toonCode,
  type CodeBestand,
  type EventConfig,
  type Gebeurtenis,
  type GebeurtenisSoort,
  type Logboek,
} from "../../../lib/fotomoment/code.ts";
import { leesTicket, maakTicket } from "../../groepsfoto-edge/src/ticket.ts";
import type { Opslag } from "./opslag.ts";

export interface Omgeving {
  opslag: Opslag;
  /** AES-GCM-sleutel voor de sessie na het openen van een code. */
  sessieSleutel: CryptoKey;
  /** Uit welke header het IP-adres van de bezoeker komt. */
  ipHeader: string;
  nu: () => number;
  log?: (...args: unknown[]) => void;
  /** Mislukte pogingen per IP; standaard in het geheugen van deze instantie. */
  pogingen?: Pogingen;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const MAX_BODY_BYTES = 4_000;
/** Zo lang blijven config en codelijst in het geheugen; uitzetten werkt dus binnen een halve minuut. */
const CONFIG_CACHE_MS = 30_000;
/** Zo lang kun je na het invullen van de code je foto's bekijken zonder de code opnieuw in te vullen. */
export const SESSIE_GELDIG_MS = 2 * 60 * 60 * 1000;
/** Zoveel foute codes per IP-adres per kwartier; daarna even niet. */
export const MAX_FOUT = 10;
export const FOUT_VENSTER_MS = 15 * 60 * 1000;
/** Het logboek groeit niet eindeloos als iemand de pagina vaak opent. */
const MAX_GEBEURTENISSEN = 200;

/* ------------------------------------------------------------------ */
/* Antwoorden                                                          */
/* ------------------------------------------------------------------ */

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(origin),
    },
  });
}

function fout(code: keyof typeof MELDING, status: number, origin: string | null): Response {
  return json({ code, melding: MELDING[code] }, status, origin);
}

export const MELDING = {
  onbekend: "Deze pagina bestaat niet.",
  gesloten: "Het bekijken van de foto's is gesloten.",
  akkoord: "Vink eerst aan dat je 16 jaar of ouder bent en de foto mag bekijken.",
  code: "Deze code kennen we niet. Controleer de code op je kaartje: 8 tekens, letters en cijfers.",
  teVaak: "Je hebt te vaak een verkeerde code ingevuld. Probeer het over een kwartier opnieuw.",
  nogNiet: "Je foto staat er nog niet. We zetten de foto's zo snel mogelijk online. Probeer het later nog eens.",
  verwijderd: "De foto bij deze code is op verzoek verwijderd.",
  verlopen: "Deze code is verlopen. De foto's zijn niet meer beschikbaar.",
  sessie: "Je sessie is verlopen. Vul je code opnieuw in.",
  foto: "Deze foto bestaat niet (meer).",
  bevestig: "Vink eerst aan dat iedereen op de foto hiermee instemt.",
  ongeldig: "Er ging iets mis. Ververs de pagina en probeer het opnieuw.",
  storing: "Er ging iets mis. Probeer het over een paar minuten opnieuw.",
} as const;

/* ------------------------------------------------------------------ */
/* Pogingen per IP                                                     */
/* ------------------------------------------------------------------ */

export interface Pogingen {
  geblokkeerd(ip: string, nu: number): boolean;
  fout(ip: string, nu: number): void;
}

/**
 * In het geheugen, per instantie van het script. Dat is geen harde grens over
 * alle servers van Bunny heen; zet er een rate limit in Bunny Shield naast.
 * De echte bescherming is de code zelf: 31^8 mogelijkheden.
 */
export function geheugenPogingen(): Pogingen {
  const perIp = new Map<string, { aantal: number; sinds: number }>();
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
      if (perIp.size > 50_000) perIp.clear();
      const p = perIp.get(ip);
      if (!p || nu - p.sinds > FOUT_VENSTER_MS) perIp.set(ip, { aantal: 1, sinds: nu });
      else p.aantal++;
    },
  };
}

const standaardPogingen = geheugenPogingen();

/* ------------------------------------------------------------------ */
/* Config, codes en logboek                                            */
/* ------------------------------------------------------------------ */

interface Gecacht {
  config: EventConfig | null;
  geldig: Set<string>;
  op: number;
}

const cache = new Map<string, Gecacht>();

/** Alleen voor tests. */
export function leegCache(): void {
  cache.clear();
}

async function laadConfig(slug: string, omg: Omgeving): Promise<Gecacht> {
  const nu = omg.nu();
  const gecacht = cache.get(slug);
  if (gecacht && nu - gecacht.op < CONFIG_CACHE_MS) return gecacht;

  const [ruwConfig, ruwGeldig] = await Promise.all([
    omg.opslag.leesTekst(bunnyPaden.config(slug)),
    omg.opslag.leesTekst(bunnyPaden.geldig(slug)),
  ]);
  let config: EventConfig | null = null;
  if (ruwConfig) {
    const gelezen = JSON.parse(ruwConfig) as EventConfig;
    if (gelezen?.schema === 1 && gelezen.event === slug && Array.isArray(gelezen.origins)) config = gelezen;
  }
  const geldig = new Set<string>(ruwGeldig ? (JSON.parse(ruwGeldig) as string[]) : []);
  const nieuw = { config, geldig, op: nu };
  cache.set(slug, nieuw);
  return nieuw;
}

async function leesJsonBestand<T>(omg: Omgeving, pad: string): Promise<T | null> {
  const ruw = await omg.opslag.leesTekst(pad);
  if (!ruw) return null;
  return JSON.parse(ruw) as T;
}

async function leesLogboek(omg: Omgeving, event: string, sleutel: string): Promise<Logboek> {
  const logboek = await leesJsonBestand<Logboek>(omg, bunnyPaden.toestemming(event, sleutel));
  return { gebeurtenissen: Array.isArray(logboek?.gebeurtenissen) ? logboek.gebeurtenissen : [] };
}

async function schrijfInLogboek(
  omg: Omgeving,
  config: EventConfig,
  sleutel: string,
  logboek: Logboek,
  soort: GebeurtenisSoort
): Promise<Logboek> {
  const gebeurtenis: Gebeurtenis = { soort, tijd: new Date(omg.nu()).toISOString(), tekst: config.tekstversie };
  let gebeurtenissen = [...logboek.gebeurtenissen, gebeurtenis];
  if (gebeurtenissen.length > MAX_GEBEURTENISSEN) {
    // Houd de eerste (het eerste akkoord) en de laatste.
    gebeurtenissen = [gebeurtenissen[0], ...gebeurtenissen.slice(-(MAX_GEBEURTENISSEN - 1))];
  }
  const nieuw = { gebeurtenissen };
  await omg.opslag.schrijf(bunnyPaden.toestemming(config.event, sleutel), JSON.stringify(nieuw), "application/json");
  return nieuw;
}

/** Na de einddatum (Nederlandse tijd)? */
function isVoorbij(einde: string, nu: number): boolean {
  const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(nu));
  return vandaag > einde;
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

function ipVan(req: Request, header: string): string {
  const waarde = req.headers.get(header) ?? req.headers.get("x-forwarded-for") ?? "";
  return waarde.split(",")[0].trim().slice(0, 64);
}

async function leesBody(req: Request): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return null;
  try {
    const tekst = await req.text();
    if (tekst.length > MAX_BODY_BYTES) return null;
    const body = JSON.parse(tekst);
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function open(req: Request, config: EventConfig, geldig: Set<string>, origin: string, omg: Omgeving): Promise<Response> {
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

  const bestand = await leesJsonBestand<CodeBestand>(omg, bunnyPaden.code(config.event, sleutel));
  if (bestand?.verwijderdOp) return fout("verwijderd", 410, origin);
  if (!bestand || !Array.isArray(bestand.fotos) || bestand.fotos.length === 0) return fout("nogNiet", 404, origin);

  let logboek = await leesLogboek(omg, config.event, sleutel);
  const alGeopend = logboek.gebeurtenissen.some((g) => g.soort === "bekijken");
  if (!alGeopend && isVoorbij(config.einde, nu)) return fout("verlopen", 410, origin);

  // Eerst vastleggen, dan pas laten zien.
  logboek = await schrijfInLogboek(omg, config, sleutel, logboek, "bekijken");

  const sessie = await maakTicket(omg.sessieSleutel, { p: sleutel, c: config.event, v: nu + SESSIE_GELDIG_MS });
  return json(
    {
      sessie,
      code: toonCode(code),
      fotos: bestand.fotos.map((f) => ({ id: f.id, breedte: f.breedte, hoogte: f.hoogte })),
      promotie: promotieAan(logboek),
    },
    200,
    origin
  );
}

async function sessieVan(omg: Omgeving, config: EventConfig, sessie: unknown): Promise<string | null> {
  if (typeof sessie !== "string") return null;
  const inhoud = await leesTicket(omg.sessieSleutel, sessie, config.event, omg.nu());
  return inhoud?.p ?? null;
}

async function foto(sessie: string, id: string, config: EventConfig, origin: string, omg: Omgeving): Promise<Response> {
  const sleutel = await sessieVan(omg, config, sessie);
  if (!sleutel) return fout("sessie", 401, origin);
  if (!isFotoId(id)) return fout("foto", 404, origin);

  const bestand = await leesJsonBestand<CodeBestand>(omg, bunnyPaden.code(config.event, sleutel));
  if (!bestand?.fotos?.some((f) => f.id === id)) return fout("foto", 404, origin);
  const bytes = await omg.opslag.leesBytes(bunnyPaden.foto(config.event, sleutel, id));
  if (!bytes) return fout("foto", 404, origin);

  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(origin),
    },
  });
}

async function promotie(req: Request, config: EventConfig, origin: string, omg: Omgeving): Promise<Response> {
  const body = await leesBody(req);
  if (!body || typeof body.aan !== "boolean") return fout("ongeldig", 400, origin);
  const sleutel = await sessieVan(omg, config, body.sessie);
  if (!sleutel) return fout("sessie", 401, origin);
  // Aanzetten alleen met de verklaring dat iedereen op de foto instemt.
  if (body.aan && body.bevestig !== true) return fout("bevestig", 400, origin);

  const bestand = await leesJsonBestand<CodeBestand>(omg, bunnyPaden.code(config.event, sleutel));
  if (!bestand || bestand.verwijderdOp) return fout("verwijderd", 410, origin);

  let logboek = await leesLogboek(omg, config.event, sleutel);
  if (promotieAan(logboek) !== body.aan) {
    logboek = await schrijfInLogboek(omg, config, sleutel, logboek, body.aan ? "promotie-aan" : "promotie-uit");
  }
  return json({ promotie: promotieAan(logboek) }, 200, origin);
}

async function verwijder(req: Request, config: EventConfig, origin: string, omg: Omgeving): Promise<Response> {
  const body = await leesBody(req);
  if (!body || body.bevestig !== true) return fout("ongeldig", 400, origin);
  const sleutel = await sessieVan(omg, config, body.sessie);
  if (!sleutel) return fout("sessie", 401, origin);

  const bestand = await leesJsonBestand<CodeBestand>(omg, bunnyPaden.code(config.event, sleutel));
  const tijd = new Date(omg.nu()).toISOString();
  if (bestand && !bestand.verwijderdOp) {
    // Eerst de code dichtzetten, dan de foto's weg: halverwege mislukken laat nooit iets zichtbaar staan.
    const leeg: CodeBestand = { fotos: [], gekoppeldOp: bestand.gekoppeldOp, verwijderdOp: tijd };
    await omg.opslag.schrijf(bunnyPaden.code(config.event, sleutel), JSON.stringify(leeg), "application/json");
    for (const f of bestand.fotos ?? []) {
      if (isFotoId(f.id)) await omg.opslag.verwijder(bunnyPaden.foto(config.event, sleutel, f.id));
    }
    const logboek = await leesLogboek(omg, config.event, sleutel);
    // Intrekken van promotie hoort erbij: zonder foto ook geen gebruik.
    const naPromotie = promotieAan(logboek)
      ? await schrijfInLogboek(omg, config, sleutel, logboek, "promotie-uit")
      : logboek;
    await schrijfInLogboek(omg, config, sleutel, naPromotie, "verwijderd");
  }
  return json({ verwijderd: true }, 200, origin);
}

export async function verwerk(req: Request, omg: Omgeving): Promise<Response> {
  const url = new URL(req.url);
  const delen = url.pathname.split("/").filter(Boolean);
  // Zonder herkenbare route: een kale 404, zonder te verraden wat hier draait.
  if (delen[0] !== "fotomoment" || !SLUG.test(delen[1] ?? "")) {
    return new Response("Not found", { status: 404 });
  }
  const slug = delen[1];
  const actie = delen[2];

  let gecacht: Gecacht;
  try {
    gecacht = await laadConfig(slug, omg);
  } catch (err) {
    omg.log?.("Config lezen mislukt", slug, err);
    return fout("storing", 503, null);
  }
  const config = gecacht.config;
  if (!config) return fout("onbekend", 404, null);

  // Alleen de pagina's van het event krijgen CORS-headers; de rest weigert de browser.
  const origin = req.headers.get("origin");
  if (!origin || !config.origins.includes(origin)) return fout("onbekend", 403, null);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  try {
    // Uitzetten (de noodknop) stopt bekijken; intrekken en verwijderen blijven werken.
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
