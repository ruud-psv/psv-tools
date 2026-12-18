import { LEARNINGS_SCHEMA } from "./learnings";

/**
 * De analyse op `/yves/paid-ads`: aanbevelingen per advertentieset (die een
 * admin kan laten doorvoeren, of zelf doet in Ads Manager) en adviezen per
 * campagne voor de opdrachtgever. Puur: geen opslag, geen netwerk, zodat de
 * routes, de pagina en de tests dezelfde regels gebruiken.
 *
 * Het model schrijft eerst een analyse met de leestools van Meta; een tweede
 * aanroep zet die om naar JSON volgens `ANALYSE_SCHEMA`. `leesAnalyse`
 * controleert het resultaat: een wijziging die niet doorgevoerd mag worden
 * (geen geldige argumenten, of buiten de grenzen van `leesToolArgumenten`)
 * wordt "zelf".
 */

/** Wie de analyse maakte, als het de vaste taak van de ochtend was. */
export const AUTOMATISCH = "automatisch";

export type Uitvoering = "doorvoeren" | "zelf";
export type AanbevelingStatus = "open" | "doorgevoerd" | "mislukt" | "zelf_gedaan" | "afgewezen";
export type Besluit = "doorvoeren" | "gedaan" | "afwijzen";

export const ONDERWERPEN = ["creatives", "budget", "copy", "doelgroep", "planning", "overig"] as const;
export type Onderwerp = (typeof ONDERWERPEN)[number];

export const ONDERWERP_LABEL: Record<Onderwerp, string> = {
  creatives: "Creatives",
  budget: "Budget",
  copy: "Copy",
  doelgroep: "Doelgroep",
  planning: "Planning",
  overig: "Overig",
};

export type Niveau = "campagne" | "advertentieset" | "advertentie";

/** De cijfers van de advertentieset bij een aanbeveling, zoals de analyse ze had. Voor de werklijst. */
export interface AanbevelingCijfers {
  /** Besteding over de laatste dagen van de analyse. */
  besteed: number;
  cpa: number | null;
  /** De CPA over de dagen daarvoor; `null` als hij toen niet liep. */
  cpaVorige: number | null;
  cpaDoel: number | null;
  ctr: number | null;
  frequentie: number | null;
  budget: { euro: number; soort: "dag" | "looptijd"; niveau: "advertentieset" | "campagne"; entityId: string } | null;
  campagneId: string;
  /** Een eigen resultaat, zoals "Tours | bestel nu"; zonder: aankopen of leads. */
  resultaat?: string;
}

export interface Aanbeveling {
  id: string;
  campagne: string;
  advertentieset: string;
  advertentiesetId: string;
  dagenOnline: number;
  titel: string;
  onderbouwing: string;
  /** Wat er verandert, in gewone taal. */
  wijziging: string;
  uitvoering: Uitvoering;
  /** Alleen bij `doorvoeren`: precies wat naar `ads_update_entity` gaat. */
  argumenten?: Record<string, unknown>;
  status: AanbevelingStatus;
  besluitDoor?: string;
  besluitOp?: string;
  /** Bij doorvoeren: wat Meta teruggaf. */
  melding?: string;
  /** Bij een aanbeveling uit de analyse. */
  cijfers?: AanbevelingCijfers;
  /** Het item waar het om gaat (campagne, advertentieset of advertentie), voor de link naar Ads Manager. */
  itemId?: string;
  /** Wat voor item `itemId` is. */
  niveau?: Niveau;
  /** De campagne erboven, zodat Ads Manager op het item filtert. */
  campagneId?: string;
}

export interface Advies {
  campagne: string;
  onderwerp: Onderwerp;
  advies: string;
  onderbouwing: string;
  /** Concrete voorstellen, zoals nieuwe copyregels of ideeën voor creatives. */
  voorstellen: string[];
}

export interface Analyse {
  id: string;
  gemaakt: string;
  door: string;
  /** De beperking die de admin meegaf (tekst in de campagnenaam), of leeg. */
  focus: string;
  samenvatting: string;
  aanbevelingen: Aanbeveling[];
  adviezen: Advies[];
}

/** JSON-schema voor de tweede aanroep (structured outputs). */
export const ANALYSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["samenvatting", "aanbevelingen", "adviezen", "learnings"],
  properties: {
    samenvatting: { type: "string", description: "Twee tot vier zinnen: hoe staat het ervoor, en wat is het belangrijkste." },
    aanbevelingen: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "campagne",
          "advertentieset",
          "advertentieset_id",
          "dagen_online",
          "titel",
          "onderbouwing",
          "wijziging",
          "uitvoering",
          "tool_argumenten",
          "item_id",
        ],
        properties: {
          campagne: { type: "string" },
          advertentieset: { type: "string" },
          advertentieset_id: { type: "string" },
          item_id: {
            type: "string",
            description:
              "Het ID van het item waar de aanbeveling over gaat: de advertentie, de advertentieset of de campagne. Bij twijfel het ID van de advertentieset.",
          },
          dagen_online: { type: "integer" },
          titel: { type: "string", description: "De aanbeveling in één korte zin." },
          onderbouwing: { type: "string", description: "Wat je ziet, met cijfers en periode." },
          wijziging: { type: "string", description: "Wat er precies verandert, van wat naar wat." },
          uitvoering: { type: "string", enum: ["doorvoeren", "zelf"] },
          tool_argumenten: {
            type: "string",
            description: "Bij doorvoeren: de argumenten voor ads_update_entity als JSON-tekst. Bij zelf: lege tekst.",
          },
        },
      },
    },
    adviezen: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["campagne", "onderwerp", "advies", "onderbouwing", "voorstellen"],
        properties: {
          campagne: { type: "string" },
          onderwerp: { type: "string", enum: [...ONDERWERPEN] },
          advies: { type: "string", description: "Het advies in één of twee zinnen, voor de opdrachtgever." },
          onderbouwing: { type: "string", description: "Waarom, in gewone taal, met cijfers." },
          voorstellen: { type: "array", items: { type: "string" } },
        },
      },
    },
    learnings: LEARNINGS_SCHEMA,
  },
} as const;

/** Sleutels die een doorgevoerde wijziging nooit mag bevatten: doelgroep, creative, publiceren of activeren. */
const VERBODEN_SLEUTEL = /targeting|creative|audience|publish|activat/i;
/** Een status mag alleen naar gepauzeerd. */
const STATUS_SLEUTEL = /status/i;
const ID = /^\d{5,25}$/;
const MAX_TEKST = 4_000;

function tekst(v: unknown, max = MAX_TEKST): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Alle sleutel-waardeparen, ook genest en in JSON-tekst. */
export function paren(v: unknown): [string, unknown][] {
  if (Array.isArray(v)) return v.flatMap(paren);
  if (v && typeof v === "object") {
    return Object.entries(v).flatMap(([k, w]) => {
      const genest = typeof w === "string" ? probeerJson(w) : w;
      return [[k, w] as [string, unknown], ...paren(genest)];
    });
  }
  return [];
}

/** Alle tekstwaarden, ook genest en in JSON-tekst. */
function teksten(v: unknown): string[] {
  if (typeof v === "string") {
    const genest = probeerJson(v);
    return genest ? teksten(genest) : [v];
  }
  if (Array.isArray(v)) return v.flatMap(teksten);
  if (v && typeof v === "object") return Object.values(v).flatMap(teksten);
  return [];
}

function probeerJson(s: string): unknown {
  const t = s.trim();
  if (!t.startsWith("{") && !t.startsWith("[")) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/**
 * De argumenten voor `ads_update_entity`, of `null` als ze niet doorgevoerd
 * mogen worden. Dit is de harde grens van de knop "Doorvoeren":
 * - een object met een numeriek `entity_id`;
 * - een status alleen naar `PAUSED`, en nergens de waarde `ACTIVE`: de knop
 *   zet nooit iets aan;
 * - niets over doelgroep, creative, publiceren of activeren.
 * Budget en bijvoorbeeld naam, planning of biedstrategie mogen.
 */
export function leesToolArgumenten(raw: string): Record<string, unknown> | null {
  const uit = controleerToolArgumenten(raw);
  return uit.ok ? uit.argumenten : null;
}

/** Als `leesToolArgumenten`, maar met de reden als het niet mag; die gaat terug naar het model. */
export function controleerToolArgumenten(
  raw: string
): { ok: true; argumenten: Record<string, unknown> } | { ok: false; reden: string } {
  const args = probeerJson(raw);
  if (!args || typeof args !== "object" || Array.isArray(args)) return { ok: false, reden: "de argumenten zijn geen JSON-object" };
  const obj = args as Record<string, unknown>;
  const id = typeof obj.entity_id === "number" ? String(obj.entity_id) : obj.entity_id;
  if (typeof id !== "string" || !ID.test(id)) return { ok: false, reden: "entity_id moet het volledige numerieke ID zijn" };
  for (const [k, w] of paren(obj)) {
    if (VERBODEN_SLEUTEL.test(k)) return { ok: false, reden: `"${k}" mag niet: geen doelgroep, creative, publiceren of activeren` };
    if (STATUS_SLEUTEL.test(k) && w !== "PAUSED") return { ok: false, reden: `"${k}" mag alleen naar PAUSED` };
  }
  if (teksten(obj).some((t) => t.trim().toUpperCase() === "ACTIVE")) {
    return { ok: false, reden: "niets mag naar ACTIVE: aanzetten doet de gebruiker zelf in Ads Manager" };
  }
  return { ok: true, argumenten: obj };
}

/**
 * Controleert de JSON van het model en maakt er een `Analyse` van. Elke
 * aanbeveling begint als `open`; een onbruikbare doorvoer wordt `zelf`.
 */
export function leesAnalyse(
  json: unknown,
  meta: { id: string; gemaakt: string; door: string; focus: string },
  nieuwId: () => string
): Analyse {
  const ruw = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const aanbevelingen: Aanbeveling[] = (Array.isArray(ruw.aanbevelingen) ? ruw.aanbevelingen : [])
    .map((a): Aanbeveling | null => {
      const r = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      const titel = tekst(r.titel, 300);
      if (!titel) return null;
      const argumenten = r.uitvoering === "doorvoeren" ? leesToolArgumenten(tekst(r.tool_argumenten, 10_000)) : null;
      const dagen = typeof r.dagen_online === "number" && Number.isFinite(r.dagen_online) ? Math.round(r.dagen_online) : 0;
      const itemId = tekst(r.item_id, 40);
      return {
        id: nieuwId(),
        ...(ID.test(itemId) ? { itemId } : {}),
        campagne: tekst(r.campagne, 300),
        advertentieset: tekst(r.advertentieset, 300),
        advertentiesetId: ID.test(tekst(r.advertentieset_id)) ? tekst(r.advertentieset_id) : "",
        dagenOnline: Math.max(0, dagen),
        titel,
        onderbouwing: tekst(r.onderbouwing),
        wijziging: tekst(r.wijziging, 1_000),
        uitvoering: argumenten ? "doorvoeren" : "zelf",
        ...(argumenten ? { argumenten } : {}),
        status: "open",
      };
    })
    .filter((a): a is Aanbeveling => a !== null);

  const adviezen: Advies[] = (Array.isArray(ruw.adviezen) ? ruw.adviezen : [])
    .map((a): Advies | null => {
      const r = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      const advies = tekst(r.advies, 1_000);
      if (!advies) return null;
      const onderwerp = ONDERWERPEN.includes(r.onderwerp as Onderwerp) ? (r.onderwerp as Onderwerp) : "overig";
      return {
        campagne: tekst(r.campagne, 300) || "Algemeen",
        onderwerp,
        advies,
        onderbouwing: tekst(r.onderbouwing),
        voorstellen: (Array.isArray(r.voorstellen) ? r.voorstellen : []).map((v) => tekst(v, 500)).filter(Boolean).slice(0, 10),
      };
    })
    .filter((a): a is Advies => a !== null);

  return { ...meta, samenvatting: tekst(ruw.samenvatting), aanbevelingen, adviezen };
}

/**
 * Een voorstel uit de chat: het model vroeg via `wijziging_voorstellen` om
 * een bestaand item te wijzigen. Het staat klaar tot een admin beslist, net
 * als een aanbeveling.
 */
export interface Voorstel extends Aanbeveling {
  gemaakt: string;
  /** Wie het in de chat vroeg. */
  door: string;
}

/** Maakt een voorstel van de invoer van het model, of zegt waarom het niet kan. */
export function maakVoorstel(
  input: unknown,
  meta: { id: string; gemaakt: string; door: string }
): { ok: true; voorstel: Voorstel } | { ok: false; reden: string } {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const titel = tekst(r.titel, 300);
  const wijziging = tekst(r.wijziging, 1_000);
  if (!titel || !wijziging) return { ok: false, reden: "titel en wijziging zijn verplicht" };
  const raw = typeof r.argumenten === "string" ? r.argumenten : JSON.stringify(r.argumenten ?? null);
  const controle = controleerToolArgumenten(raw);
  if (!controle.ok) return controle;
  const id = String(controle.argumenten.entity_id);
  const niveau = (["campagne", "advertentieset", "advertentie"] as const).find((n) => n === r.niveau);
  const campagneId = tekst(r.campagne_id, 40);
  const setId = tekst(r.advertentieset_id, 40);
  return {
    ok: true,
    voorstel: {
      ...meta,
      itemId: id,
      ...(niveau ? { niveau } : {}),
      ...(ID.test(campagneId) ? { campagneId } : {}),
      campagne: "",
      advertentieset: tekst(r.naam, 300),
      // Het ID van de advertentieset: meegegeven, of het item zelf als dat een advertentieset is.
      advertentiesetId: ID.test(setId) ? setId : niveau === "advertentieset" || !niveau ? id : "",
      dagenOnline: 0,
      titel,
      onderbouwing: tekst(r.reden),
      wijziging,
      uitvoering: "doorvoeren",
      argumenten: controle.argumenten,
      status: "open",
    },
  };
}

/** Wat een besluit met de status doet; `null` als het besluit hier niet kan. */
export function nieuweStatus(a: Aanbeveling, besluit: Besluit): AanbevelingStatus | null {
  const open = a.status === "open" || a.status === "mislukt";
  if (!open) return null;
  if (besluit === "afwijzen") return "afgewezen";
  if (besluit === "gedaan") return "zelf_gedaan";
  return a.uitvoering === "doorvoeren" && a.argumenten ? "doorgevoerd" : null;
}

/** De adviezen per campagne, in de volgorde waarin ze binnenkwamen. */
export function adviezenPerCampagne(adviezen: Advies[]): [string, Advies[]][] {
  const per = new Map<string, Advies[]>();
  for (const a of adviezen) per.set(a.campagne, [...(per.get(a.campagne) ?? []), a]);
  return [...per.entries()];
}

/** De tekst om door te sturen naar de opdrachtgever van één campagne. */
export function adviesTekst(campagne: string, adviezen: Advies[], datum: string): string {
  const regels = [`Advies voor ${campagne} (${datum})`, ""];
  for (const a of adviezen) {
    regels.push(`${ONDERWERP_LABEL[a.onderwerp]}: ${a.advies}`);
    if (a.onderbouwing) regels.push(`Waarom: ${a.onderbouwing}`);
    for (const v of a.voorstellen) regels.push(`- ${v}`);
    regels.push("");
  }
  return regels.join("\n").trim();
}
