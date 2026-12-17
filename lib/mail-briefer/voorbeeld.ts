import { TEMPLATES, briefNaarMail, type Punt } from "@/lib/asana/brief";
import { builderPunten, mailUitOpzet, zonderFooterbeeld } from "@/lib/asana/mail";
import type { Template } from "@/lib/mail-builder/html";

import { MAX_BLOKKEN, alsTaak, type Briefing } from "./brief";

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
  /**
   * Pre-match: de blokken zoals de automaat ze uit de tekst haalt, met het
   * beeld in het voorbeeld (eigen beeld of een grijs vlak). Andere templates: leeg.
   */
  blokken: { titel: string; src: string }[];
}

/** Een grijs vlak met "Beeld blok N", zodat de collega ziet waar een eigen beeld komt (en erop kan klikken). */
export function blokPlaatshouder(n: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600"><rect width="1200" height="600" fill="#eeeeee"/><text x="600" y="300" font-family="Arial, sans-serif" font-size="44" fill="#333333" text-anchor="middle" dominant-baseline="middle">Beeld blok ${n}</text><text x="600" y="370" font-family="Arial, sans-serif" font-size="28" fill="#333333" text-anchor="middle">Klik om een eigen beeld te kiezen</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Punten van de automaat die voor de briefer niet gelden. */
const NIET_IN_BRIEFER = [
  // De DMID maakt Asana later.
  /^Geen DMID gevonden/i,
  // De header kiest de collega in de briefer; zonder header komt er een eigen melding.
  /^Mail Builder: Headerbeeld:/i,
  // Idem de beelden van de blokken bij Pre-match.
  /^Mail Builder: Blok \d+ \(content\): afbeelding ontbreekt/i,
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
    blokken: [],
  };
  if (!uitkomst.opzet) return leeg;

  const blokken = (uitkomst.opzet.prematchBlocks ?? []).map((blok, i) => ({
    ...blok,
    imageUrl: b.blokBeelden[i]?.url || blokPlaatshouder(i + 1),
  }));
  const opzet = {
    ...uitkomst.opzet,
    ...(b.header && { heroPreviewUrl: b.header.url }),
    ...(uitkomst.opzet.prematchBlocks && { prematchBlocks: blokken }),
  };
  const mail = mailUitOpzet(opzet);
  const punten = zonderFooterbeeld([...uitkomst.punten, ...builderPunten(mail.problemen)]).filter(
    (p) => !NIET_IN_BRIEFER.some((r) => r.test(p.tekst))
  );
  if (!b.header) punten.push({ soort: "let-op", tekst: "Geen header gekozen: de standaardheader van het template blijft staan." });
  const zonderBeeld = blokken.map((_, i) => i + 1).filter((n) => !b.blokBeelden[n - 1]);
  if (zonderBeeld.length) {
    punten.push({
      soort: "let-op",
      tekst: `${zonderBeeld.length === 1 ? `Blok ${zonderBeeld[0]} heeft` : `Blok ${zonderBeeld.join(", ").replace(/, (\d+)$/, " en $1")} hebben`} nog geen eigen beeld: in Maileon blijft daar het voorbeeldbeeld van het template staan.`,
    });
  }
  if (blokken.length > MAX_BLOKKEN) {
    punten.push({ soort: "let-op", tekst: `Een eigen beeld kan bij de eerste ${MAX_BLOKKEN} blokken; de rest houdt het voorbeeldbeeld.` });
  }

  return {
    template: opzet.template,
    templateLabel: TEMPLATES[opzet.template].label,
    voorbeeld: mail.voorbeeld,
    html: mail.html,
    onderwerp: uitkomst.onderwerp,
    previewTekst: uitkomst.velden.snippet,
    punten,
    blokken: blokken.map((blok) => ({ titel: blok.titel, src: blok.imageUrl })),
  };
}
