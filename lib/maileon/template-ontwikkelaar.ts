import { cdataXml, leesId, leesStatus, maileonBytes, maileonMelding, maileonVraag } from "./concept";
import type { MaileonGet } from "./dm-performance";
import { MAILEON_HOST, MAILEON_MIME, MaileonFout, leesMailings, type Mailing } from "./rapport";
import { normaliseerMap } from "./template-map";
import { maileonTemplatesApi } from "./templates";

/**
 * De template-ontwikkelaar op `/marnix/maileon-concept`: een template voor de
 * nieuwe editor van Maileon maken uit de laatste mails van een reeks, zoals
 * de maandelijkse "PSV Business - Nieuwsbrief".
 *
 * 1. **Zoeken**: de laatste verstuurde mails van een account waarvan de naam
 *    de zoekterm bevat (`zoekReeks`).
 * 2. **Naast elkaar**: van elke mail de inhoud met markup (de zip van
 *    `GET /mailings/{id}/cms2/contents`). Wat in minstens de helft van de mails
 *    hetzelfde is, is vast: een regel tekst ("PSV 1", "Groet,", de footer), een
 *    beeld (logo, sponsorbalk), een knoptekst ("LEES MEER") of een link
 *    (`vergelijk`).
 * 3. **Template**: de opbouw van één mail (standaard de nieuwste) met de vaste
 *    delen zoals ze zijn, en op de plek van de rest voorbeeldtekst zoals in de
 *    andere PSV-templates: "Titel hier", "Lorem ipsum…" en "CALL TO ACTION".
 *    Geen blokhaken: Maileon leest `[…]` als eigen code (`[[ONLINE-VERSION]]`,
 *    `[[% contact …]]`) en gaf op "[Titel]" een interne fout. Beelden blijven als voorbeeld
 *    staan, zonder alt-tekst en link als die per mail verschillen
 *    (`maakTemplate`).
 *
 * De blokken blijven blokken van Maileon (`maileon:native`, met JSON in
 * base64, zie `template-vullen.ts`), dus het template werkt in de editor van
 * Maileon zoals een template dat daar is gemaakt.
 */

/* ---------- Grenzen ---------- */

export const MIN_MAILS = 2;
export const MAX_MAILS = 10;
export const STANDAARD_AANTAL = 6;
export { STANDAARD_MAP } from "./template-map";
export const MAX_NAAM_TEMPLATE = 100;
/** Maileon: hooguit drie mappen diep, dan de naam. */
export const MAX_MAPDIEPTE = 3;

/** Zoals in de andere PSV-templates ("Titel hier", "CALL TO ACTION"); zonder blokhaken. */
export const VOORBEELD = {
  titel: "Titel hier",
  tekst: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
  knop: "CALL TO ACTION",
} as const;

/* ---------- Zoeken ---------- */

export interface ReeksMailing {
  id: number;
  naam: string;
  /** "JJJJ-MM-DD UU:MM:SS", zoals Maileon het geeft. */
  verzonden: string;
}

/** Kleine letters en enkele spaties, om namen te vergelijken. */
function gewoon(tekst: string): string {
  return tekst.toLowerCase().replace(/\s+/g, " ").trim();
}

/** De verstuurde campagnes waarvan de naam de zoekterm bevat, nieuwste eerst. */
export function kiesReeks(mailings: Mailing[], zoek: string, aantal: number): ReeksMailing[] {
  const term = gewoon(zoek);
  if (!term) return [];
  const gezien = new Set<number>();
  return mailings
    .filter((m) => (m.status === "done" || m.status === "archived") && m.type === "regular" && gewoon(m.naam).includes(term))
    .filter((m) => !gezien.has(m.id) && gezien.add(m.id))
    .sort((a, b) => b.verzonden.localeCompare(a.verzonden) || b.id - a.id)
    .slice(0, aantal)
    .map((m) => ({ id: m.id, naam: m.naam, verzonden: m.verzonden }));
}

const PAGINA = 1000;
const MAX_PAGINAS = 3;

/** "JJJJ-MM-DD UU:MM:SS" in UTC, zoals de filters van Maileon het vragen. */
function sqlTijd(datum: Date): string {
  return datum.toISOString().slice(0, 19).replace("T", " ");
}

/** De laatste `aantal` verstuurde mails van een account waarvan de naam `zoek` bevat. */
export async function zoekReeks(get: MaileonGet, zoek: string, aantal: number, nu = new Date()): Promise<ReeksMailing[]> {
  const mailings: Mailing[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const deel = leesMailings(
      await get("/mailings/filter/scheduletime", [
        ["scheduleTime", sqlTijd(nu)],
        ["beforeSchedulingTime", "true"],
        ["types", "regular"],
        ["fields", "name"],
        ["fields", "state"],
        ["fields", "type"],
        ["fields", "scheduleTime"],
        ["orderBy", "schedule_time"],
        ["order", "DESC"],
        ["page_size", String(PAGINA)],
        ["page_index", String(pagina)],
      ])
    );
    mailings.push(...deel);
    if (kiesReeks(mailings, zoek, aantal).length >= aantal || deel.length < PAGINA) break;
  }
  return kiesReeks(mailings, zoek, aantal);
}

/* ---------- Blokken ---------- */

/** Zoals in `template-vullen.ts`: een blok van de nieuwe editor met JSON in base64. */
const BLOK = /<div id="([^"]*)" maileon:block="" maileon:native="([a-z-]+)"([^>]*)>([A-Za-z0-9+/=\s]*)<\/div>/g;

interface BlokJson {
  content?: Record<string, unknown> | null;
  [sleutel: string]: unknown;
}

function leesJson(data: string): BlokJson | null {
  try {
    const json = JSON.parse(Buffer.from(data.replace(/\s/g, ""), "base64").toString("utf8")) as unknown;
    return json && typeof json === "object" ? (json as BlokJson) : null;
  } catch {
    return null;
  }
}

function schrijfJson(json: BlokJson): string {
  return Buffer.from(JSON.stringify(json), "utf8").toString("base64");
}

interface Blok {
  soort: string;
  json: BlokJson;
}

function blokken(html: string): Blok[] {
  const uit: Blok[] = [];
  for (const m of html.matchAll(BLOK)) {
    const json = leesJson(m[4]);
    if (json) uit.push({ soort: m[2], json });
  }
  return uit;
}

function tekstVan(json: BlokJson): string {
  const t = json.content?.text;
  return typeof t === "string" ? t : "";
}

function waarde(json: BlokJson, sleutel: string): string {
  const w = json.content?.[sleutel];
  return typeof w === "string" ? w.trim() : "";
}

/* ---------- Tekst in regels ---------- */

/** Een regel eindigt bij een `<br>` of het einde van een alinea. */
const SCHEIDING = /(<br\s*\/?>|<\/(?:p|div|h[1-6]|li)>)/i;
const IS_BR = /^<br\s*\/?>$/i;

/** De zichtbare tekst: zonder tags, met enkele spaties. */
export function zichtbaar(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** De sleutel om regels te vergelijken: zichtbare tekst, kleine letters. */
function sleutel(html: string): string {
  return zichtbaar(html).toLowerCase();
}

function regels(html: string): string[] {
  return html.split(SCHEIDING).filter((_, i) => i % 2 === 0);
}

/** Alle tekst staat in `<b>` of `<strong>`. */
function isVet(html: string): boolean {
  return zichtbaar(html).length > 0 && zichtbaar(html.replace(/<(b|strong)\b[^>]*>[\s\S]*?<\/\1>/gi, "")) === "";
}

const LEGE_OPMAAK = /<(a|span|b|strong|i|em|u|font|sup|sub)\b[^>]*>\s*<\/\1>/gi;

/** De tekst van een regel vervangen: de eerste tekst wordt `voorbeeld`, de rest verdwijnt; de opmaak blijft. */
function vervangTekst(html: string, voorbeeld: string): string {
  let gezet = false;
  let uit = html.replace(/(^|>)([^<]*)(?=<|$)/g, (_, voor: string, tekst: string) => {
    if (!zichtbaar(tekst)) return voor + tekst;
    if (gezet) return voor;
    gezet = true;
    return voor + voorbeeld;
  });
  let vorige: string;
  do {
    vorige = uit;
    uit = uit.replace(LEGE_OPMAAK, "");
  } while (uit !== vorige);
  return uit;
}

/* ---------- Naast elkaar ---------- */

export interface Vast {
  /** Regels tekst, als `sleutel`. */
  regels: Set<string>;
  beelden: Set<string>;
  knoppen: Set<string>;
  links: Set<string>;
  /** Vanaf hoeveel mails iets vast is. */
  drempel: number;
  aantalMails: number;
}

/** Wat er in één mail staat, elk één keer. */
function delenVan(html: string): { regels: Set<string>; beelden: Set<string>; knoppen: Set<string>; links: Set<string> } {
  const uit = { regels: new Set<string>(), beelden: new Set<string>(), knoppen: new Set<string>(), links: new Set<string>() };
  for (const b of blokken(html)) {
    if (b.soort === "text") {
      for (const r of regels(tekstVan(b.json))) if (sleutel(r)) uit.regels.add(sleutel(r));
    } else if (b.soort === "image") {
      if (waarde(b.json, "url")) uit.beelden.add(waarde(b.json, "url"));
      if (waarde(b.json, "link")) uit.links.add(waarde(b.json, "link"));
    } else if (b.soort === "button") {
      if (waarde(b.json, "label")) uit.knoppen.add(sleutel(waarde(b.json, "label")));
      if (waarde(b.json, "link")) uit.links.add(waarde(b.json, "link"));
    }
  }
  return uit;
}

/**
 * Zet de mails naast elkaar: wat in minstens de helft staat (en in minstens
 * twee), is vast.
 */
export function vergelijk(indexen: string[]): Vast {
  const drempel = Math.max(2, Math.ceil(indexen.length / 2));
  const tellen = { regels: new Map<string, number>(), beelden: new Map<string, number>(), knoppen: new Map<string, number>(), links: new Map<string, number>() };
  for (const html of indexen) {
    const delen = delenVan(html);
    for (const soort of ["regels", "beelden", "knoppen", "links"] as const) {
      for (const d of delen[soort]) tellen[soort].set(d, (tellen[soort].get(d) ?? 0) + 1);
    }
  }
  const vast = (m: Map<string, number>) => new Set([...m].filter(([, n]) => n >= drempel).map(([d]) => d));
  return {
    regels: vast(tellen.regels),
    beelden: vast(tellen.beelden),
    knoppen: vast(tellen.knoppen),
    links: vast(tellen.links),
    drempel,
    aantalMails: indexen.length,
  };
}

/* ---------- Het template ---------- */

export interface Telling {
  /** Blokken met tekst, beeld of knop in het template. */
  blokken: number;
  /** Daarvan precies zoals in de mail. */
  vast: number;
  /** Daarvan met voorbeeldtekst, of een beeld zonder alt-tekst en link. */
  aangepast: number;
}

/** Een titel: vet, of een korte tekst die als enige in zijn blok staat. */
const MAX_TITEL = 100;

function templateTekst(html: string, vast: Vast): string {
  const delen = html.split(SCHEIDING);
  const gevuld = delen.filter((d, i) => i % 2 === 0 && zichtbaar(d)).length;
  let vorigeTekst = false;
  for (let i = 0; i < delen.length; i += 2) {
    const regel = delen[i];
    if (!zichtbaar(regel)) continue;
    if (vast.regels.has(sleutel(regel))) {
      vorigeTekst = false;
      continue;
    }
    const kort = zichtbaar(regel).length <= MAX_TITEL;
    const titel = kort && (isVet(regel) || gevuld === 1);
    // Links in tekst die per mail verschilt, horen bij die mail.
    const zonderLinks = regel.replace(/<a\b[^>]*>|<\/a>/gi, "");
    if (titel) {
      delen[i] = vervangTekst(zonderLinks, VOORBEELD.titel);
      vorigeTekst = false;
    } else if (!vorigeTekst) {
      delen[i] = vervangTekst(zonderLinks, VOORBEELD.tekst);
      vorigeTekst = true;
    } else {
      // Nog een alinea met tekst die per mail verschilt: één keer voorbeeldtekst is genoeg.
      delen[i] = vervangTekst(zonderLinks, "");
      for (let j = i - 1; j > 0; j -= 2) {
        if (!IS_BR.test(delen[j])) break;
        delen[j] = "";
        if (zichtbaar(delen[j - 1])) break;
        delen[j - 1] = vervangTekst(delen[j - 1], "");
      }
    }
  }
  return delen.join("");
}

/** Past één blok aan; `null` als het blok blijft zoals het is. */
function templateBlok(soort: string, json: BlokJson, vast: Vast): BlokJson | null {
  const content = json.content;
  if (!content || typeof content !== "object") return null;

  if (soort === "text") {
    const tekst = tekstVan(json);
    const nieuw = templateTekst(tekst, vast);
    return nieuw === tekst ? null : { ...json, content: { ...content, text: nieuw } };
  }

  if (soort === "image") {
    const nieuw: Record<string, unknown> = { ...content };
    const url = waarde(json, "url");
    if (url && vast.beelden.has(url)) return null;
    if (waarde(json, "alt")) nieuw.alt = "";
    const link = waarde(json, "link");
    if (link && !vast.links.has(link)) nieuw.link = null;
    return JSON.stringify(nieuw) === JSON.stringify(content) ? null : { ...json, content: nieuw };
  }

  if (soort === "button") {
    const nieuw: Record<string, unknown> = { ...content };
    const label = waarde(json, "label");
    if (label && !vast.knoppen.has(sleutel(label))) nieuw.label = VOORBEELD.knop;
    const link = waarde(json, "link");
    if (link && !vast.links.has(link)) delete nieuw.link;
    return JSON.stringify(nieuw) === JSON.stringify(content) ? null : { ...json, content: nieuw };
  }

  return null;
}

export interface Template {
  /** `index.html` met markup, klaar voor de zip. */
  html: string;
  telling: Telling;
}

/** Het template: de opbouw van `basis`, met voorbeeldtekst waar de mails verschillen. */
export function maakTemplate(basis: string, vast: Vast): Template {
  const telling: Telling = { blokken: 0, vast: 0, aangepast: 0 };
  const html = basis.replace(BLOK, (heel: string, id: string, soort: string, rest: string, data: string) => {
    if (soort !== "text" && soort !== "image" && soort !== "button") return heel;
    const json = leesJson(data);
    if (!json) return heel;
    telling.blokken++;
    const nieuw = templateBlok(soort, json, vast);
    if (!nieuw) {
      telling.vast++;
      return heel;
    }
    telling.aangepast++;
    return `<div id="${id}" maileon:block="" maileon:native="${soort}"${rest}>${schrijfJson(nieuw)}</div>`;
  });
  if (telling.blokken === 0) throw new TemplateOntwikkelFout("In deze mail staan geen blokken van de nieuwe editor van Maileon.");
  return { html, telling };
}

/** Een reden om te stoppen, in gewone taal. */
export class TemplateOntwikkelFout extends Error {}

/* ---------- Invoer ---------- */

const STUURTEKENS = /[\u0000-\u001f\u007f-\u009f]/;

export interface OntwikkelInvoer {
  mailingIds: number[];
  basisId: number;
  naam: string;
  map: string;
}

/** Het pad onder Saved Templates: map en naam, zoals `default folder/Naam`. */
export function templatePad(invoer: Pick<OntwikkelInvoer, "map" | "naam">): string {
  return `${invoer.map}/${invoer.naam}`;
}

/** Controleert wat de pagina meestuurt. */
export function controleerOntwikkelInvoer(body: unknown): OntwikkelInvoer | { fout: string } {
  if (!body || typeof body !== "object") return { fout: "Ongeldige invoer." };
  const b = body as Record<string, unknown>;

  const ids = Array.isArray(b.mailingIds) ? b.mailingIds : [];
  const mailingIds = [...new Set(ids.filter((id): id is number => Number.isSafeInteger(id) && (id as number) > 0))];
  if (mailingIds.length !== ids.length) return { fout: "Er zit een ongeldig mailing-ID tussen." };
  if (mailingIds.length < MIN_MAILS) return { fout: `Kies minstens ${MIN_MAILS} mails om naast elkaar te zetten.` };
  if (mailingIds.length > MAX_MAILS) return { fout: `Kies hooguit ${MAX_MAILS} mails.` };

  const basisId = typeof b.basisId === "number" ? b.basisId : mailingIds[0];
  if (!mailingIds.includes(basisId)) return { fout: "De mail voor de opbouw moet een van de gekozen mails zijn." };

  const naam = typeof b.naam === "string" ? b.naam.replace(/\s+/g, " ").trim() : "";
  if (naam.length < 3) return { fout: "Geef het template een naam van minstens 3 tekens." };
  if (naam.length > MAX_NAAM_TEMPLATE) return { fout: `De naam mag hooguit ${MAX_NAAM_TEMPLATE} tekens zijn.` };
  if (naam.includes("/") || STUURTEKENS.test(naam)) return { fout: "Een schuine streep of tab kan niet in de naam van een template." };

  // Een map binnen Saved Templates; "Saved Templates/" ervoor en Default Folder gaan goed (`template-map.ts`).
  const map = normaliseerMap(typeof b.map === "string" ? b.map : "");
  const mappen = map.split("/");
  if (mappen.length > MAX_MAPDIEPTE) return { fout: `Maileon kan hooguit ${MAX_MAPDIEPTE} mappen diep.` };
  if (mappen.some((m) => STUURTEKENS.test(m) || m.length > MAX_NAAM_TEMPLATE)) return { fout: "Deze map kan PSV Tools niet gebruiken." };

  return { mailingIds, basisId, naam, map };
}

/* ---------- In Maileon zetten ---------- */

/** De stappen naar Maileon, om in een foutmelding te zeggen waar het misging. */
export type Stap = "mails ophalen" | "hulpconcept aanmaken" | "inhoud zetten" | "opslaan als template";

/** Een fout van Maileon, met de stap waarin hij kwam. */
export class MaileonStapFout extends MaileonFout {
  readonly stap: Stap;
  constructor(stap: Stap, oorzaak: MaileonFout) {
    super(oorzaak.message, oorzaak.status);
    this.stap = stap;
  }
}

/** Voert `werk` uit; een fout van Maileon krijgt de stap erbij. */
export async function inStap<T>(stap: Stap, werk: () => Promise<T>): Promise<T> {
  try {
    return await werk();
  } catch (err) {
    if (err instanceof MaileonFout && !(err instanceof MaileonStapFout)) throw new MaileonStapFout(stap, err);
    throw err;
  }
}

export interface OntwikkelApi {
  /** De inhoud van een mailing (nieuwe editor) als zip, met markup. */
  leesInhoud(id: number): Promise<Uint8Array>;
  /** Een nieuw concept in de nieuwe editor. */
  maakAan(naam: string, onderwerp: string): Promise<number>;
  /** Een kopie van een mailing, als concept; geeft het ID van de kopie. */
  kopieer(id: number): Promise<number>;
  hernoem(id: number, naam: string): Promise<void>;
  zetInhoud(id: number, zip: Uint8Array): Promise<void>;
  /** De mailing als template in de mediatheek; geeft het pad dat Maileon gebruikte. */
  bewaarAlsTemplate(id: number, pad: string): Promise<string>;
  leesStatus(id: number): Promise<string>;
  /**
   * Alleen voor het hulpconcept dat `zetTemplateInMaileon` zelf aanmaakte, en
   * alleen zolang het een concept is (anders een fout).
   */
  verwijder(id: number): Promise<void>;
}

/** Het pad uit `<template_path>…</template_path>`, of de tekst zelf. */
export function leesTemplatePad(antwoord: string, gevraagd: string): string {
  const uitTag = antwoord.match(/<template_path>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/template_path>/i)?.[1]?.trim();
  if (uitTag) return uitTag;
  const kaal = antwoord.trim();
  return kaal && !kaal.startsWith("<") && !kaal.startsWith("{") && kaal.length <= 600 ? kaal : gevraagd;
}

export interface InMaileon {
  pad: string;
  /** Het hulpconcept staat er nog (verwijderen lukte niet). */
  hulpconcept?: number;
}

/**
 * Zet het template onder Saved Templates: een hulpconcept met de inhoud van
 * het template, dat concept opslaan als template, en het hulpconcept weer
 * weghalen (alleen als het nog een concept is). `voorbeeld` krijgt het
 * hulpconcept vóór het weggaat, voor een voorbeeldlink.
 *
 * Het hulpconcept is een kopie van de mail voor de opbouw (`basisId`), niet
 * een nieuwe mailing: een mailing die via de API is aangemaakt heeft geen
 * ontwerp van de editor erachter, en opslaan als template gaf daarop een
 * interne fout (500) van Maileon. Lukt kopiëren niet, dan toch een nieuwe.
 */
export async function zetTemplateInMaileon(
  api: OntwikkelApi,
  zip: Uint8Array,
  pad: string,
  basisId: number,
  voorbeeld?: (mailingId: number) => Promise<void>,
  nu = new Date()
): Promise<InMaileon> {
  const hulpNaam = `PSV Tools - hulp voor template - ${nu.toISOString().slice(0, 19).replace("T", " ")}`;
  const id = await inStap("hulpconcept aanmaken", async () => {
    let kopie: number;
    try {
      kopie = await api.kopieer(basisId);
    } catch {
      return api.maakAan(hulpNaam, "Hulpconcept voor een template");
    }
    // Zo is in Maileon te zien waar hij vandaan komt, als weghalen niet lukt.
    await api.hernoem(kopie, hulpNaam).catch(() => undefined);
    return kopie;
  });
  // Nooit de mail zelf aanpassen of weghalen.
  if (id === basisId) throw new TemplateOntwikkelFout("Maileon gaf de mail zelf terug in plaats van een kopie.");
  let bewaard: string;
  try {
    await inStap("inhoud zetten", () => api.zetInhoud(id, zip));
    if (voorbeeld) await voorbeeld(id).catch(() => undefined);
    bewaard = await inStap("opslaan als template", () => api.bewaarAlsTemplate(id, pad));
  } catch (err) {
    await ruimOp(api, id);
    throw err;
  }
  const opgeruimd = await ruimOp(api, id);
  return { pad: bewaard, ...(!opgeruimd && { hulpconcept: id }) };
}

/** Haalt het hulpconcept weg; `verwijder` weigert een mailing die geen concept meer is. */
async function ruimOp(api: OntwikkelApi, id: number): Promise<boolean> {
  try {
    await api.verwijder(id);
    return true;
  } catch {
    return false;
  }
}

/**
 * De client voor één account. Verwijderen kan alleen een mailing die nog een
 * concept is; `zetTemplateInMaileon` gebruikt het alleen voor zijn eigen
 * hulpconcept.
 */
export function maileonOntwikkelApi(config: { apiKey: string }, doeFetch: typeof fetch = fetch): OntwikkelApi {
  const vraag = maileonVraag(config, doeFetch);
  const templates = maileonTemplatesApi(vraag, maileonBytes(config, doeFetch));
  const auth = `Basic ${Buffer.from(config.apiKey).toString("base64")}`;
  const api: OntwikkelApi = {
    leesInhoud: (id) => templates.leesInhoud(id),
    maakAan: (naam, onderwerp) => templates.maakAan(naam, onderwerp, "cms2"),
    async kopieer(id) {
      const antwoord = await vraag("POST", `/mailings/${id}/copy`);
      const kopie = leesId(antwoord);
      if (!kopie) throw new MaileonFout(`Maileon gaf geen ID van de kopie terug (${antwoord.slice(0, 100)}).`, 502);
      return kopie;
    },
    async hernoem(id, naam) {
      await vraag("POST", `/mailings/${id}/name`, { body: cdataXml("name", naam) });
    },
    zetInhoud: (id, zip) => templates.zetInhoud(id, zip),
    async bewaarAlsTemplate(id, pad) {
      // Spaties als %20, zoals in het voorbeeld van Maileon (`default%20folder%2FMy%20Example`), niet als +.
      const query = `templatePath=${encodeURIComponent(pad)}&removeTemplateLanguageMarkup=false`;
      const antwoord = await vraag("POST", `/mailings/${id}/cms2/contents?${query}`);
      return leesTemplatePad(antwoord, pad);
    },
    leesStatus: async (id) => leesStatus(await vraag("GET", `/mailings/${id}/state`)),
    async verwijder(id) {
      if ((await api.leesStatus(id)) !== "draft") throw new MaileonFout(`Mailing ${id} is geen concept meer.`, 409);
      const res = await doeFetch(`${MAILEON_HOST}/mailings/${id}`, {
        method: "DELETE",
        headers: { Authorization: auth, Accept: MAILEON_MIME },
        cache: "no-store",
      });
      if (!res.ok) throw new MaileonFout(maileonMelding(await res.text().catch(() => "")) || res.statusText, res.status);
    },
  };
  return api;
}
