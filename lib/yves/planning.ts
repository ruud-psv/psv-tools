import type { MetaAdPlanning, MetaAdSetPlanning } from "@/lib/paid-ads/connectors/meta";

import { controleerToolArgumenten } from "./analyse";

/**
 * De planning op `/yves/paid-ads`: advertenties op een vast moment uitzetten
 * (bijvoorbeeld als een vakantie begint) of live zetten. Meta kent geen start-
 * of einddatum per advertentie (alleen per advertentieset), dus PSV Tools
 * onthoudt het moment en voert het dan zelf uit: de cron
 * `/api/yves/paid-ads/planning/uitvoeren` kijkt elke vijf minuten. Een
 * tijdelijk budget per advertentieset staat in `./tijdelijk-budget.ts`.
 *
 * Live zetten is de enige plek waar PSV Tools iets aanzet, op verzoek van het
 * Paid Team (17 december 2026). Daarom smal: alleen advertenties (nooit een
 * advertentieset of campagne), alleen wat iemand zelf aanvinkte en
 * bevestigde, en alleen als de advertentie op dat moment nog uit staat, niet
 * is afgekeurd en zijn advertentieset aan staat (`magLiveZetten`).
 *
 * Puur; de opslag staat in `./opslag.ts`, ophalen en uitvoeren in
 * `app/api/yves/paid-ads/planning`.
 */

export const TIJDZONE = "Europe/Amsterdam";

/** Zo ver vooruit mag een moment hoogstens liggen. */
const MAX_VOORUIT_MS = 366 * 86_400_000;
/** Zo ver vooruit moet een moment minstens liggen. */
const MIN_VOORUIT_MS = 10 * 60_000;
/** Zo lang blijft iets dat mislukte zichtbaar op de pagina, en zo lang blijft alles bewaard. */
const ZICHTBAAR_MS = 7 * 86_400_000;
const BEWAARD_MS = 60 * 86_400_000;
/** Zoveel advertenties mogen in één keer worden ingepland. */
export const MAX_PER_KEER = 50;

export type UitzetStatus = "gepland" | "uitgezet" | "aangezet" | "mislukt" | "geannuleerd";

/** Wat er op het moment gebeurt: uitzetten (pauzeren) of live zetten. */
export type PlanActie = "uit" | "aan";

/** Na zoveel mislukte pogingen om live te zetten geeft de cron het op. */
export const MAX_POGINGEN = 3;

/** Eén advertentie die op een vast moment uit of aan gaat. */
export interface GeplandeUitzet {
  id: string;
  advertentieId: string;
  advertentie: string;
  advertentiesetId: string;
  advertentieset: string;
  campagneId: string;
  campagne: string;
  /** Uitzetten of live zetten; zonder (oudere planning) is het uitzetten. */
  actie?: PlanActie;
  /** Wanneer, zoals Meta het schrijft: "2026-12-24T18:00:00+0100". */
  op: string;
  /** Mislukte pogingen om live te zetten; na `MAX_POGINGEN` geeft hij het op. */
  pogingen?: number;
  /** Wie het inplande (of het laatst verzette). */
  door: string;
  gemaakt: string;
  status: UitzetStatus;
  /** Wanneer het is uitgevoerd of geannuleerd. */
  afgehandeld?: string;
  /** Wat Meta teruggaf, of waarom het niet doorging. */
  melding?: string;
  /** Wie annuleerde. */
  geannuleerdDoor?: string;
}

/** Een advertentie zoals de planning hem toont en inplant. */
export interface PlanningAdvertentie {
  id: string;
  naam: string;
  /** Staat hij nu aan? Anders staat hij zelf uit (gepauzeerd). */
  aan: boolean;
  advertentiesetId: string;
  advertentieset: string;
  campagneId: string;
  campagne: string;
}

/** Een advertentieset die aan staat, met zijn advertenties die aan of zelf uit staan. */
export interface PlanningSet {
  id: string;
  naam: string;
  campagne: string;
  campagneId: string;
  /** Einddatum van de advertentieset zelf, als die er is. */
  eind: string | null;
  /** Het eigen dagbudget in centen; `null` bij een looptijdbudget of een budget op de campagne. */
  dagbudget: number | null;
  /** Het eigen looptijdbudget in centen; `null` bij een dagbudget of een budget op de campagne. */
  looptijdbudget: number | null;
  /** Waar het budget staat; een tijdelijk budget kan bij "dag" en "looptijd", niet op de campagne. */
  budgetSoort: "dag" | "looptijd" | "campagne";
  advertenties: PlanningAdvertentie[];
}

export function actieVan(g: Pick<GeplandeUitzet, "actie">): PlanActie {
  return g.actie ?? "uit";
}

/**
 * Is de advertentieset afgelopen: zijn einddatum, of die van zijn campagne,
 * ligt in het verleden? Meta laat zo'n set op "aan" staan, maar hij levert
 * niets meer.
 */
export function isAfgelopen(set: { end_time?: string; campaign?: { stop_time?: string } } | undefined, nu: Date): boolean {
  if (!set) return false;
  return [set.end_time, set.campaign?.stop_time].some((t) => {
    const ms = tijdstip(t);
    return ms !== null && ms <= nu.getTime();
  });
}

/** Meta schrijft "+0100"; `Date.parse` wil "+01:00". */
export function tijdstip(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isFinite(t) ? t : null;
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
 * Een datum en tijd in Nederlandse tijd als tijdstip:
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

/** Mag er op dit moment iets worden ingepland? `null` als het mag, anders de reden. */
export function controleerMoment(op: string, nu: Date): string | null {
  const t = tijdstip(op);
  if (t === null) return "Dit is geen geldig tijdstip.";
  if (t < nu.getTime() + MIN_VOORUIT_MS) return "Kies een moment dat minstens tien minuten vanaf nu ligt.";
  if (t > nu.getTime() + MAX_VOORUIT_MS) return "Kies een moment binnen een jaar.";
  return null;
}

/**
 * De advertentiesets met hun advertenties die aan staan of zelf uit staan
 * (gepauzeerd, niet afgekeurd of gearchiveerd). Advertentiesets zonder zulke
 * advertenties, en die afgelopen zijn (`isAfgelopen`), vallen weg. Wat aan
 * staat eerst.
 */
export function planningOverzicht(sets: MetaAdSetPlanning[], ads: MetaAdPlanning[], nu: Date): PlanningSet[] {
  const perSet = new Map<string, MetaAdPlanning[]>();
  for (const ad of ads) {
    if (!ad.adset_id) continue;
    perSet.set(ad.adset_id, [...(perSet.get(ad.adset_id) ?? []), ad]);
  }
  return sets
    .filter((s) => !isAfgelopen(s, nu))
    .map((s): PlanningSet => {
      const basis = {
        advertentiesetId: s.id,
        advertentieset: s.name ?? s.id,
        campagneId: s.campaign?.id ?? "",
        campagne: s.campaign?.name ?? "",
      };
      return {
        id: s.id,
        naam: basis.advertentieset,
        campagne: basis.campagne,
        campagneId: basis.campagneId,
        eind: s.end_time ?? null,
        dagbudget: Number(s.daily_budget) > 0 ? Number(s.daily_budget) : null,
        looptijdbudget: !(Number(s.daily_budget) > 0) && Number(s.lifetime_budget) > 0 ? Number(s.lifetime_budget) : null,
        budgetSoort: Number(s.daily_budget) > 0 ? "dag" : Number(s.lifetime_budget) > 0 ? "looptijd" : "campagne",
        advertenties: (perSet.get(s.id) ?? [])
          .filter((ad) => ad.effective_status === "ACTIVE" || ad.effective_status === "PAUSED")
          .map((ad) => ({ id: ad.id, naam: ad.name ?? ad.id, aan: ad.effective_status === "ACTIVE", ...basis }))
          .sort((a, b) => Number(b.aan) - Number(a.aan) || a.naam.localeCompare(b.naam, "nl")),
      };
    })
    .filter((s) => s.advertenties.length > 0)
    .sort((a, b) => a.campagne.localeCompare(b.campagne, "nl") || a.naam.localeCompare(b.naam, "nl"));
}

/** Stand bij Meta van een advertentie en zijn advertentieset, voor `magLiveZetten` en `magUitzetten`. */
export interface AdStand {
  status?: string;
  effective_status?: string;
  end_time?: string;
  campaign?: { stop_time?: string };
}

/**
 * Mag deze advertentie op een moment live? Alleen als hij zelf uit staat
 * (gepauzeerd, niet afgekeurd, gearchiveerd of verwijderd) en zijn
 * advertentieset aan staat en niet is afgelopen. `null` als het mag, anders
 * de reden.
 */
export function magLiveZetten(ad: AdStand | undefined, set: AdStand | undefined, nu: Date): string | null {
  if (!ad) return "de advertentie staat niet (meer) in het account";
  if (ad.status === "ACTIVE") return "de advertentie staat al aan";
  if (ad.status !== "PAUSED" || ad.effective_status !== "PAUSED") return "de advertentie is afgekeurd, gearchiveerd of verwijderd";
  if (!set || set.effective_status !== "ACTIVE") return "de advertentieset staat uit";
  if (isAfgelopen(set, nu)) return "de advertentieset is afgelopen";
  return null;
}

/**
 * Mag deze advertentie op `op` uit? Als hij nu aan staat, of als hij vóór dat
 * moment live gaat volgens de planning. `null` als het mag, anders de reden.
 */
export function magUitzetten(ad: AdStand | undefined, adId: string, op: string, items: GeplandeUitzet[]): string | null {
  if (!ad) return "de advertentie staat niet (meer) in het account";
  if (ad.effective_status === "ACTIVE") return null;
  const t = tijdstip(op) ?? 0;
  const gaatLive = items.some(
    (g) => g.advertentieId === adId && g.status === "gepland" && actieVan(g) === "aan" && (tijdstip(g.op) ?? Infinity) < t
  );
  return gaatLive ? null : "de advertentie staat niet aan en gaat er niet eerder live";
}

/**
 * Plant de advertenties in. Had een advertentie al een moment voor dezelfde
 * actie, dan komt het nieuwe ervoor in de plaats. Een advertentie kan zo een
 * moment hebben om live te gaan en een om weer uit te gaan.
 */
export function plan(
  items: GeplandeUitzet[],
  advertenties: Omit<PlanningAdvertentie, "aan">[],
  op: string,
  door: string,
  nu: Date,
  nieuwId: () => string,
  actie: PlanActie = "uit"
): GeplandeUitzet[] {
  const uit = [...items];
  for (const ad of advertenties) {
    const bestaand = uit.findIndex((g) => g.advertentieId === ad.id && g.status === "gepland" && actieVan(g) === actie);
    const basis = {
      advertentieId: ad.id,
      advertentie: ad.naam,
      advertentiesetId: ad.advertentiesetId,
      advertentieset: ad.advertentieset,
      campagneId: ad.campagneId,
      campagne: ad.campagne,
      actie,
      op,
      door,
      gemaakt: nu.toISOString(),
    };
    if (bestaand >= 0) uit[bestaand] = { ...uit[bestaand], ...basis };
    else uit.push({ id: nieuwId(), ...basis, status: "gepland" });
  }
  return opschonen(uit, nu);
}

/** Annuleert een planning die nog niet is uitgevoerd. `null` als dat niet (meer) kan. */
export function annuleer(items: GeplandeUitzet[], id: string, door: string, nu: Date): GeplandeUitzet[] | null {
  const i = items.findIndex((g) => g.id === id);
  if (i < 0 || items[i].status !== "gepland") return null;
  const uit = [...items];
  uit[i] = { ...uit[i], status: "geannuleerd", afgehandeld: nu.toISOString(), geannuleerdDoor: door };
  return uit;
}

/** Wat nu aan de beurt is: ingepland en het moment is voorbij. Oudste eerst. */
export function teDoen(items: GeplandeUitzet[], nu: Date): GeplandeUitzet[] {
  return items
    .filter((g) => g.status === "gepland" && (tijdstip(g.op) ?? Infinity) <= nu.getTime())
    .sort((a, b) => (tijdstip(a.op) ?? 0) - (tijdstip(b.op) ?? 0));
}

/**
 * Zet de uitkomst van één uitvoering in de lijst, als hij nog gepland stond.
 * `fout` is iets dat de volgende ronde kan lukken (Meta niet bereikbaar): dan
 * blijft hij gepland, tot `MAX_POGINGEN`; daarna is hij mislukt.
 */
export function afgehandeld(
  items: GeplandeUitzet[],
  id: string,
  uitkomst: { status: "uitgezet" | "aangezet" | "mislukt" | "fout"; melding: string },
  nu: Date
): GeplandeUitzet[] {
  return items.map((g): GeplandeUitzet => {
    if (g.id !== id || g.status !== "gepland") return g;
    if (uitkomst.status !== "fout") return { ...g, status: uitkomst.status, melding: uitkomst.melding, afgehandeld: nu.toISOString() };
    const pogingen = (g.pogingen ?? 0) + 1;
    return pogingen < MAX_POGINGEN
      ? { ...g, melding: uitkomst.melding, pogingen }
      : { ...g, status: "mislukt", melding: uitkomst.melding, pogingen, afgehandeld: nu.toISOString() };
  });
}

/** Houdt wat nog gepland staat, en wat korter dan 60 dagen geleden is afgehandeld. */
export function opschonen(items: GeplandeUitzet[], nu: Date): GeplandeUitzet[] {
  return items.filter(
    (g) => g.status === "gepland" || nu.getTime() - (Date.parse(g.afgehandeld ?? g.gemaakt) || 0) < BEWAARD_MS
  );
}

/**
 * Voor de pagina: wat gepland staat (eerstvolgende eerst), en wat de
 * afgelopen week mislukte (nieuwste eerst), zodat niemand dat mist. Wat wel
 * lukte, staat in het logboek.
 */
export function zichtbaar(items: GeplandeUitzet[], nu: Date): { gepland: GeplandeUitzet[]; mislukt: GeplandeUitzet[] } {
  return {
    gepland: items.filter((g) => g.status === "gepland").sort((a, b) => (tijdstip(a.op) ?? 0) - (tijdstip(b.op) ?? 0)),
    mislukt: items
      .filter((g) => g.status === "mislukt" && nu.getTime() - (Date.parse(g.afgehandeld ?? g.gemaakt) || 0) < ZICHTBAAR_MS)
      .sort((a, b) => (b.afgehandeld ?? "").localeCompare(a.afgehandeld ?? "")),
  };
}

/**
 * De argumenten voor `ads_update_entity` om een advertentie te pauzeren, langs
 * de harde grens van de knop (`controleerToolArgumenten`). Vraagt het schema
 * van Meta om `fields` als tekst, dan als JSON-tekst.
 */
export function pauzeArgumenten(
  id: string,
  schema: Record<string, unknown> | null
): { ok: true; argumenten: Record<string, unknown> } | { ok: false; reden: string } {
  const velden = { status: "PAUSED" };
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

/** "24 dec 18:00", in Nederlandse tijd: voor de lijsten. */
export function tijdLijst(ms: number): string {
  const datum = new Date(ms).toLocaleDateString("nl-NL", { day: "numeric", month: "short", timeZone: TIJDZONE });
  const tijd = new Date(ms).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: TIJDZONE });
  return `${datum} ${tijd}`;
}

/** "vandaag 18:00", "morgen 09:00" of "24 dec 18:00"; `binnenkort` als het binnen 48 uur is. */
export function momentTekst(op: string | null, nu: Date): { tekst: string; binnenkort: boolean } {
  const t = tijdstip(op);
  if (t === null) return { tekst: "", binnenkort: false };
  const dagen = Math.round((Date.parse(dag(t)) - Date.parse(dag(nu.getTime()))) / 86_400_000);
  const uur = new Date(t).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: TIJDZONE });
  const tekst = t > nu.getTime() && dagen === 0 ? `vandaag ${uur}` : t > nu.getTime() && dagen === 1 ? `morgen ${uur}` : tijdLijst(t);
  return { tekst, binnenkort: t > nu.getTime() && t - nu.getTime() < 48 * 3_600_000 };
}

/**
 * De argumenten voor `ads_activate_entity` voor precies één advertentie, op
 * basis van het schema van Meta: het ID-veld krijgt het advertentie-ID, een
 * veld voor het soort krijgt "ad", een veld voor het account het account.
 * Vraagt Meta verplicht om iets anders, dan niet: PSV Tools vult niets in dat
 * het niet kent (zoals publiceren). Dit is de enige weg waarlangs PSV Tools
 * iets aanzet.
 */
export function aanzetArgumenten(
  adId: string,
  schema: Record<string, unknown> | null,
  account: string
): { ok: true; argumenten: Record<string, unknown> } | { ok: false; reden: string } {
  if (!/^\d{5,30}$/.test(adId)) return { ok: false, reden: "geen geldig advertentie-ID" };
  if (!schema) return { ok: true, argumenten: { entity_id: adId } };
  const props = (schema.properties ?? {}) as Record<string, { enum?: unknown[]; type?: unknown } | undefined>;
  const verplicht = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  const args: Record<string, unknown> = {};
  const idVeld = Object.keys(props).find((k) => /^(entity_id|id|ad_id|object_id)$/.test(k));
  if (!idVeld) return { ok: false, reden: "Meta noemt geen veld voor het ID" };
  args[idVeld] = adId;
  for (const k of Object.keys(props)) {
    if (k === idVeld) continue;
    const p = props[k];
    if (/^(entity_type|type|level|object_type)$/.test(k)) {
      const waarde = Array.isArray(p?.enum) ? p.enum.find((w) => typeof w === "string" && /^ads?$/i.test(w)) : "ad";
      if (waarde === undefined) return { ok: false, reden: `Meta kent bij "${k}" geen advertentie` };
      args[k] = waarde;
    } else if (/^(ad_account_id|account_id)$/.test(k)) {
      args[k] = account;
    } else if (verplicht.includes(k)) {
      return { ok: false, reden: `Meta vraagt om "${k}"; dat vult PSV Tools niet in` };
    }
  }
  return { ok: true, argumenten: args };
}
