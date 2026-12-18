/**
 * Het logboek van `/yves/paid-ads`: elke wijziging die via PSV Tools in het
 * advertentieaccount is gedaan: concepten uit de chat, doorgevoerde
 * voorstellen en aanbevelingen, en einddatums uit de planning. Ook wat mislukte, met de melding van Meta. Puur; de opslag
 * staat in `./opslag.ts`.
 */

/**
 * `chat`: een concept uit de chat; `voorstel`: een goedgekeurd voorstel uit de
 * chat; `aanbeveling`: uit de analyse; `planning`: een einddatum uit de planning.
 */
export type LogBron = "chat" | "voorstel" | "aanbeveling" | "planning";

export interface LogRegel {
  id: string;
  tijd: string;
  /** E-mailadres van wie het vroeg of op "Doorvoeren" klikte. */
  door: string;
  bron: LogBron;
  tool: string;
  /** Wat er gebeurde, in gewone taal. */
  wat: string;
  /** De invoer voor Meta, als JSON (ingekort). */
  invoer: string;
  gelukt: boolean;
  /** Wat Meta teruggaf (ingekort), bijvoorbeeld het nieuwe ID of de reden van een weigering. */
  melding: string;
}

const MAX_INVOER = 2_000;

const OMSCHRIJVING: Record<string, string> = {
  ads_create_campaign: "Conceptcampagne aanmaken",
  ads_create_ad_set: "Concept-advertentieset aanmaken",
  ads_create_ad: "Conceptadvertentie aanmaken",
  ads_update_entity: "Aanpassen",
  ads_activate_entity: "Live zetten",
};

/** Hoort deze tool in het logboek? Alleen wat aanmaakt of wijzigt. */
export function isWijziging(tool: string): boolean {
  return tool in OMSCHRIJVING;
}

export function invoerTekst(input: unknown): string {
  const json = JSON.stringify(input ?? {});
  return json.length > MAX_INVOER ? `${json.slice(0, MAX_INVOER)}…` : json;
}

/** "Conceptcampagne aanmaken: Museum december" — met de naam uit de invoer, als die er is. */
export function omschrijving(tool: string, input: unknown): string {
  const basis = OMSCHRIJVING[tool] ?? tool;
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const naam = typeof r.name === "string" ? r.name : typeof r.entity_id === "string" ? `item ${r.entity_id}` : "";
  return naam ? `${basis}: ${naam.slice(0, 200)}` : basis;
}

/** Een sleutel die op tijd sorteert: nieuwste eerst bij aflopend sorteren. */
export function tijdSleutel(tijd: string): string {
  return tijd.replace(/[:.]/g, "-");
}
