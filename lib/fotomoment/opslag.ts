/**
 * Opslag van het fotomoment.
 *
 * - Het event zelf (instellingen, codes, koppelingen) staat privé in Vercel
 *   Blob: `fotomoment/events/<slug>.json`. Daar staan de codes als tekst,
 *   want die moeten naar de drukker.
 * - De foto's, per code een klein bestand met de foto's, en de config staan
 *   in een **privé** storage zone op Bunny, waar alleen het script van het
 *   fotomoment ze leest. Daar staan geen codes als tekst, alleen hashes.
 * - Het logboek met toestemmingen schrijft alleen het script; PSV Tools leest het.
 */

import { del, list, put } from "@vercel/blob";

import { leesPriveBlob, meldOpslagfout } from "@/lib/blob/beelden";
import {
  beoordeelCodes,
  bunnyPaden,
  codeSleutel,
  maakCodes,
  normaliseerCode,
  type CodeBestand,
  type CodeFoto,
  type Logboek,
} from "./code";
import { bouwConfig, MAX_CODES, MAX_PER_KEER, type EventInvoer, type FotomomentEvent } from "./event";

const PREFIX = "fotomoment/events/";
const blobPad = (slug: string) => `${PREFIX}${slug}.json`;

/* ------------------------------------------------------------------ */
/* Bunny (privé storage zone)                                          */
/* ------------------------------------------------------------------ */

export class BunnyFotomomentConfigFout extends Error {}

export function bunnyFotomomentConfig() {
  const zone = process.env.FOTOMOMENT_BUNNY_STORAGE_ZONE?.trim();
  const sleutel = process.env.FOTOMOMENT_BUNNY_STORAGE_KEY?.trim();
  const host = process.env.FOTOMOMENT_BUNNY_STORAGE_HOST?.trim() || "storage.bunnycdn.com";
  if (!zone || !sleutel) {
    throw new BunnyFotomomentConfigFout(
      "Foto's opslaan kan nog niet: FOTOMOMENT_BUNNY_STORAGE_ZONE of FOTOMOMENT_BUNNY_STORAGE_KEY ontbreekt in Vercel. " +
        "Gebruik een storage zone op Bunny zonder pull zone."
    );
  }
  // De zone van de Playable loader is openbaar via psveindhoven.b-cdn.net.
  if (zone === process.env.BUNNY_STORAGE_ZONE?.trim()) {
    throw new BunnyFotomomentConfigFout(
      "FOTOMOMENT_BUNNY_STORAGE_ZONE is dezelfde zone als die van de Playable loader, en die is openbaar. " +
        "Gebruik een storage zone zonder pull zone."
    );
  }
  return { zone, sleutel, host };
}

export function bunnyMelding(): string | null {
  try {
    bunnyFotomomentConfig();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Bunny is niet ingesteld.";
  }
}

async function bunny(pad: string, init: RequestInit = {}): Promise<Response> {
  const { zone, sleutel, host } = bunnyFotomomentConfig();
  return fetch(`https://${host}/${zone}/${pad}`, {
    ...init,
    headers: { AccessKey: sleutel, ...(init.headers ?? {}) },
    cache: "no-store",
  });
}

async function bunnyFout(res: Response, wat: string): Promise<Error> {
  const tekst = await res.text().catch(() => "");
  return new Error(`${wat} op Bunny mislukt (HTTP ${res.status})${tekst ? `: ${tekst.slice(0, 200)}` : ""}`);
}

async function zet(pad: string, inhoud: BodyInit, contentType: string): Promise<void> {
  const res = await bunny(pad, { method: "PUT", body: inhoud, headers: { "Content-Type": contentType } });
  if (!res.ok) throw await bunnyFout(res, "Opslaan");
}

async function leesBunny(pad: string): Promise<Response | null> {
  const res = await bunny(pad);
  if (res.status === 404) return null;
  if (!res.ok) throw await bunnyFout(res, "Lezen");
  return res;
}

/** Een bestand of map die er al niet meer is, telt als verwijderd. Een map (eindigt op `/`) gaat met inhoud weg. */
async function haalWeg(pad: string): Promise<void> {
  const res = await bunny(pad, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw await bunnyFout(res, "Verwijderen");
}

/** De bestandsnamen in een map op Bunny. */
async function lijstMap(map: string): Promise<string[]> {
  const res = await leesBunny(map);
  if (!res) return [];
  const items = (await res.json()) as { ObjectName?: string; IsDirectory?: boolean }[];
  return items.filter((i) => !i.IsDirectory && typeof i.ObjectName === "string").map((i) => i.ObjectName as string);
}

/* ------------------------------------------------------------------ */
/* Events in Blob                                                      */
/* ------------------------------------------------------------------ */

export async function leesEvent(slug: string): Promise<FotomomentEvent | null> {
  const inhoud = await leesPriveBlob(blobPad(slug));
  if (!inhoud) return null;
  try {
    const event = JSON.parse(inhoud.toString("utf8")) as FotomomentEvent;
    return event?.slug === slug ? { ...event, opgeruimd: event.opgeruimd ?? {} } : null;
  } catch {
    return null;
  }
}

async function schrijfEvent(event: FotomomentEvent): Promise<void> {
  try {
    await put(blobPad(event.slug), JSON.stringify(event), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
  } catch (err) {
    meldOpslagfout(err);
  }
}

export async function lijstEvents(): Promise<FotomomentEvent[]> {
  const { blobs } = await list({ prefix: PREFIX });
  const events = await Promise.all(
    blobs.map((b) => b.pathname.slice(PREFIX.length).replace(/\.json$/, "")).map((slug) => leesEvent(slug))
  );
  return events
    .filter((e): e is FotomomentEvent => e !== null)
    .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
}

/** De hashes van alle codes op Bunny: geen codes als tekst. */
async function publiceerGeldig(event: FotomomentEvent): Promise<void> {
  const sleutels = await Promise.all(event.codes.map((c) => codeSleutel(event.slug, c.code)));
  await zet(bunnyPaden.geldig(event.slug), JSON.stringify(sleutels), "application/json");
}

/** De config en de lijst met codes op Bunny bijwerken, zodat het script de laatste stand kent. */
async function publiceerConfig(event: FotomomentEvent): Promise<string> {
  await publiceerGeldig(event);
  const config = bouwConfig(event, new Date());
  await zet(bunnyPaden.config(event.slug), JSON.stringify(config), "application/json");
  return config.gepubliceerdOp;
}

/**
 * Aanmaken of bijwerken, en meteen de config op Bunny zetten (daar staat
 * niets geheims in). Lukt Bunny niet, dan is het event wel bewaard en
 * zegt de melding waarom het nog niet live staat.
 */
export async function bewaarEvent(
  invoer: EventInvoer,
  email: string,
  nieuw: boolean
): Promise<{ event: FotomomentEvent; bunnyFout?: string }> {
  const bestaand = await leesEvent(invoer.slug);
  if (nieuw && bestaand) throw new Error("Er is al een event met deze sleutel.");
  if (!nieuw && !bestaand) throw new Error("Dit event bestaat niet (meer).");

  const nu = new Date().toISOString();
  const event: FotomomentEvent = bestaand
    ? { ...bestaand, ...invoer, bijgewerktOp: nu }
    : {
        ...invoer,
        codes: [],
        koppelingen: {},
        opgeruimd: {},
        aangemaaktOp: nu,
        aangemaaktDoor: email,
        bijgewerktOp: nu,
      };

  let bunnyFoutTekst: string | undefined;
  try {
    event.gepubliceerdOp = await publiceerConfig(event);
  } catch (err) {
    bunnyFoutTekst = err instanceof Error ? err.message : "Bunny bijwerken mislukt.";
  }
  await schrijfEvent(event);
  return { event, bunnyFout: bunnyFoutTekst };
}

export async function maakNieuweCodes(slug: string, aantal: number): Promise<FotomomentEvent> {
  const event = await leesEvent(slug);
  if (!event) throw new Error("Dit event bestaat niet (meer).");
  if (!Number.isInteger(aantal) || aantal < 1 || aantal > MAX_PER_KEER) {
    throw new Error(`Maak tussen 1 en ${MAX_PER_KEER} codes per keer.`);
  }
  if (event.codes.length + aantal > MAX_CODES) throw new Error(`Een event heeft maximaal ${MAX_CODES} codes.`);

  const start = event.codes.reduce((max, c) => Math.max(max, c.nummer), 0);
  const nieuw = maakCodes(aantal, event.codes.map((c) => c.code));
  event.codes.push(...nieuw.map((code, i) => ({ code, nummer: start + i + 1 })));
  event.bijgewerktOp = new Date().toISOString();
  // Eerst Bunny: lukt dat niet, dan zijn er ook geen codes bijgekomen die het script niet kent.
  await publiceerGeldig(event);
  await schrijfEvent(event);
  return event;
}

/**
 * Codes van buiten toevoegen, bijvoorbeeld de lijst die al naar de drukker
 * ging. Codes die er al zijn, slaan we over. Opvolgende codes weigeren we,
 * tenzij `ondanks` (de collega zag de waarschuwing en koos er bewust voor).
 */
export async function importeerCodes(
  slug: string,
  ruw: { code: string; nummer: number | null }[],
  ondanks: boolean
): Promise<{ event: FotomomentEvent; toegevoegd: number; alBekend: number }> {
  const event = await leesEvent(slug);
  if (!event) throw new Error("Dit event bestaat niet (meer).");
  if (ruw.length > MAX_CODES) throw new Error(`Maximaal ${MAX_CODES} codes per keer.`);

  const codes: { code: string; nummer: number | null }[] = [];
  for (const r of ruw) {
    const code = normaliseerCode(r.code);
    if (!code) throw new Error(`"${String(r.code).slice(0, 30)}" is geen geldige code.`);
    codes.push({ code, nummer: Number.isInteger(r.nummer) ? r.nummer : null });
  }
  const oordeel = beoordeelCodes(codes.map((c) => c.code));
  if (oordeel.fout && !ondanks) throw new Error(oordeel.fout);

  const bestaand = new Set(event.codes.map((c) => c.code));
  const nieuw = codes.filter((c) => !bestaand.has(c.code) && (bestaand.add(c.code), true));
  if (event.codes.length + nieuw.length > MAX_CODES) throw new Error(`Een event heeft maximaal ${MAX_CODES} codes.`);

  let volgend = event.codes.reduce((max, c) => Math.max(max, c.nummer), 0);
  event.codes.push(...nieuw.map((c) => ({ code: c.code, nummer: c.nummer ?? ++volgend })));
  event.bijgewerktOp = new Date().toISOString();
  await publiceerGeldig(event);
  await schrijfEvent(event);
  return { event, toegevoegd: nieuw.length, alBekend: codes.length - nieuw.length };
}

/* ------------------------------------------------------------------ */
/* Foto's                                                              */
/* ------------------------------------------------------------------ */

export const MAX_FOTO_BYTES = 4_000_000;

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function nieuwFotoId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);
}

function codeVanEvent(event: FotomomentEvent, code: string): void {
  if (!event.codes.some((c) => c.code === code)) throw new Error("Deze code hoort niet bij dit event.");
}

/** Zet één foto op Bunny, onder de hash van de code. De koppeling volgt pas met `koppel()`. */
export async function uploadFoto(slug: string, code: string, bytes: Uint8Array): Promise<string> {
  const event = await leesEvent(slug);
  if (!event) throw new Error("Dit event bestaat niet (meer).");
  codeVanEvent(event, code);
  if (!isJpeg(bytes)) throw new Error("Alleen JPEG-foto's.");
  if (bytes.length > MAX_FOTO_BYTES) throw new Error("Deze foto is te groot.");

  const id = nieuwFotoId();
  const sleutel = await codeSleutel(slug, code);
  await zet(bunnyPaden.foto(slug, sleutel, id), bytes as unknown as BodyInit, "image/jpeg");
  return id;
}

/**
 * Legt vast welke foto's bij een code horen: eerst het bestand op Bunny (vanaf
 * dan ziet de fan de foto's), dan in Blob. Foto's die er eerder bij hoorden
 * en nu niet meer, gaan weg. Een lege lijst ontkoppelt de code.
 */
export async function koppel(slug: string, code: string, fotos: CodeFoto[], email: string): Promise<FotomomentEvent> {
  const event = await leesEvent(slug);
  if (!event) throw new Error("Dit event bestaat niet (meer).");
  codeVanEvent(event, code);
  const sleutel = await codeSleutel(slug, code);
  const nu = new Date().toISOString();

  const oud = event.koppelingen[code]?.fotos ?? [];
  if (fotos.length > 0) {
    const bestand: CodeBestand = { fotos, gekoppeldOp: nu };
    await zet(bunnyPaden.code(slug, sleutel), JSON.stringify(bestand), "application/json");
    event.koppelingen[code] = { fotos, op: nu, door: email };
    delete event.opgeruimd[code];
  } else {
    await haalWeg(bunnyPaden.code(slug, sleutel));
    delete event.koppelingen[code];
  }
  const nieuweIds = new Set(fotos.map((f) => f.id));
  for (const f of oud) {
    if (!nieuweIds.has(f.id)) await haalWeg(bunnyPaden.foto(slug, sleutel, f.id));
  }

  event.bijgewerktOp = nu;
  await schrijfEvent(event);
  return event;
}

/** Eén foto van Bunny, voor het overzicht in PSV Tools. */
export async function leesFoto(slug: string, code: string, id: string): Promise<ArrayBuffer | null> {
  const sleutel = await codeSleutel(slug, code);
  const res = await leesBunny(bunnyPaden.foto(slug, sleutel, id));
  return res ? res.arrayBuffer() : null;
}

/* ------------------------------------------------------------------ */
/* Logboek en opruimen                                                 */
/* ------------------------------------------------------------------ */

/** Per code (kaal) het logboek, voor alle codes die ooit zijn geopend. */
export async function leesLogboeken(event: FotomomentEvent): Promise<Map<string, Logboek>> {
  const namen = new Set(await lijstMap(bunnyPaden.toestemmingMap(event.slug)));
  const perSleutel = new Map<string, string>();
  await Promise.all(
    event.codes.map(async (c) => {
      const sleutel = await codeSleutel(event.slug, c.code);
      if (namen.has(`${sleutel}.json`)) perSleutel.set(sleutel, c.code);
    })
  );

  const uit = new Map<string, Logboek>();
  const taken = [...perSleutel.entries()];
  // Tien tegelijk: snel genoeg voor een paar honderd, zonder Bunny te bestoken.
  for (let i = 0; i < taken.length; i += 10) {
    await Promise.all(
      taken.slice(i, i + 10).map(async ([sleutel, code]) => {
        const res = await leesBunny(bunnyPaden.toestemming(event.slug, sleutel));
        if (!res) return;
        try {
          const logboek = (await res.json()) as Logboek;
          if (Array.isArray(logboek?.gebeurtenissen)) uit.set(code, logboek);
        } catch {
          // kapot bestand: telt als niet geopend
        }
      })
    );
  }
  return uit;
}

/**
 * Na de einddatum: foto's van codes die nooit zijn geopend, gaan weg. Het
 * logboek blijft staan als bewijs; daar staan geen foto's in.
 */
export async function ruimOngebruiktOp(event: FotomomentEvent): Promise<{ event: FotomomentEvent; aantal: number }> {
  const logboeken = await leesLogboeken(event);
  const nu = new Date().toISOString();
  let aantal = 0;
  for (const code of Object.keys(event.koppelingen)) {
    if (logboeken.has(code)) continue;
    const sleutel = await codeSleutel(event.slug, code);
    await haalWeg(bunnyPaden.code(event.slug, sleutel));
    await haalWeg(bunnyPaden.fotoMap(event.slug, sleutel));
    delete event.koppelingen[code];
    event.opgeruimd[code] = nu;
    aantal++;
  }
  event.bijgewerktOp = nu;
  await schrijfEvent(event);
  return { event, aantal };
}

/** Alles weg: eerst de config (het script stopt dan), dan de foto's en codes, dan het event. Het logboek blijft. */
export async function verwijderEvent(slug: string, ookLogboek: boolean): Promise<void> {
  const event = await leesEvent(slug);
  if (!event) return;
  await haalWeg(bunnyPaden.config(slug));
  await haalWeg(bunnyPaden.geldig(slug));
  await haalWeg(`fotomoment/${slug}/codes/`);
  await haalWeg(`fotomoment/${slug}/fotos/`);
  if (ookLogboek) await haalWeg(bunnyPaden.toestemmingMap(slug));
  try {
    await del(blobPad(slug));
  } catch (err) {
    meldOpslagfout(err);
  }
}
