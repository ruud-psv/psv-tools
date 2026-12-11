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
 * De woorden van een naam, zonder "TEMPLATE" en "PSV", gesorteerd: zo hoort
 * "TEMPLATE - Kaartverkoop" in Maileon bij "PSV Kaartverkoop" in de Mail
 * Builder, en "TEMPLATE - Pre-match - PSV 1" bij "PSV 1 Pre-match". Een woord
 * meer telt wel: "Kaartverkoop Vrouwen" is een ander template.
 */
export function templateKern(naam: string): string {
  const woorden = naam
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && w !== "template" && w !== "psv");
  return [...new Set(woorden)].sort().join(" ");
}

/** Het template in Maileon (nieuwe editor) dat hoort bij een template van de Mail Builder, op naam. */
export function zoekTemplate<T extends { naam: string; editor: string; id?: string }>(templates: T[], mailBuilderLabel: string): T | undefined {
  const kern = templateKern(mailBuilderLabel);
  return kern ? templates.find((t) => t.editor === "cms2" && !!t.id && templateKern(t.naam) === kern) : undefined;
}

/**
 * De templates van de Mail Builder waarvan PSV Tools een template uit Maileon
 * kan vullen: aanhef, tekst, knoppen, titels en afsluiting, en bij Pre-match
 * blokken met beeld (`template-vullen.ts`). PSV Play (video's), Enquête en
 * Phoxy (knopafbeelding) hebben een eigen opbouw; die blijven uit de Mail
 * Builder komen, ook als er een template met die naam in de map staat.
 */
export const TE_VULLEN: ReadonlySet<Template> = new Set<Template>([
  "kaartverkoop",
  "prematch",
  "prematchvrouwen",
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
