import type { Template } from "@/lib/mail-builder/html";

/**
 * De afzender van een mail uit Asana: de naam die de ontvanger ziet, het
 * e-mailadres waar hij vandaan komt en het adres waar antwoorden heen gaan
 * (in Maileon: "Sender alias", "Sender Email" en bij "Manual reply address"
 * een eigen e-mailadres). PSV Tools zet ze bij een nieuw concept, zodat
 * Digital Marketing dat niet elke keer met de hand hoeft te doen.
 *
 * Phoxy Club en FC PSV O12 en O16 (FANclub) volgen later; daar zet PSV Tools
 * nog niets en blijft wat Maileon standaard kiest.
 *
 * Puur: alleen een type-import, zodat de tests en de automaat hem delen.
 */

export interface Afzender {
  /** De naam van de afzender, zoals "PSV Kaartverkoop". */
  naam: string;
  /** Het adres waar de mail vandaan komt; het domein moet in Maileon bekend zijn. */
  email: string;
  /** Het adres waar antwoorden heen gaan. */
  antwoord: string;
}

/** Elke mail uit Asana komt van hetzelfde adres; alleen de naam en het antwoordadres verschillen. */
export const AFZENDER_EMAIL = "email@newsletter.psv.nl";

const PER_TEMPLATE: Partial<Record<Template, Omit<Afzender, "email">>> = {
  kaartverkoop: { naam: "PSV Kaartverkoop", antwoord: "kaartverkoop@psv.nl" },
  prematch: { naam: "PSV 1", antwoord: "fandesk@psv.nl" },
  prematchvrouwen: { naam: "PSV Vrouwen", antwoord: "fandesk@psv.nl" },
  fanstore: { naam: "PSV FANstore", antwoord: "fanstore@psv.nl" },
  business: { naam: "PSV Business", antwoord: "business@psv.nl" },
  partnerships: { naam: "PSV Partnerships", antwoord: "fandesk@psv.nl" },
  soccerschool: { naam: "PSV Soccer School", antwoord: "soccerschool@psv.nl" },
  tours: { naam: "PSV Tours", antwoord: "tours@psv.nl" },
  psvplay: { naam: "PSV Play", antwoord: "fandesk@psv.nl" },
  enquete: { naam: "PSV", antwoord: "fandesk@psv.nl" },
};

/** De afzender voor dit template, of `null` als PSV Tools hem (nog) niet zet. */
export function afzenderVoor(template: Template): Afzender | null {
  const a = PER_TEMPLATE[template];
  return a ? { ...a, email: AFZENDER_EMAIL } : null;
}

/** "PSV Kaartverkoop" (email@newsletter.psv.nl), antwoorden naar kaartverkoop@psv.nl. */
export function beschrijfAfzender(a: Afzender): string {
  return `"${a.naam}" (${a.email}), antwoorden naar ${a.antwoord}`;
}

/**
 * Wat er in de reactie in Asana over de afzender moet staan: niets als hij
 * gezet is (of het concept werd bijgewerkt), anders wat iemand in Maileon nog
 * moet doen.
 */
export function afzenderLetOp(
  label: string,
  afzender: Afzender | null,
  uitkomst: { nieuw: boolean; afzenderFout?: string }
): string[] {
  if (!uitkomst.nieuw) return [];
  if (!afzender) return [`PSV Tools zet de afzender voor ${label} nog niet: zet de naam, het e-mailadres en het antwoordadres zelf in Maileon.`];
  if (uitkomst.afzenderFout) {
    return [`De afzender staat nog niet goed in Maileon (${uitkomst.afzenderFout}). Zet hem zelf: ${beschrijfAfzender(afzender)}.`];
  }
  return [];
}
