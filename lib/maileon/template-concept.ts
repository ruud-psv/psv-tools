import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { TEMPLATES, type MailOpzet } from "@/lib/asana/brief";

import { ConceptFout, type MaileonConceptApi, type SchoneInvoer } from "./concept";
import { TemplateVorm, inhoudUitOpzet, vulTemplate } from "./template-vullen";
import { TE_VULLEN, kiesMaileonTemplate } from "./template-naam";
import { mailBuilderTemplates, type MaileonTemplate, type MaileonTemplatesApi } from "./templates";

/**
 * Een concept op een template uit Maileon, gevuld met de content brief. Het
 * template staat in de map "Templates - Mail Builder" en heet zoals het
 * template van de brief: "TEMPLATE - Kaartverkoop" voor PSV Kaartverkoop, en
 * "TEMPLATE - Kaartverkoop Vrouwen" als de brief die variant noemt. Is er
 * geen, of is het een template dat PSV Tools niet kan vullen (`TE_VULLEN`),
 * dan blijft het bij de HTML van de Mail Builder.
 *
 * Werkwijze (nieuwe editor van Maileon):
 * 1. de inhoud van het template ophalen als zip (`index.html` met markup en
 *    `resources/` met de beelden);
 * 2. `index.html` vullen (`template-vullen.ts`);
 * 3. een mailing in de nieuwe editor aanmaken en de gevulde zip uploaden
 *    (`PUT /mailings/{id}/cms2/contents`). Het concept blijft zo te bewerken
 *    in de editor van Maileon.
 *
 * Voor `zetConcept` gedraagt dit zich als elke andere client: de "HTML" is
 * hier de `index.html` met markup, en de hash om aanpassingen in Maileon te
 * herkennen komt van de `index.html` die Maileon na het uploaden teruggeeft.
 */

/* ---------- Zip ---------- */

export interface ZipInhoud {
  index: string;
  /** De overige bestanden (de beelden in `resources/`), ongewijzigd. */
  bestanden: Record<string, Uint8Array>;
}

export function leesZip(zip: Uint8Array): ZipInhoud {
  let alles: Record<string, Uint8Array>;
  try {
    alles = unzipSync(zip);
  } catch {
    throw new ConceptFout("Maileon gaf geen leesbare zip van het template.", 502, "invoer");
  }
  const naam = Object.keys(alles).find((n) => /(^|\/)index\.html?$/i.test(n));
  if (!naam) throw new ConceptFout("In de zip van het template staat geen index.html.", 502, "invoer");
  const bestanden: Record<string, Uint8Array> = {};
  for (const [n, data] of Object.entries(alles)) {
    if (n !== naam && !n.endsWith("/")) bestanden[n] = data;
  }
  return { index: strFromU8(alles[naam]), bestanden };
}

export function maakZip(index: string, bestanden: Record<string, Uint8Array>): Uint8Array {
  return zipSync({ "index.html": strToU8(index), ...bestanden }, { level: 6 });
}

/* ---------- Client ---------- */

/**
 * Een client voor `zetConcept` die een concept in de nieuwe editor zet: de
 * HTML is de gevulde `index.html`, met de beelden van het template erbij.
 */
export function cms2ConceptApi(
  basis: MaileonConceptApi,
  templates: MaileonTemplatesApi,
  bestanden: Record<string, Uint8Array>
): MaileonConceptApi {
  return {
    ...basis,
    maakAan: (naam, onderwerp) => templates.maakAan(naam, onderwerp, "cms2"),
    zetHtml: (id, html) => templates.zetInhoud(id, maakZip(html, bestanden)),
    leesHtml: async (id) => leesZip(await templates.leesInhoud(id)).index,
  };
}

/* ---------- Concept uit de brief ---------- */

export interface TemplateConcept {
  api: MaileonConceptApi;
  invoer: SchoneInvoer;
  template: MaileonTemplate;
  /** Wat de brief vroeg maar het template niet kon. */
  letOp: string[];
}

/**
 * Het template in Maileon dat bij de brief hoort, gevuld, met de client om het
 * te zetten. `null` als er voor dit template geen staat in de map: dan de
 * HTML van de Mail Builder. Een template dat PSV Tools niet kan vullen geeft
 * een `ConceptFout` (een reactie in Asana, geen storing).
 *
 * `templates` is het account waar het template staat (het PSV-account), `doel`
 * het account waar de mailing in komt (`concept-account.ts`); zonder `doel`
 * hetzelfde account. `basis` hoort bij `doel`.
 */
export async function templateConcept(
  templates: MaileonTemplatesApi,
  basis: MaileonConceptApi,
  opzet: MailOpzet,
  gegevens: SchoneInvoer,
  doel: MaileonTemplatesApi = templates
): Promise<TemplateConcept | null> {
  const brief = { template: opzet.template, label: TEMPLATES[opzet.template].label, templateNaam: opzet.templateNaam };
  // Een template dat PSV Tools niet kan vullen: niet eens de lijst ophalen.
  if (!TE_VULLEN.has(opzet.template)) return null;
  const letOp: string[] = [];
  const inMap = mailBuilderTemplates(await templates.lijst("cms2")).templates;
  const keuze = kiesMaileonTemplate(inMap, brief);
  const template = keuze.template;
  if (!template?.id) return null;
  if (keuze.variantOntbreekt) {
    letOp.push(`Geen template "${keuze.variantOntbreekt}" in Maileon; de mail staat op ${template.naam}. Controleer de opmaak.`);
  }

  const { index, bestanden } = leesZip(await templates.templateZip(template.id));
  let gevuld: ReturnType<typeof vulTemplate>;
  try {
    gevuld = vulTemplate(index, inhoudUitOpzet(opzet));
  } catch (err) {
    if (err instanceof TemplateVorm) throw new ConceptFout(`Template "${template.naam}" in Maileon: ${err.message}`, 422, "invoer");
    throw err;
  }
  return {
    api: cms2ConceptApi(basis, doel, bestanden),
    invoer: { ...gegevens, html: gevuld.html },
    template,
    letOp: [...letOp, ...gevuld.letOp],
  };
}
