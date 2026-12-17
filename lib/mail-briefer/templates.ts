import { TEMPLATES, templateUitMaileonNaam } from "@/lib/asana/brief";
import { TE_VULLEN, inMailBuilderMap } from "@/lib/maileon/template-naam";
import type { Template } from "@/lib/mail-builder/html";

/**
 * De templates in de Mail Briefer komen uit Maileon (Saved Templates), niet
 * uit de lijst van de Mail Builder. Puur: ook voor de pagina in de browser.
 */

/** Een template om uit te kiezen: de naam in Maileon, met de soort (de regels die de automaat volgt). */
export interface TemplateKeuze {
  naam: string;
  template: Template;
  /** Een variant van de soort met een eigen template in Maileon ("Kaartverkoop Vrouwen"). */
  variant: boolean;
}

/**
 * De templates uit Maileon die de automaat kan vullen: uit de nieuwe editor,
 * in de map "Templates - Mail Builder" onder Saved Templates, met een naam
 * die bij een soort hoort (`templateUitMaileonNaam`). Wat in die map staat
 * maar niet te vullen is, komt in `overig` (om te melden).
 */
export function templateKeuzes(templates: { naam: string; map: string; editor: string; id?: string }[]): { keuzes: TemplateKeuze[]; overig: string[] } {
  const keuzes: TemplateKeuze[] = [];
  const overig: string[] = [];
  const gezien = new Set<string>();
  for (const t of templates) {
    if (t.editor !== "cms2" || !t.id || !inMailBuilderMap(t)) continue;
    const naam = t.naam.replace(/\s+/g, " ").trim();
    if (!naam || gezien.has(naam.toLowerCase())) continue;
    gezien.add(naam.toLowerCase());
    const soort = templateUitMaileonNaam(naam);
    if (soort) keuzes.push({ naam, ...soort });
    else overig.push(naam);
  }
  keuzes.sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
  return { keuzes, overig: overig.sort((a, b) => a.localeCompare(b, "nl")) };
}

/** Als Maileon niet antwoordt: de soorten die de automaat in Maileon kan vullen, met hun eigen naam. */
export const RESERVE_TEMPLATES: TemplateKeuze[] = [...TE_VULLEN].map((template) => ({
  naam: TEMPLATES[template].label,
  template,
  variant: false,
}));

/** De keuze die past bij een soort: het template zelf vóór een variant. */
export function keuzeVoorSoort(keuzes: TemplateKeuze[], soort: Template | null | undefined): TemplateKeuze | undefined {
  if (!soort) return undefined;
  return keuzes.find((k) => k.template === soort && !k.variant) ?? keuzes.find((k) => k.template === soort);
}

