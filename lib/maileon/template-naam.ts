import type { Template } from "@/lib/mail-builder/html";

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

/**
 * De templates van de Mail Builder waarvan PSV Tools een template uit Maileon
 * kan vullen: aanhef, tekst, knoppen, titels en afsluiting. Pre-match (blokken
 * met beeld), PSV Play (video's), Enquête en Phoxy (knopafbeelding) hebben een
 * eigen opbouw; die blijven uit de Mail Builder komen, ook als er een template
 * met die naam in de map staat.
 */
export const TE_VULLEN: ReadonlySet<Template> = new Set<Template>([
  "kaartverkoop",
  "fanstore",
  "business",
  "partnerships",
  "soccerschool",
  "tours",
  "fcpsvo12",
  "fcpsvo16",
]);

/**
 * Het template in Maileon voor een brief: eerst de variant die de brief
 * noemt ("Kaartverkoop Vrouwen"), dan het template zelf ("PSV Kaartverkoop").
 * `variantOntbreekt`: de brief noemde een variant die niet in Maileon staat.
 */
export function kiesMaileonTemplate<T extends { naam: string; editor: string; id?: string }>(
  templates: T[],
  brief: { template: Template; label: string; templateNaam?: string }
): { template?: T; variantOntbreekt?: string } {
  if (!TE_VULLEN.has(brief.template)) return {};
  const variant = brief.templateNaam ? zoekTemplate(templates, brief.templateNaam) : undefined;
  if (variant) return { template: variant };
  const template = zoekTemplate(templates, brief.label);
  return { ...(template && { template }), ...(brief.templateNaam && { variantOntbreekt: brief.templateNaam }) };
}
