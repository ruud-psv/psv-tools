import Anthropic from "@anthropic-ai/sdk";

import type { KalenderTaak } from "@/lib/asana/kalender";
import { plusDagen, weekdag } from "@/lib/asana/kalender";
import { effortVoor, plek } from "@/lib/modellen/config";
import { modelVoor } from "@/lib/modellen/store";
import type { Vaardigheid } from "@/lib/assistent/vaardigheden";
import { STANDAARD_WERKWIJZE, type Doelgroep } from "./instellingen";
import type { Wedstrijd } from "./wedstrijden";

/**
 * Advies voor de contactdruk van één week. Claude leest per taak de titel en
 * de briefing, bepaalt of het direct contact is (een mail, push of pop-up),
 * welke doelgroepen hem krijgen en of de dag vastligt, en stelt voor welke
 * mails naar een andere dag kunnen. De werkwijze komt uit de vaardigheden
 * die aan het Asana-productiebord hangen (Beheer > Assistent), de doelgroepen
 * uit de instellingen van Contactdruk (`instellingen.ts`); het formaat van
 * het antwoord ligt hier vast.
 *
 * Alleen een voorstel: er gaat niets terug naar Asana.
 */

export interface MailAnalyse {
  gid: string;
  /** Komt op één moment bij de fan binnen (mail, push, pop-up). */
  direct: boolean;
  /** Namen uit de doelgroepen in de instellingen. */
  doelgroepen: string[];
  zekerheid: "hoog" | "middel" | "laag";
  vast: boolean;
  /** Waarom de dag vastligt, of waarom het geen direct contact is. */
  toelichting: string;
}

export interface Overlap {
  gids: string[];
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
  mails: MailAnalyse[];
  overlap: Overlap[];
  verschuivingen: Verschuiving[];
}

export class AdviesFout extends Error {}

const FORMAAT = `Antwoordformaat (vast, niet aanpasbaar in de vaardigheid):
- mails: precies één regel per taak, met het ID uit de invoer. direct = of het direct contact is. doelgroepen = namen uit de lijst hieronder, letterlijk; leeg als de taak geen direct contact is of naar een heel kleine groep gaat. zekerheid = hoog, middel of laag. vast = of de dag vastligt. toelichting = één korte zin: waarom de dag vastligt, waarom het geen direct contact is, of leeg.
- overlap: groepen van minstens twee taken die bij dezelfde fans dicht op elkaar vallen, met de doelgroep en een korte uitleg.
- verschuivingen: taak-ID, nieuwe dag (JJJJ-MM-DD, binnen de week) en een korte reden.
- samenvatting: twee of drie zinnen.
Gebruik alleen de ID's van de taken die je krijgt.`;

/**
 * De werkwijze uit de vaardigheden die aan het productiebord hangen (aan, met
 * koppeling "asana-productiebord"). Zijn er meer, dan na elkaar met hun naam
 * erboven. Geen enkele: de standaard uit de code.
 */
export function werkwijzeUit(vaardigheden: Pick<Vaardigheid, "naam" | "instructies">[]): string {
  if (vaardigheden.length === 0) return STANDAARD_WERKWIJZE;
  if (vaardigheden.length === 1) return vaardigheden[0].instructies;
  return vaardigheden.map((v) => `## ${v.naam}\n${v.instructies}`).join("\n\n");
}

function systeemPrompt(v: { werkwijze: string; doelgroepen: Doelgroep[] }): string {
  const groepen = v.doelgroepen.map((d) => `- ${d.naam}${d.uitleg ? `: ${d.uitleg}` : ""}`).join("\n");
  return `${v.werkwijze}\n\nDOELGROEPEN (kies alleen uit deze namen):\n${groepen}\n\n${FORMAAT}`;
}

function schema(doelgroepen: Doelgroep[]) {
  return {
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
          required: ["gid", "direct", "doelgroepen", "zekerheid", "vast", "toelichting"],
          properties: {
            gid: { type: "string" },
            direct: { type: "boolean" },
            doelgroepen: { type: "array", items: { type: "string", enum: doelgroepen.map((d) => d.naam) } },
            zekerheid: { type: "string", enum: ["hoog", "middel", "laag"] },
            vast: { type: "boolean" },
            toelichting: { type: "string" },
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
  };
}

const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

/** De week als tekst voor het model: de wedstrijden, en per taak ID, dag, titel, velden en briefing. */
export function weekTekst(taken: KalenderTaak[], wedstrijden: Wedstrijd[], maandag: string, vandaag: string): string {
  const regels = [`WEEK: maandag ${maandag} t/m zondag ${plusDagen(maandag, 6)}. Vandaag is het ${vandaag}.`, ""];
  regels.push("WEDSTRIJDEN DEZE WEEK:");
  if (wedstrijden.length) {
    for (const w of wedstrijden) regels.push(`- ${DAGEN[weekdag(w.dag)]} ${w.dag}${w.tijd ? ` ${w.tijd}` : ""}: ${w.naam} (${w.team}, ${w.thuis ? "thuis" : "uit"})`);
  } else {
    regels.push("- Geen wedstrijden bekend (uitwedstrijden zonder kaartverkoop via PSV ontbreken).");
  }
  regels.push("");
  for (const t of taken) {
    regels.push(`--- TAAK ${t.gid}`);
    regels.push(`Dag: ${DAGEN[weekdag(t.dag)]} ${t.dag}${t.tijd ? ` om ${t.tijd}` : ""}`);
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
 * taken, bekende doelgroepen, dagen in de week, geen verschuiving van een
 * vaste taak of van iets dat geen direct contact is.
 */
export function leesAdvies(json: unknown, taken: KalenderTaak[], maandag: string, doelgroepen: Doelgroep[]): Advies {
  const ruw = (json ?? {}) as Record<string, unknown>;
  const opGid = new Map(taken.map((t) => [t.gid, t]));
  const namen = new Set(doelgroepen.map((d) => d.naam));
  const zondag = plusDagen(maandag, 6);
  const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const lijst = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object") : []);

  const mails: MailAnalyse[] = [];
  for (const m of lijst(ruw.mails)) {
    const gid = str(m.gid);
    if (!opGid.has(gid) || mails.some((x) => x.gid === gid)) continue;
    const direct = m.direct !== false;
    const groepen = direct ? [...new Set((Array.isArray(m.doelgroepen) ? m.doelgroepen : []).map(str).filter((n) => namen.has(n)))] : [];
    const zekerheid = m.zekerheid === "hoog" || m.zekerheid === "middel" ? m.zekerheid : "laag";
    mails.push({ gid, direct, doelgroepen: groepen, zekerheid, vast: m.vast !== false, toelichting: str(m.toelichting) });
  }
  const opMail = new Map(mails.map((m) => [m.gid, m]));

  const overlap: Overlap[] = [];
  for (const o of lijst(ruw.overlap)) {
    const gids = [...new Set((Array.isArray(o.gids) ? o.gids : []).map(str).filter((g) => opGid.has(g)))];
    if (gids.length < 2) continue;
    overlap.push({ gids, doelgroep: str(o.doelgroep), uitleg: str(o.uitleg) });
  }

  const verschuivingen: Verschuiving[] = [];
  for (const v of lijst(ruw.verschuivingen)) {
    const gid = str(v.gid);
    const naar = str(v.naar);
    const taak = opGid.get(gid);
    const analyse = opMail.get(gid);
    if (!taak || !analyse || analyse.vast || !analyse.direct) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(naar) || naar < maandag || naar > zondag || naar === taak.dag) continue;
    if (verschuivingen.some((x) => x.gid === gid)) continue;
    verschuivingen.push({ gid, van: taak.dag, naar, reden: str(v.reden) });
  }

  return { samenvatting: str(ruw.samenvatting), mails, overlap, verschuivingen };
}

export interface AdviesInvoer {
  taken: KalenderTaak[];
  wedstrijden: Wedstrijd[];
  maandag: string;
  vandaag: string;
  /** De instructies uit de gekoppelde vaardigheden (`werkwijzeUit`). */
  werkwijze: string;
  /** De doelgroepen uit de instellingen van Contactdruk. */
  doelgroepen: Doelgroep[];
}

export async function vraagAdvies(args: AdviesInvoer & { client?: Anthropic; model?: string }): Promise<Advies> {
  const { taken, wedstrijden, maandag, vandaag, werkwijze, doelgroepen } = args;
  if (!taken.length) return { samenvatting: "Deze week staan er geen taken gepland.", mails: [], overlap: [], verschuivingen: [] };

  const client = args.client ?? new Anthropic();
  const actief = await modelVoor("contactdruk-advies");
  const message = await client.messages
    .stream({
      model: args.model ?? actief.model,
      max_tokens: 32000,
      system: [{ type: "text", text: systeemPrompt({ werkwijze, doelgroepen }), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: weekTekst(taken, wedstrijden, maandag, vandaag) }],
      output_config: {
        ...effortVoor(actief, plek("contactdruk-advies")),
        format: { type: "json_schema", schema: schema(doelgroepen) as unknown as Record<string, unknown> },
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
  return leesAdvies(json, taken, maandag, doelgroepen);
}
