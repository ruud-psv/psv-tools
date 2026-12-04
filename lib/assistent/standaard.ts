import { STANDAARD_WERKWIJZE } from "@/lib/contactdruk/instellingen";
import type { Vaardigheid } from "./vaardigheden";

/**
 * Vaardigheden die er vanaf het begin in staan, zodat een tool met een
 * koppeling meteen iets heeft om te volgen en je in Beheer kunt zien (en
 * aanpassen) wat hij doet. Elke staat één keer in de lijst: daarna is het een
 * gewone vaardigheid. Verwijder je hem, dan komt hij niet terug (de lijst
 * onthoudt welke er al zijn neergezet); de tool valt dan terug op zijn
 * standaard in de code.
 *
 * Puur: de store voegt ze toe (`vaardigheden-store.ts`).
 */

export const CONTACTDRUK_ADVIES_ID = "contactdruk-advies";

export function standaardVaardigheden(oudeContactdrukWerkwijze?: string | null): Vaardigheid[] {
  return [
    {
      id: CONTACTDRUK_ADVIES_ID,
      naam: "Contactdruk-advies",
      wanneer: "Mails uit het productiebord van één week verdelen: per mail de doelgroep, overlap en verschuivingen.",
      instructies: oudeContactdrukWerkwijze?.trim() || STANDAARD_WERKWIJZE,
      aan: true,
      assistent: "nee",
      koppeling: "asana-productiebord",
      paginas: [],
    },
  ];
}

export const STANDAARD_IDS = standaardVaardigheden().map((v) => v.id);

/**
 * De lijst aangevuld met de standaardvaardigheden die er nog nooit in hebben
 * gestaan. Een standaard met een id dat al bestaat, wordt niet toegevoegd.
 */
export function metStandaard(lijst: Vaardigheid[], neergezet: readonly string[], standaard: Vaardigheid[]): Vaardigheid[] {
  const nieuw = standaard.filter((s) => !neergezet.includes(s.id) && !lijst.some((v) => v.id === s.id));
  return nieuw.length ? [...lijst, ...nieuw].sort((a, b) => a.naam.localeCompare(b.naam, "nl")) : lijst;
}
