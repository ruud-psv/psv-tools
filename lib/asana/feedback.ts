import { createHash } from "node:crypto";

import type { AsanaApi } from "./client";
import type { Aanpassing, BronTekst } from "./feedback-tekst";

/**
 * Feedback uit de Asana-subtaak "Feedback geven" verwerken in de tekst van
 * een mail. Claude (`feedback-claude.ts`) leest de tekst van de brief en de
 * feedback, en geeft wijzigingen terug (zoek-en-vervang per veld,
 * `feedback-tekst.ts`). Wat geen tekst is (beelden, opmaak, doelgroep), of
 * niet duidelijk, komt in `nietVerwerkt`: dat doet een collega. De automaat
 * (`automaat.ts`) bouwt de mail daarna opnieuw en werkt het concept in
 * Maileon bij. Dit bestand leest de feedback uit Asana.
 */

/** De subtaak waar collega's feedback geven op het concept. */
export const FEEDBACK_GEVEN = /feedback\s+geven/i;
/** De subtaak waar de nieuwe versie komt. */
export const FEEDBACK_VERWERKEN = /feedback\s+verwerken/i;

/** Eén stuk feedback: de beschrijving van de subtaak of een reactie erop. */
export interface FeedbackItem {
  /** De reactie (story-ID), of `notes-<hash>` voor de beschrijving: een nieuwe beschrijving is nieuwe feedback. */
  id: string;
  tekst: string;
  door?: string;
  op?: string;
}

export interface FeedbackVoorstel {
  aanpassingen: Aanpassing[];
  /** Feedback die niet in de tekst te verwerken is, als korte zin met wat er nog moet gebeuren. */
  nietVerwerkt: string[];
}

export type FeedbackVerwerker = (args: { bron: BronTekst; nieuw: FeedbackItem[]; eerder: FeedbackItem[] }) => Promise<FeedbackVoorstel>;

/** Claude kon de feedback niet verwerken (weigering, onleesbaar antwoord). Geen storing: opnieuw proberen helpt niet. */
export class FeedbackFout extends Error {}

/** Reacties van PSV Tools zelf zijn geen feedback. */
const EIGEN_REACTIE = /^\s*🤖\s*PSV Tools/;

function kortHash(tekst: string): string {
  return createHash("sha256").update(tekst).digest("hex").slice(0, 16);
}

/** De feedback in een subtaak: de beschrijving en de reacties, oudste eerst. */
export async function leesFeedback(api: AsanaApi, subtaakGid: string): Promise<FeedbackItem[]> {
  const [subtaak, reacties] = await Promise.all([api.taak(subtaakGid), api.reacties(subtaakGid)]);
  const items: FeedbackItem[] = [];
  const notes = subtaak.notes.replace(/\r\n?/g, "\n").trim();
  if (notes) items.push({ id: `notes-${kortHash(notes)}`, tekst: notes, door: "beschrijving van de subtaak" });
  for (const r of reacties) {
    const tekst = r.tekst.replace(/\r\n?/g, "\n").trim();
    if (!tekst || EIGEN_REACTIE.test(tekst)) continue;
    items.push({ id: r.gid, tekst, ...(r.door && { door: r.door }), ...(r.op && { op: r.op }) });
  }
  return items;
}
