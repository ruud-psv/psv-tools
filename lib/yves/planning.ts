import type { MetaAdSetInstellingen, MetaAdSetPlanning } from "@/lib/paid-ads/connectors/meta";

import { budgetVan, type Budget } from "./advertentiesets";
import { controleerToolArgumenten } from "./analyse";

/**
 * De planning op `/yves/paid-ads`: welke advertentiesets aan staan en wanneer
 * ze stoppen, en een einddatum instellen voor één of meer tegelijk. Meta zet
 * een advertentieset op zijn einddatum zelf uit; daar is PSV Tools niet meer
 * bij nodig. Weer aanzetten na een vakantie doet de gebruiker zelf in Ads
 * Manager: deze pagina zet nooit iets aan. Daarom ook geen nieuwe einddatum
 * voor een advertentieset die al is afgelopen: die zou weer gaan lopen.
 *
 * Puur; ophalen en doorvoeren staan in `app/api/yves/paid-ads/planning`.
 */

export const TIJDZONE = "Europe/Amsterdam";

/** Zo ver vooruit mag een einddatum hoogstens liggen. */
const MAX_VOORUIT_MS = 366 * 86_400_000;
/** Zo ver vooruit moet een einddatum minstens liggen, zodat Meta hem nog op tijd verwerkt. */
const MIN_VOORUIT_MS = 15 * 60_000;

export interface PlanningRegel {
  id: string;
  naam: string;
  campagne: string;
  campagneId: string;
  /** Zoals Meta het schrijft: "2026-12-01T10:00:00+0100". */
  start: string | null;
  eind: string | null;
  budget: Budget | null;
}

/** Meta schrijft "+0100"; `Date.parse` wil "+01:00". */
export function tijdstip(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isFinite(t) ? t : null;
}

/** Is de advertentieset al afgelopen (einddatum voorbij)? */
export function isAfgelopen(eind: string | null, nu: Date): boolean {
  const t = tijdstip(eind);
  return t !== null && t <= nu.getTime();
}

/**
 * De advertentiesets die aan staan, in de volgorde waarin je ze wilt zien:
 * eerst die binnenkort stoppen, dan die zonder einddatum, en wat al afgelopen
 * is onderaan.
 */
export function planningRegels(lijst: MetaAdSetPlanning[], nu: Date): PlanningRegel[] {
  const regels = lijst.map((s): PlanningRegel => {
    const campagneId = s.campaign?.id ?? "";
    return {
      id: s.id,
      naam: s.name ?? s.id,
      campagne: s.campaign?.name ?? "",
      campagneId,
      start: s.start_time ?? null,
      eind: s.end_time ?? null,
      budget: budgetVan(s, s.id, campagneId),
    };
  });
  const groep = (r: PlanningRegel) => (r.eind === null ? 1 : isAfgelopen(r.eind, nu) ? 2 : 0);
  return regels.sort(
    (a, b) =>
      groep(a) - groep(b) ||
      (tijdstip(a.eind) ?? 0) - (tijdstip(b.eind) ?? 0) ||
      a.campagne.localeCompare(b.campagne, "nl") ||
      a.naam.localeCompare(b.naam, "nl")
  );
}

function offsetMinuten(ms: number): number {
  const naam =
    new Intl.DateTimeFormat("en-US", { timeZone: TIJDZONE, timeZoneName: "longOffset" })
      .formatToParts(new Date(ms))
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(naam);
  if (!m) return 0;
  const min = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -min : min;
}

const twee = (n: number) => String(n).padStart(2, "0");

/**
 * Een datum en tijd in Nederlandse tijd als tijdstip voor Meta:
 * ("2026-12-24", "18:00") → "2026-12-24T18:00:00+0100". `null` als het geen
 * bestaand tijdstip is, zoals 02:30 op de nacht dat de zomertijd ingaat.
 */
export function amsterdamTijdstip(datum: string, tijd: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum);
  const t = /^(\d{2}):(\d{2})$/.exec(tijd);
  if (!d || !t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  const alsUtc = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  const controle = new Date(alsUtc);
  if (controle.getUTCMonth() !== Number(d[2]) - 1 || controle.getUTCDate() !== Number(d[3])) return null;

  const offset = offsetMinuten(alsUtc - offsetMinuten(alsUtc) * 60_000);
  if (offsetMinuten(alsUtc - offset * 60_000) !== offset) return null;
  const abs = Math.abs(offset);
  return `${datum}T${tijd}:00${offset < 0 ? "-" : "+"}${twee(Math.floor(abs / 60))}${twee(abs % 60)}`;
}

/**
 * Mag deze advertentieset deze einddatum krijgen? `null` als het mag, anders
 * de reden in gewone taal. Dit is de grens van de knop, op de server.
 */
export function controleerEinde(eind: string, inst: MetaAdSetInstellingen, nu: Date): string | null {
  if (inst.effective_status !== "ACTIVE") return "Deze advertentieset staat niet aan. De planning past alleen aan wat loopt.";
  if (isAfgelopen(inst.end_time ?? null, nu)) {
    return "Deze advertentieset is al afgelopen. Een nieuwe einddatum zou hem weer laten lopen; dat doe je zelf in Ads Manager.";
  }
  const t = tijdstip(eind);
  if (t === null) return "Dit is geen geldig tijdstip.";
  if (t < nu.getTime() + MIN_VOORUIT_MS) return "Kies een tijdstip dat minstens een kwartier vanaf nu ligt.";
  if (t > nu.getTime() + MAX_VOORUIT_MS) return "Kies een tijdstip binnen een jaar.";
  const start = tijdstip(inst.start_time);
  if (start !== null && t <= start) return "De einddatum moet na de start van de advertentieset liggen.";
  return null;
}

/**
 * De argumenten voor `ads_update_entity`, langs de harde grens van de knop
 * (`controleerToolArgumenten`). Meta wil `fields` als object; vraagt het
 * schema om tekst, dan als JSON-tekst.
 */
export function eindArgumenten(
  id: string,
  eind: string,
  schema: Record<string, unknown> | null
): { ok: true; argumenten: Record<string, unknown> } | { ok: false; reden: string } {
  const velden = { end_time: eind };
  const props = (schema?.properties ?? {}) as Record<string, { type?: unknown } | undefined>;
  const args = { entity_id: id, fields: props.fields?.type === "string" ? JSON.stringify(velden) : velden };
  return controleerToolArgumenten(JSON.stringify(args));
}

function dag(ms: number): string {
  // en-CA schrijft JJJJ-MM-DD.
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: TIJDZONE });
}

/** "24 december 18:00", in Nederlandse tijd. */
export function tijdKort(ms: number): string {
  const datum = new Date(ms).toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: TIJDZONE });
  const tijd = new Date(ms).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: TIJDZONE });
  return `${datum} ${tijd}`;
}

export type EindToon = "geen" | "later" | "binnenkort" | "afgelopen";

/** De einddatum zoals de lijst hem toont: "24 december 18:00", met hoe lang nog. */
export function eindTekst(eind: string | null, nu: Date): { tekst: string; nog: string | null; toon: EindToon } {
  const t = tijdstip(eind);
  if (t === null) return { tekst: "Geen einddatum", nog: null, toon: "geen" };
  if (t <= nu.getTime()) return { tekst: tijdKort(t), nog: "afgelopen", toon: "afgelopen" };
  const dagen = Math.round((Date.parse(dag(t)) - Date.parse(dag(nu.getTime()))) / 86_400_000);
  const nog = dagen === 0 ? "vandaag" : dagen === 1 ? "morgen" : `over ${dagen} dagen`;
  return { tekst: tijdKort(t), nog, toon: t - nu.getTime() < 48 * 3_600_000 ? "binnenkort" : "later" };
}

/** Wat er verandert: "Einddatum 31 december 23:59 → 24 december 18:00". */
export function wijzigingTekst(huidig: string | null, nieuw: string): string {
  const oud = tijdstip(huidig);
  const t = tijdstip(nieuw);
  const naar = t === null ? nieuw : tijdKort(t);
  return oud === null ? `Einddatum → ${naar}` : `Einddatum ${tijdKort(oud)} → ${naar}`;
}
