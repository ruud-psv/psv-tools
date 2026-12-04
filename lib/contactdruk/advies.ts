import Anthropic from "@anthropic-ai/sdk";

import type { KalenderTaak } from "@/lib/asana/kalender";
import { plusDagen, weekdag } from "@/lib/asana/kalender";
import { effortVoor, plek } from "@/lib/modellen/config";
import { modelVoor } from "@/lib/modellen/store";

/**
 * Advies voor de contactdruk van één week. Claude leest per mail de titel en
 * de beschrijving (de briefing) uit het productiebord, schat welke fans de
 * mail krijgen, zoekt mails die waarschijnlijk bij dezelfde fans op (bijna)
 * dezelfde dag landen, en stelt voor welke mails naar een andere dag kunnen.
 *
 * Alleen een voorstel: er gaat niets terug naar Asana.
 */

export interface MailDoelgroep {
  gid: string;
  /** Kort, zoals "Seizoenkaarthouders" of "Alle fans met opt-in". */
  doelgroep: string;
  /** Hoe zeker de schatting is, op basis van wat er in de briefing staat. */
  zekerheid: "hoog" | "middel" | "laag";
  /** Moet de mail op deze dag (gekoppeld aan een wedstrijd, verkoopstart, deadline)? */
  vast: boolean;
}

export interface Overlap {
  gids: string[];
  /** De fans die deze mails allemaal krijgen. */
  doelgroep: string;
  uitleg: string;
}

export interface Verschuiving {
  gid: string;
  van: string;
  naar: string;
  reden: string;
}

export interface Advies {
  samenvatting: string;
  mails: MailDoelgroep[];
  overlap: Overlap[];
  verschuivingen: Verschuiving[];
}

export class AdviesFout extends Error {}

const INSTRUCTIES = `Je helpt het CRM-team van PSV Eindhoven de contactdruk te bewaken: hoeveel e-mails één fan in korte tijd van PSV krijgt. Je krijgt de e-mails die in één week gepland staan in het Asana-productiebord, met per mail de geplande dag, de titel en de briefing (de beschrijving van de taak).

De titel begint meestal met de afdeling of het kanaal, zoals MKT (marketing), MIJN PSV+ (het lidmaatschap), TICKETING, PARTNER (een mail namens een partner), FANCARD of FORM (een bevestiging na een formulier). Een bevestiging na een formulier of een automatische mail (zoals een verjaardagsmail) gaat alleen naar wie er zelf om vroeg of jarig is; die telt nauwelijks mee voor de druk.

Zo werk je:
1. Bepaal per mail de doelgroep: wie krijgt hem waarschijnlijk? Haal dat uit de briefing (segment, selectie, doelgroep, voorwaarden) en anders uit de titel. Wees concreet en kort, bijvoorbeeld "Seizoenkaarthouders", "MIJN PSV+-leden", "Fancardhouders zonder seizoenkaart", "Alle fans met opt-in". Geef aan hoe zeker je bent: hoog als de briefing het noemt, laag als je het uit de titel afleidt.
2. Bepaal per mail of de dag vast ligt: gekoppeld aan een wedstrijd, een verkoopstart, een deadline, een actie die op die dag begint, of een automatische mail. Twijfel je, zeg dan vast.
3. Zoek overlap: mails die waarschijnlijk grotendeels dezelfde fans bereiken en op dezelfde dag of op dagen direct na elkaar vallen. Seizoenkaarthouders zijn bijna allemaal ook fancardhouder en vaak MIJN PSV+-lid; een mail aan "alle fans" overlapt met elke andere brede mail. Noem alleen overlap die ertoe doet.
4. Stel verschuivingen voor die de druk eerlijker over de week verdelen: dezelfde fan liefst niet twee keer op één dag, en bij voorkeur een dag ertussen. Verschuif alleen mails die niet vast liggen, en alleen binnen deze week (maandag tot en met zondag). Kies bij voorkeur een doordeweekse dag, tenzij de mail zelf om het weekend vraagt. Verschuif liever een mail naar later dan naar een dag die al voorbij is. Geen verschuiving is ook een goed antwoord als de week al goed verdeeld is.
5. Schrijf een samenvatting van twee of drie zinnen: hoe druk is de week voor de grootste doelgroepen en wat is het belangrijkste advies.

Schrijf in het Nederlands, kort en in gewone taal, zonder em-dash. Gebruik in je antwoord alleen de ID's van de mails die je krijgt.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["samenvatting", "mails", "overlap", "verschuivingen"],
  properties: {
    samenvatting: { type: "string" },
    mails: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["gid", "doelgroep", "zekerheid", "vast"],
        properties: {
          gid: { type: "string" },
          doelgroep: { type: "string" },
          zekerheid: { type: "string", enum: ["hoog", "middel", "laag"] },
          vast: { type: "boolean" },
        },
      },
    },
    overlap: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["gids", "doelgroep", "uitleg"],
        properties: {
          gids: { type: "array", items: { type: "string" } },
          doelgroep: { type: "string" },
          uitleg: { type: "string" },
        },
      },
    },
    verschuivingen: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["gid", "naar", "reden"],
        properties: {
          gid: { type: "string" },
          naar: { type: "string", description: "JJJJ-MM-DD, een dag in deze week" },
          reden: { type: "string" },
        },
      },
    },
  },
} as const;

const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

/** De week als tekst voor het model: per mail ID, dag, titel, velden en briefing. */
export function weekTekst(taken: KalenderTaak[], maandag: string, vandaag: string): string {
  const regels = [`WEEK: maandag ${maandag} t/m zondag ${plusDagen(maandag, 6)}. Vandaag is het ${vandaag}.`, ""];
  for (const t of taken) {
    regels.push(`--- MAIL ${t.gid}`);
    regels.push(`Dag: ${DAGEN[weekdag(t.dag)]} ${t.dag}${t.tijd ? ` om ${t.tijd}` : ""}${t.afgerond ? " (briefing afgerond)" : ""}`);
    regels.push(`Titel: ${t.naam}`);
    for (const v of t.velden) regels.push(`${v.naam}: ${v.waarde}`);
    if (t.tags.length) regels.push(`Tags: ${t.tags.join(", ")}`);
    regels.push(`Briefing:\n${t.notes || "(geen beschrijving)"}`);
    regels.push("");
  }
  return regels.join("\n");
}

/**
 * Leest het antwoord van het model en houdt alleen over wat klopt: bekende
 * mails, dagen in de week, geen verschuiving van een vaste mail of naar
 * dezelfde dag.
 */
export function leesAdvies(json: unknown, taken: KalenderTaak[], maandag: string): Advies {
  const ruw = (json ?? {}) as Partial<Record<keyof Advies, unknown>>;
  const opGid = new Map(taken.map((t) => [t.gid, t]));
  const zondag = plusDagen(maandag, 6);
  const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");

  const mails: MailDoelgroep[] = [];
  for (const m of Array.isArray(ruw.mails) ? ruw.mails : []) {
    const gid = str(m?.gid);
    if (!opGid.has(gid) || mails.some((x) => x.gid === gid)) continue;
    const zekerheid = ["hoog", "middel", "laag"].includes(m?.zekerheid) ? m.zekerheid : "laag";
    mails.push({ gid, doelgroep: str(m?.doelgroep) || "Onbekend", zekerheid, vast: m?.vast !== false });
  }
  const vast = new Set(mails.filter((m) => m.vast).map((m) => m.gid));

  const overlap: Overlap[] = [];
  for (const o of Array.isArray(ruw.overlap) ? ruw.overlap : []) {
    const gids = [...new Set((Array.isArray(o?.gids) ? o.gids : []).map(str).filter((g: string) => opGid.has(g)))] as string[];
    if (gids.length < 2) continue;
    overlap.push({ gids, doelgroep: str(o?.doelgroep), uitleg: str(o?.uitleg) });
  }

  const verschuivingen: Verschuiving[] = [];
  for (const v of Array.isArray(ruw.verschuivingen) ? ruw.verschuivingen : []) {
    const gid = str(v?.gid);
    const naar = str(v?.naar);
    const taak = opGid.get(gid);
    if (!taak || vast.has(gid) || naar < maandag || naar > zondag || naar === taak.dag || !/^\d{4}-\d{2}-\d{2}$/.test(naar)) continue;
    if (verschuivingen.some((x) => x.gid === gid)) continue;
    verschuivingen.push({ gid, van: taak.dag, naar, reden: str(v?.reden) });
  }

  return { samenvatting: str(ruw.samenvatting), mails, overlap, verschuivingen };
}

export async function vraagAdvies(args: {
  taken: KalenderTaak[];
  maandag: string;
  vandaag: string;
  client?: Anthropic;
}): Promise<Advies & { model: string }> {
  const { taken, maandag, vandaag } = args;
  if (!taken.length) return { samenvatting: "Deze week staan er geen mails gepland.", mails: [], overlap: [], verschuivingen: [], model: "" };

  const client = args.client ?? new Anthropic();
  const actief = await modelVoor("contactdruk-advies");
  const message = await client.messages
    .stream({
      model: actief.model,
      max_tokens: 16000,
      system: [{ type: "text", text: INSTRUCTIES, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: weekTekst(taken, maandag, vandaag) }],
      output_config: {
        ...effortVoor(actief, plek("contactdruk-advies")),
        format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
      },
    })
    .finalMessage();

  if (message.stop_reason === "refusal") throw new AdviesFout("Claude kon geen advies geven voor deze week.");
  if (message.stop_reason === "max_tokens") throw new AdviesFout("Het advies werd te lang. Probeer het opnieuw.");
  const tekst = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let json: unknown;
  try {
    json = JSON.parse(tekst);
  } catch {
    throw new AdviesFout("Het advies kon niet worden gelezen. Probeer het opnieuw.");
  }
  return { ...leesAdvies(json, taken, maandag), model: actief.model };
}
