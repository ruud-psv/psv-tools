import { generateEmailHTML, makeInitialState, newBlock, newPrematchBlock, type MailBuilderState } from "@/lib/mail-builder/html";
import { mailProblemen } from "@/lib/mail-builder/validate";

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
  const { prematchBlocks, ...rest } = opzet;
  const state: MailBuilderState = {
    ...makeInitialState(opzet.template),
    ...rest,
    blocks: opzet.blocks.map((b) => newBlock(b)),
    ...(prematchBlocks && { prematchBlocks: prematchBlocks.map((b) => newPrematchBlock(b)) }),
  };
  return {
    state,
    html: generateEmailHTML(state, true),
    voorbeeld: generateEmailHTML(state, false),
    problemen: mailProblemen(state),
  };
}

/** Beelden komen niet uit de brief: een ontbrekend beeld is een "let op", geen blokkade. */
const BEELD = /afbeelding ontbreekt|alt-tekst ontbreekt|footerbeeld/i;

/** De controle van de Mail Builder als punten: beelden "let op", de rest "nodig". */
export function builderPunten(problemen: string[]): Punt[] {
  return problemen.map((tekst) =>
    BEELD.test(tekst)
      ? { soort: "let-op", tekst: `Mail Builder: ${tekst} (beelden gaan nog niet automatisch mee)` }
      : { soort: "nodig", tekst: `Mail Builder: ${tekst}` }
  );
}
