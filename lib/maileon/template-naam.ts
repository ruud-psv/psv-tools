/**
 * Namen van templates in Maileon, zonder serverafhankelijkheden: ook voor de
 * pagina in de browser. Zie `templates.ts`.
 */

/**
 * PSV Tools gebruikt alleen de templates uit deze map in Maileon. De map
 * wordt herkend aan de letters en cijfers, zonder hoofdletters, spaties,
 * streepjes of schuine strepen: "Templates - Mail Builder" en
 * "Templates/Mail Builder" tellen allebei.
 */
export const MAIL_BUILDER_MAP = "Templates - Mail Builder";

export function letters(tekst: string): string {
  return tekst.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function inMailBuilderMap(template: { map: string }): boolean {
  return letters(template.map) === letters(MAIL_BUILDER_MAP);
}

/**
 * De naam zonder "TEMPLATE -" of "PSV" vooraan, als letters: zo hoort
 * "TEMPLATE - Kaartverkoop" in Maileon bij "PSV Kaartverkoop" in de Mail
 * Builder, en "TEMPLATE - FANstore" bij "PSV FANstore".
 */
export function templateKern(naam: string): string {
  return letters(naam.replace(/^\s*template\b\s*[-–:]?\s*/i, "").replace(/^\s*psv\s+/i, ""));
}

/** Het template in Maileon (nieuwe editor) dat hoort bij een template van de Mail Builder, op naam. */
export function zoekTemplate<T extends { naam: string; editor: string; id?: string }>(templates: T[], mailBuilderLabel: string): T | undefined {
  const kern = templateKern(mailBuilderLabel);
  return kern ? templates.find((t) => t.editor === "cms2" && !!t.id && templateKern(t.naam) === kern) : undefined;
}
