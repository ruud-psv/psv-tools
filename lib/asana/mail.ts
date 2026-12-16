import { generateEmailHTML, makeInitialState, newBlock, newPrematchBlock, newPsvPlayItem, type MailBuilderState } from "@/lib/mail-builder/html";
import { mailProblemen } from "@/lib/mail-builder/validate";

import { NAAMGEVING } from "./beelden";
import type { MailOpzet, Punt } from "./brief";

/**
 * Van de opzet uit een content brief naar de mail zelf, met de generator van
 * de Mail Builder. Gedeeld door de pagina (in de browser) en de automaat (op
 * de server), zodat ze precies dezelfde mail maken.
 */
export function mailUitOpzet(opzet: MailOpzet): {
  state: MailBuilderState;
  /** De HTML voor Maileon, met Maileon-tokens. */
  html: string;
  /** De HTML zoals de Mail Builder hem toont. */
  voorbeeld: string;
  /** Wat de Mail Builder zelf zou weigeren bij Download. */
  problemen: string[];
} {
  // `copyBlokken` en `templateNaam` zijn voor een template uit Maileon, niet voor de Mail Builder.
  const { prematchBlocks, psvplayVideoBeelden, copyBlokken: _voorMaileon, templateNaam: _naamInMaileon, ...rest } = opzet;
  const basis = makeInitialState(opzet.template);
  const state: MailBuilderState = {
    ...basis,
    ...rest,
    blocks: opzet.blocks.map((b) => newBlock(b)),
    ...(prematchBlocks && { prematchBlocks: prematchBlocks.map((b) => newPrematchBlock(b)) }),
  };
  // Video-items van PSV Play: een beeld uit de bijlagen vervangt dat van het item; meer beelden geven meer items.
  if (psvplayVideoBeelden?.some(Boolean)) {
    const aantal = Math.max(basis.psvplayItems.length, psvplayVideoBeelden.length);
    state.psvplayItems = Array.from({ length: aantal }, (_, i) => {
      const item = basis.psvplayItems[i] ?? newPsvPlayItem({ imageAlt: `PSV Play video ${i + 1}` });
      const beeld = psvplayVideoBeelden[i];
      return beeld ? { ...item, imagePreviewUrl: beeld } : item;
    });
  }
  return {
    state,
    html: generateEmailHTML(state, true),
    voorbeeld: generateEmailHTML(state, false),
    problemen: mailProblemen(state),
  };
}

/** Beelden komen niet uit de brief: een ontbrekend beeld is een "let op", geen blokkade. */
const BEELD = /afbeelding ontbreekt|alt-tekst ontbreekt|footerbeeld/i;

/** Het footerbeeld zit in een template uit Maileon zelf: die melding van de Mail Builder geldt dan niet. */
export function zonderFooterbeeld(punten: Punt[]): Punt[] {
  return punten.filter((p) => !/^Mail Builder: Footerbeeld/i.test(p.tekst));
}

/** Een knop zonder link: die meldt de brief al als "let op" (`brief.ts`); de knop komt er toch in. */
const KNOP_ZONDER_LINK = /knop: link ontbreekt$/i;

/** De controle van de Mail Builder als punten: beelden "let op", de rest "nodig". */
export function builderPunten(problemen: string[]): Punt[] {
  return problemen.filter((tekst) => !KNOP_ZONDER_LINK.test(tekst)).map((tekst) =>
    BEELD.test(tekst)
      ? { soort: "let-op", tekst: `Mail Builder: ${tekst}. Voeg het beeld toe als bijlage (${NAAMGEVING}), of zet het in Maileon.` }
      : { soort: "nodig", tekst: `Mail Builder: ${tekst}` }
  );
}
