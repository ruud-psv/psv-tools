import { BewarenFout, voorbeeldUitExport, zetConcept, type ConceptUitkomst, type MaileonConceptApi, type SchoneInvoer } from "./concept";
import { conceptSleutel, getConcept, nieuwVoorbeeldId, saveConcept, saveVoorbeeld } from "./concept-opslag";
import type { MaileonAccountId } from "./accounts";

/**
 * Concept in Maileon zetten, het voorbeeld ophalen en bewaren, en het concept
 * onthouden. Gedeeld door de knop op `/marnix/maileon-concept` en de automaat
 * voor het Asana-testproject. Fouten: `ConceptFout` en `MaileonFout` van
 * `zetConcept`, en `BewarenFout` als Maileon het concept al heeft maar PSV
 * Tools het niet kon bewaren.
 */

export interface GezetConcept extends ConceptUitkomst {
  naam: string;
  /** Pad van de voorbeeldlink, zoals `/share/mail/<id>`. */
  voorbeeldPad: string;
  voorbeeldBron: "maileon" | "export";
  bijgewerkt: string;
}

export function voorbeeldPad(voorbeeldId: string): string {
  return `/share/mail/${voorbeeldId}`;
}

/**
 * `opties.sleutel`: waaronder het concept wordt onthouden. Standaard de DMID
 * (of de naam); voor mails uit Asana de taak (`asanaSleutel`).
 * `opties.editor`: `cms2` voor een concept op een template uit Maileon (zie
 * `template-concept.ts`). Een eerder concept van de andere soort wordt niet
 * bijgewerkt: dan komt er een nieuw.
 * `opties.account`: het Maileon-account waar `api` bij hoort (standaard PSV).
 * Staat het eerdere concept in een ander account, dan komt er ook een nieuw:
 * het mailing-ID hoort bij dat andere account.
 */
export async function zetConceptMetVoorbeeld(
  api: MaileonConceptApi,
  invoer: SchoneInvoer,
  door: string,
  opties: { sleutel?: string; editor?: "cms2"; account?: MaileonAccountId } = {}
): Promise<GezetConcept> {
  const sleutel = opties.sleutel ?? conceptSleutel(invoer.dmid, invoer.naam);
  const bestaand = await getConcept(sleutel).catch(() => null);
  const account = opties.account ?? "psv";
  const zelfdeSoort = bestaand?.editor === opties.editor && (bestaand?.account ?? "psv") === account;
  const eerder = invoer.nieuw || !zelfdeSoort ? null : bestaand;

  const uitkomst = await zetConcept(api, invoer, eerder ? { mailingId: eerder.mailingId, hash: eerder.hash } : undefined);

  // Het voorbeeld van Maileon zelf, met een algemeen contact; lukt dat niet,
  // dan een voorbeeld uit de export.
  let maileonHtml: string | null = null;
  try {
    maileonHtml = await api.leesVoorbeeld(uitkomst.mailingId);
  } catch (err) {
    console.warn(`[maileon/concept] geen voorbeeld van Maileon voor ${uitkomst.mailingId}:`, err instanceof Error ? err.message : err);
  }
  const voorbeeldBron = maileonHtml ? "maileon" : "export";
  // De HTML van een template uit Maileon is markup, geen mail: dan alleen een verwijzing.
  const html =
    maileonHtml ??
    (opties.editor === "cms2"
      ? `<!DOCTYPE html><html lang="nl"><body style="font-family:sans-serif;padding:24px;"><p>Maileon gaf geen voorbeeld van deze mail. Bekijk mailing ${uitkomst.mailingId} in Maileon.</p></body></html>`
      : voorbeeldUitExport(invoer.html, invoer.onderwerp, invoer.previewTekst));

  const nu = new Date().toISOString();
  // Dezelfde link voor dezelfde mail, ook bij een nieuw concept: zo blijft een link in Asana werken.
  const voorbeeldId = bestaand?.voorbeeldId ?? nieuwVoorbeeldId();
  try {
    await saveVoorbeeld({ id: voorbeeldId, html, bron: voorbeeldBron, mailingId: uitkomst.mailingId, bijgewerkt: nu });
    await saveConcept({
      sleutel,
      naam: invoer.naam,
      ...(invoer.dmid && { dmid: invoer.dmid }),
      mailingId: uitkomst.mailingId,
      hash: uitkomst.hash,
      voorbeeldId,
      aangemaakt: bestaand && !uitkomst.nieuw ? bestaand.aangemaakt : nu,
      bijgewerkt: nu,
      door,
      ...(opties.editor && { editor: opties.editor }),
      ...(account !== "psv" && { account }),
    });
  } catch (err) {
    console.error("[maileon/concept] bewaren mislukt:", err instanceof Error ? err.message : err);
    throw new BewarenFout(uitkomst.mailingId);
  }
  return { ...uitkomst, naam: invoer.naam, voorbeeldPad: voorbeeldPad(voorbeeldId), voorbeeldBron, bijgewerkt: nu };
}
