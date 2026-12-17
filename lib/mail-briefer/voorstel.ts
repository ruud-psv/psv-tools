import Anthropic from "@anthropic-ai/sdk";

import { effortVoor, fallbackVoor, plek, tekstUit } from "@/lib/modellen/config";
import { telModelgebruik } from "@/lib/modellen/meten";
import { modelVoor } from "@/lib/modellen/store";

import { MAX_OMSCHRIJVING, MAX_TITEL } from "./brief";

/**
 * Het voorstel in stap 1 van de Mail Briefer: Claude leest wat de collega
 * over de mail vertelt en kiest uit de echte lijsten een exploitatie, een
 * opt-in en een template, plus een korte naam voor de taak. Alleen waarden
 * uit de lijsten tellen; de pagina vult ze in als het veld nog leeg is.
 */

export interface VoorstelInvoer {
  omschrijving: string;
  exploitaties: string[];
  /** De opt-ins uit Maileon (naam en omschrijving). Leeg = Maileon was er niet: dan geen voorstel voor de opt-in. */
  optIns: { naam: string; omschrijving: string }[];
  /** De namen van de templates uit Maileon. */
  templates: string[];
}

export interface Voorstel {
  titel: string;
  exploitaties: string[];
  optIn: string;
  templateNaam: string;
  /** Een korte uitleg voor de collega, in gewone taal. */
  uitleg: string;
}

/** Hooguit zoveel exploitaties in een voorstel. */
const MAX_EXPLOITATIES = 3;

function uniek(lijst: string[], max: number, lengte: number): string[] {
  const gezien = new Set<string>();
  const uit: string[] = [];
  for (const ruw of lijst) {
    const waarde = typeof ruw === "string" ? ruw.replace(/\s+/g, " ").trim().slice(0, lengte) : "";
    if (!waarde || gezien.has(waarde)) continue;
    gezien.add(waarde);
    uit.push(waarde);
    if (uit.length >= max) break;
  }
  return uit;
}

/** De lijsten zoals de pagina ze stuurt, met grenzen: de enums in het schema blijven zo klein. */
export function leesVoorstelInvoer(body: unknown): VoorstelInvoer | { fout: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const omschrijving = typeof b.omschrijving === "string" ? b.omschrijving.trim().slice(0, MAX_OMSCHRIJVING) : "";
  if (omschrijving.length < 10) return { fout: "Vertel eerst in een paar zinnen waar de mail over gaat." };
  const exploitaties = uniek(Array.isArray(b.exploitaties) ? (b.exploitaties as string[]) : [], 80, 60);
  if (!exploitaties.length) return { fout: "Er zijn geen exploitaties om uit te kiezen." };
  const optInsRuw = Array.isArray(b.optIns) ? (b.optIns as unknown[]) : [];
  const namen = new Set<string>();
  const optIns: VoorstelInvoer["optIns"] = [];
  for (const o of optInsRuw) {
    const r = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
    const naam = typeof r.naam === "string" ? r.naam.replace(/\s+/g, " ").trim().slice(0, 100) : "";
    if (!naam || namen.has(naam) || optIns.length >= 200) continue;
    namen.add(naam);
    optIns.push({ naam, omschrijving: typeof r.omschrijving === "string" ? r.omschrijving.replace(/\s+/g, " ").trim().slice(0, 200) : "" });
  }
  const templates = uniek(Array.isArray(b.templates) ? (b.templates as string[]) : [], 60, 200);
  return { omschrijving, exploitaties, optIns, templates };
}

/** Het schema voor het antwoord: alleen waarden uit de lijsten (leeg mag, als niets past). */
export function voorstelSchema(invoer: VoorstelInvoer): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["titel", "exploitaties", "optIn", "template", "uitleg"],
    properties: {
      titel: { type: "string", description: `Korte naam voor de mail, hooguit ${MAX_TITEL} tekens, zoals "Kaartverkoop PSV - Ajax".` },
      exploitaties: {
        type: "array",
        description: `De exploitatie(s) waar de mail bij hoort, meestal één, hooguit ${MAX_EXPLOITATIES}.`,
        items: { type: "string", enum: invoer.exploitaties },
      },
      optIn: invoer.optIns.length
        ? { type: "string", enum: [...invoer.optIns.map((o) => o.naam), ""], description: "De opt-in die bij de mail past, of leeg als je het niet weet." }
        : { type: "string", enum: [""], description: "Er is geen lijst met opt-ins: laat dit leeg." },
      template: invoer.templates.length
        ? { type: "string", enum: [...invoer.templates, ""], description: "Het template dat bij de mail past, of leeg als je het niet weet." }
        : { type: "string", enum: [""], description: "Er is geen lijst met templates: laat dit leeg." },
      uitleg: { type: "string", description: "Eén korte zin in het Nederlands, met 'je', over waarom je dit voorstelt." },
    },
  };
}

const SYSTEEM = `Je helpt een collega van PSV die een e-mail aanvraagt bij Digital Marketing. Je leest wat de collega over de mail vertelt en kiest uit de lijsten die je krijgt:
- de exploitatie (het onderdeel van PSV waar de mail bij hoort, zoals TICKETING voor kaartverkoop, MERCH voor de FANstore, BUSINESS voor zakelijke relaties);
- de opt-in (waarvoor de ontvangers zich hebben aangemeld);
- het template in Maileon.
Kies alleen wat uit de tekst volgt. Twijfel je, laat de opt-in of het template dan leeg en kies één exploitatie. Bedenk ook een korte, zakelijke naam voor de mail (zonder datum tenzij die het onderscheid maakt). Antwoord alleen met JSON volgens het schema.`;

/** De vraag aan Claude: de omschrijving en de lijsten met uitleg. */
export function voorstelVraag(invoer: VoorstelInvoer): string {
  const optIns = invoer.optIns.length
    ? invoer.optIns.map((o) => `- ${o.naam}${o.omschrijving && o.omschrijving !== o.naam ? `: ${o.omschrijving}` : ""}`).join("\n")
    : "(geen lijst)";
  return [
    "Wat de collega over de mail vertelt:",
    "<omschrijving>",
    invoer.omschrijving,
    "</omschrijving>",
    "",
    `Exploitaties: ${invoer.exploitaties.join(", ")}`,
    "",
    "Opt-ins:",
    optIns,
    "",
    "Templates in Maileon:",
    invoer.templates.length ? invoer.templates.map((t) => `- ${t}`).join("\n") : "(geen lijst)",
  ].join("\n");
}

/** Het antwoord van Claude, met alleen waarden uit de lijsten. `null` als het niet te lezen is. */
export function leesVoorstel(json: unknown, invoer: VoorstelInvoer): Voorstel | null {
  if (!json || typeof json !== "object") return null;
  const r = json as Record<string, unknown>;
  const tekst = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const exploitaties = (Array.isArray(r.exploitaties) ? r.exploitaties : [])
    .filter((e): e is string => typeof e === "string" && invoer.exploitaties.includes(e))
    .filter((e, i, lijst) => lijst.indexOf(e) === i)
    .slice(0, MAX_EXPLOITATIES);
  const optIn = tekst(r.optIn, 100);
  const template = tekst(r.template, 200);
  return {
    titel: tekst(r.titel, MAX_TITEL).replace(/\|/g, "-"),
    exploitaties,
    optIn: invoer.optIns.some((o) => o.naam === optIn) ? optIn : "",
    templateNaam: invoer.templates.includes(template) ? template : "",
    uitleg: tekst(r.uitleg, 300),
  };
}

export class VoorstelFout extends Error {}

export async function vraagVoorstel(invoer: VoorstelInvoer, opties: { client?: Anthropic } = {}): Promise<Voorstel> {
  const client = opties.client ?? new Anthropic({ timeout: 60_000, maxRetries: 1 });
  const actief = await modelVoor("mail-briefer-voorstel");
  // `fallbacks` staat nog niet in de types van deze SDK-versie; de API kent hem wel.
  const params: Anthropic.Beta.MessageCreateParamsNonStreaming & { fallbacks?: "default" } = {
    model: actief.model,
    max_tokens: 4000,
    ...fallbackVoor(actief),
    system: [{ type: "text", text: SYSTEEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: voorstelVraag(invoer) }],
    output_config: {
      ...effortVoor(actief, plek("mail-briefer-voorstel")),
      format: { type: "json_schema", schema: voorstelSchema(invoer) },
    },
  };
  const message = await client.beta.messages.create(params);
  telModelgebruik("mail-briefer-voorstel", message);
  if ((message.stop_reason as string) === "refusal") throw new VoorstelFout("Claude kon geen voorstel doen. Vul de velden zelf in.");
  if (message.stop_reason === "max_tokens") throw new VoorstelFout("Het voorstel werd te lang. Probeer het opnieuw.");
  let json: unknown;
  try {
    json = JSON.parse(tekstUit(message.content));
  } catch {
    throw new VoorstelFout("Het voorstel kon niet worden gelezen. Probeer het opnieuw.");
  }
  const voorstel = leesVoorstel(json, invoer);
  if (!voorstel) throw new VoorstelFout("Het voorstel kon niet worden gelezen. Probeer het opnieuw.");
  return voorstel;
}
