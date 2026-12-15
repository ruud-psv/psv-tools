import { TEMPLATES, briefNaarMail, type Punt } from "@/lib/asana/brief";
import { builderPunten, mailUitOpzet, zonderFooterbeeld } from "@/lib/asana/mail";
import type { Template } from "@/lib/mail-builder/html";

import { alsTaak, type Briefing } from "./brief";

/**
 * Het voorbeeld in stap 3: dezelfde regels als de automaat (`briefNaarMail`)
 * en dezelfde HTML als de Mail Builder (`mailUitOpzet`), zodat de collega
 * ziet wat de automaat ervan gaat maken. Het concept in Maileon komt op het
 * template uit Maileon zelf; de opmaak kan daar iets anders zijn.
 */

export interface BriefingVoorbeeld {
  template: Template | null;
  templateLabel: string;
  /** Om te tonen (beelden en links zoals in de Mail Builder). */
  voorbeeld: string;
  /** Met Maileon-tokens: voor de deellink (`voorbeeldUitExport`). */
  html: string;
  onderwerp: string;
  previewTekst: string;
  /** Wat de automaat zou melden, zonder wat in de briefer niet speelt. */
  punten: Punt[];
}

/** Punten van de automaat die voor de briefer niet gelden. */
const NIET_IN_BRIEFER = [
  // De DMID maakt Asana later.
  /^Geen DMID gevonden/i,
  // De header kiest de collega in de briefer; zonder header komt er een eigen melding.
  /^Mail Builder: Headerbeeld:/i,
];

export function briefingVoorbeeld(b: Briefing, opties: { vandaag: string }): BriefingVoorbeeld {
  const uitkomst = briefNaarMail(alsTaak(b, { test: true }), { test: true, vandaag: opties.vandaag, uniek: "00000" });
  const leeg: BriefingVoorbeeld = {
    template: null,
    templateLabel: "",
    voorbeeld: "",
    html: "",
    onderwerp: uitkomst.onderwerp,
    previewTekst: uitkomst.velden.snippet,
    punten: uitkomst.punten,
  };
  if (!uitkomst.opzet) return leeg;

  const opzet = {
    ...uitkomst.opzet,
    ...(b.header && { heroPreviewUrl: b.header.url }),
  };
  const mail = mailUitOpzet(opzet);
  const punten = zonderFooterbeeld([...uitkomst.punten, ...builderPunten(mail.problemen)]).filter(
    (p) => !NIET_IN_BRIEFER.some((r) => r.test(p.tekst))
  );
  if (!b.header) punten.push({ soort: "let-op", tekst: "Geen header gekozen: de standaardheader van het template blijft staan." });

  return {
    template: opzet.template,
    templateLabel: TEMPLATES[opzet.template].label,
    voorbeeld: mail.voorbeeld,
    html: mail.html,
    onderwerp: uitkomst.onderwerp,
    previewTekst: uitkomst.velden.snippet,
    punten,
  };
}
