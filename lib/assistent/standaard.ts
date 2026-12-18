import { STANDAARD_CONCEPT_CONTROLE, STANDAARD_FEEDBACK_WERKWIJZE } from "@/lib/asana/mail-vaardigheden";
import { STANDAARD_WERKWIJZE } from "@/lib/contactdruk/instellingen";
import { STANDAARD_OPTIMALISATIE } from "@/lib/yves/optimalisatie-standaard";
import type { Vaardigheid } from "./vaardigheden";

/**
 * Vaardigheden die er vanaf het begin in staan, zodat een tool met een
 * koppeling meteen iets heeft om te volgen en je in Beheer kunt zien (en
 * aanpassen) wat hij doet. Elke staat één keer in de lijst: daarna is het een
 * gewone vaardigheid. Verwijder je hem, dan komt hij niet terug (de lijst
 * onthoudt welke er al zijn neergezet); de tool valt dan terug op zijn
 * standaard in de code, of slaat de stap over (de controle van mailconcepten).
 *
 * Puur: de store voegt ze toe (`vaardigheden-store.ts`).
 */

export const CONTACTDRUK_ADVIES_ID = "contactdruk-advies";
export const MAIL_CONCEPT_ID = "mail-concept-maken";
export const MAIL_FEEDBACK_ID = "mail-feedback-verwerken";
export const PAID_ADS_OPTIMALISATIE_ID = "paid-ads-optimaliseren";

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
    {
      id: MAIL_CONCEPT_ID,
      naam: "Mail concept maken",
      wanneer: "Een nieuw mailconcept uit een Asana-brief naast die brief leggen: wat ontbreekt, wat afwijkt en wat niet klopt.",
      instructies: STANDAARD_CONCEPT_CONTROLE,
      aan: true,
      assistent: "nee",
      koppeling: "mail-concept",
      paginas: [],
    },
    {
      id: MAIL_FEEDBACK_ID,
      naam: "Mail feedback verwerken",
      wanneer: 'Feedback uit de Asana-subtaak "Feedback geven" omzetten in wijzigingen in de tekst van een mailconcept.',
      instructies: STANDAARD_FEEDBACK_WERKWIJZE,
      aan: true,
      assistent: "nee",
      koppeling: "mail-feedback",
      paginas: [],
    },
    {
      id: PAID_ADS_OPTIMALISATIE_ID,
      naam: "Paid Ads optimaliseren",
      wanneer:
        "Advertentiesets in Meta beoordelen en optimaliseren: CPA tegen het doel en de benchmark van dezelfde exploitatie, opschalen, afbouwen, testen.",
      instructies: STANDAARD_OPTIMALISATIE,
      aan: true,
      assistent: "nee",
      koppeling: "paid-ads-optimalisatie",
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
