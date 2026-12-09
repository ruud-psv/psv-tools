import { cdataXml, controleerGegevens, leesId, type Gegevens, type MaileonBytes, type MaileonVraag } from "./concept";
import { MaileonFout, blokken, inhoud } from "./rapport";
import { inMailBuilderMap } from "./template-naam";

export { MAIL_BUILDER_MAP, inMailBuilderMap, templateKern, zoekTemplate } from "./template-naam";

/**
 * Templates uit de mediatheek van Maileon: de lijst ophalen en een nieuw
 * concept maken op een template. Hoort bij de testpagina
 * `/marnix/maileon-concept`; zie `docs/maileon-concept.md`.
 *
 * Maileon heeft twee editors, elk met eigen templates, en een mailing hoort
 * bij één editor (`editorVersion` bij het aanmaken):
 *
 * - **Nieuwe editor (CMS2).** `GET /media/templates` geeft per template een
 *   id, naam, pad (`/default folder/Naam`), datum en tags. Een template
 *   zetten: `PUT /mailings/{id}/cms2/contents?templatePath=default folder/Naam`
 *   (het pad zonder de eerste schuine streep).
 * - **Oude editor (CMS1).** `GET /media/templates/mailings` geeft naam, pad
 *   (`Map/Naam`) en datum. Een template zetten: `PUT /mailings/{id}/template`
 *   met `<templateid>Map/Naam</templateid>`.
 *
 * Een template zetten zet de inhoud van de mailing terug naar het template.
 * Daarom zet PSV Tools het onderwerp en de preview-tekst daarna nog een keer.
 *
 * Net als `concept.ts`: deze module kan niet versturen, niet inplannen en
 * geen doelgroep kiezen; een test bewaakt dat. Bestaande mailings past hij
 * niet aan: er komt altijd een nieuw concept.
 */

export type Editor = "cms2" | "cms1";

export const EDITOR_NAAM: Record<Editor, string> = {
  cms2: "nieuwe editor",
  cms1: "oude editor",
};

export interface MaileonTemplate {
  /** Het ID in de mediatheek (alleen de nieuwe editor), voor het ophalen van de inhoud. */
  id?: string;
  naam: string;
  /** Het pad zoals Maileon het geeft, met map en naam. Hiermee zet je het template. */
  pad: string;
  /** De map zonder de naam, zoals "default folder" of "Black Friday"; leeg als het template niet in een map staat. */
  map: string;
  editor: Editor;
  /** ISO-datum, als Maileon er een gaf. */
  aangemaakt?: string;
  tags?: string[];
}

/* ---------- De lijst lezen ---------- */

const STUURTEKENS = /[\u0000-\u001f\u007f-\u009f]/;
export const MAX_PAD = 500;

/** "2019-11-25T11:11:23+0100" (zonder dubbele punt in de tijdzone) als ISO-datum. */
function isoDatum(waarde: unknown): string | undefined {
  if (typeof waarde !== "string" || !waarde.trim()) return undefined;
  const tijd = Date.parse(waarde.trim().replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isFinite(tijd) ? new Date(tijd).toISOString() : undefined;
}

/** De map uit een pad: alles vóór de naam, zonder schuine strepen aan de randen. */
export function mapVan(pad: string): string {
  const delen = pad.split("/").filter(Boolean);
  return delen.slice(0, -1).join("/");
}

interface RuweRij {
  id?: unknown;
  name?: unknown;
  path?: unknown;
  created?: unknown;
  tags?: unknown;
}

/**
 * De templates uit het antwoord van Maileon: JSON (een lijst, zoals in de
 * documentatie) of XML (`<mailing_templates><mailing_template>`). Rijen
 * zonder bruikbaar pad vallen weg. Gesorteerd op map en dan op naam.
 */
export function leesTemplates(tekst: string, editor: Editor): MaileonTemplate[] {
  const kaal = tekst.trim();
  if (!kaal) return [];

  let rijen: RuweRij[];
  if (kaal.startsWith("<")) {
    rijen = blokken(kaal, "mailing_template").map((blok) => ({
      name: inhoud(blok, "name"),
      path: inhoud(blok, "path"),
      created: inhoud(blok, "created"),
    }));
  } else {
    let json: unknown;
    try {
      json = JSON.parse(kaal);
    } catch {
      throw new MaileonFout("Maileon gaf een lijst met templates die PSV Tools niet kan lezen.", 502);
    }
    const lijst = Array.isArray(json)
      ? json
      : Array.isArray((json as { mailing_templates?: unknown })?.mailing_templates)
        ? (json as { mailing_templates: unknown[] }).mailing_templates
        : [];
    rijen = lijst.filter((r): r is RuweRij => !!r && typeof r === "object");
  }

  const templates: MaileonTemplate[] = [];
  for (const rij of rijen) {
    const pad = typeof rij.path === "string" ? rij.path.trim() : "";
    if (!pad || pad.length > MAX_PAD || STUURTEKENS.test(pad)) continue;
    const naam = (typeof rij.name === "string" && rij.name.trim()) || pad.split("/").filter(Boolean).pop() || pad;
    const aangemaakt = isoDatum(rij.created);
    const tags = Array.isArray(rij.tags) ? rij.tags.filter((t): t is string => typeof t === "string" && !!t.trim()) : [];
    const id = typeof rij.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(rij.id) ? rij.id : undefined;
    templates.push({
      ...(id && { id }),
      naam,
      pad,
      map: mapVan(pad),
      editor,
      ...(aangemaakt && { aangemaakt }),
      ...(tags.length > 0 && { tags }),
    });
  }
  return templates.sort((a, b) => a.map.localeCompare(b.map, "nl") || a.naam.localeCompare(b.naam, "nl"));
}

/* ---------- De map voor PSV Tools ---------- */

/**
 * Alleen de templates uit de map voor PSV Tools. Staat daar niets, dan ook
 * de mappen die er wel zijn, zodat de pagina kan laten zien waar het misgaat.
 */
export function mailBuilderTemplates(templates: MaileonTemplate[]): { templates: MaileonTemplate[]; andereMappen: string[] } {
  const inMap = templates.filter(inMailBuilderMap);
  if (inMap.length > 0) return { templates: inMap, andereMappen: [] };
  const mappen = [...new Set(templates.map((t) => t.map || "(zonder map)"))].sort((a, b) => a.localeCompare(b, "nl"));
  return { templates: [], andereMappen: mappen };
}

/* ---------- De client ---------- */

export interface MaileonTemplatesApi {
  lijst(editor: Editor): Promise<MaileonTemplate[]>;
  /** Een nieuwe, gewone mailing voor de editor van het template. */
  maakAan(naam: string, onderwerp: string, editor: Editor): Promise<number>;
  zetTemplate(id: number, template: Pick<MaileonTemplate, "pad" | "editor">): Promise<void>;
  zetOnderwerp(id: number, onderwerp: string): Promise<void>;
  zetPreviewTekst(id: number, tekst: string): Promise<void>;
  /** De inhoud van een template (nieuwe editor) als zip, met Maileon-markup. */
  templateZip(templateId: string): Promise<Uint8Array>;
  /** De inhoud van een mailing (nieuwe editor) vervangen door een zip: `index.html` en `resources/`. */
  zetInhoud(id: number, zip: Uint8Array): Promise<void>;
  /** De inhoud van een mailing (nieuwe editor) als zip, met Maileon-markup. */
  leesInhoud(id: number): Promise<Uint8Array>;
}

const LIJST_PAD: Record<Editor, string> = {
  cms2: "/media/templates",
  cms1: "/media/templates/mailings",
};

const JSON_ACCEPT = "application/vnd.maileon.api+json, application/json";

export function maileonTemplatesApi(vraag: MaileonVraag, bytes?: MaileonBytes): MaileonTemplatesApi {
  const haal = (pad: string, params: Record<string, string>) => {
    if (!bytes) throw new Error("Geen client voor bestanden van Maileon.");
    return bytes(pad, params);
  };
  return {
    async lijst(editor) {
      return leesTemplates(await vraag("GET", LIJST_PAD[editor], { accept: JSON_ACCEPT }), editor);
    },
    async maakAan(naam, onderwerp, editor) {
      const antwoord = await vraag("POST", "/mailings", {
        params: { name: naam, subject: onderwerp, type: "regular", editorVersion: editor === "cms2" ? "2" : "1" },
      });
      const id = leesId(antwoord);
      if (!id) throw new MaileonFout(`Maileon gaf geen ID van de mailing terug (${antwoord.slice(0, 100)}).`, 502);
      return id;
    },
    async zetTemplate(id, template) {
      if (template.editor === "cms2") {
        // Het pad zonder de eerste schuine streep: "default folder/Naam".
        await vraag("PUT", `/mailings/${id}/cms2/contents`, { params: { templatePath: template.pad.replace(/^\/+/, "") } });
      } else {
        await vraag("PUT", `/mailings/${id}/template`, { body: cdataXml("templateid", template.pad) });
      }
    },
    async zetOnderwerp(id, onderwerp) {
      await vraag("POST", `/mailings/${id}/contents/subject`, { body: cdataXml("subject", onderwerp) });
    },
    async zetPreviewTekst(id, tekst) {
      await vraag("POST", `/mailings/${id}/contents/previewtext`, { body: cdataXml("previewtext", tekst) });
    },
    async templateZip(templateId) {
      return haal(`/media/templates/${encodeURIComponent(templateId)}/content`, { removeTemplateLanguageMarkup: "false" });
    },
    async zetInhoud(id, zip) {
      await vraag("PUT", `/mailings/${id}/cms2/contents`, {
        body: JSON.stringify({ content: Buffer.from(zip).toString("base64") }),
        type: "application/json; charset=utf-8",
        accept: "application/json, */*",
      });
    },
    async leesInhoud(id) {
      return haal(`/mailings/${id}/cms2/contents`, { removeTemplateLanguageMarkup: "false" });
    },
  };
}

/**
 * De templates van beide editors. Lukt één lijst niet (bijvoorbeeld omdat het
 * account die editor niet heeft), dan staat dat in `fouten` en komen de
 * templates van de andere. Lukken beide niet, dan de fout van de eerste.
 */
export async function alleTemplates(api: MaileonTemplatesApi): Promise<{ templates: MaileonTemplate[]; fouten: string[] }> {
  const editors: Editor[] = ["cms2", "cms1"];
  const uitkomsten = await Promise.allSettled(editors.map((e) => api.lijst(e)));
  const templates: MaileonTemplate[] = [];
  const fouten: string[] = [];
  uitkomsten.forEach((u, i) => {
    if (u.status === "fulfilled") {
      templates.push(...u.value);
      return;
    }
    const err = u.reason;
    const melding = err instanceof MaileonFout ? `Maileon gaf een fout (${err.status}): ${err.message}` : "Maileon is niet bereikbaar.";
    fouten.push(`Templates van de ${EDITOR_NAAM[editors[i]]}: ${melding}`);
  });
  if (uitkomsten.every((u) => u.status === "rejected")) throw (uitkomsten[0] as PromiseRejectedResult).reason;
  return { templates, fouten };
}

/* ---------- Concept op een template ---------- */

export interface TemplateConceptInvoer extends Gegevens {
  template: Pick<MaileonTemplate, "pad" | "editor">;
}

/** Controleert wat de pagina meestuurt voor een concept op een template. */
export function controleerTemplateInvoer(body: unknown): TemplateConceptInvoer | { fout: string } {
  if (!body || typeof body !== "object") return { fout: "Ongeldige invoer." };
  const b = body as Record<string, unknown>;

  const t = b.template as Record<string, unknown> | undefined;
  const pad = typeof t?.pad === "string" ? t.pad.trim() : "";
  if (!pad) return { fout: "Kies eerst een template uit Maileon." };
  if (pad.length > MAX_PAD || STUURTEKENS.test(pad)) return { fout: "Dit pad van een template kan PSV Tools niet gebruiken." };
  const editor = t?.editor;
  if (editor !== "cms2" && editor !== "cms1") return { fout: "Onbekende editor voor dit template." };

  const gegevens = controleerGegevens(b);
  if ("fout" in gegevens) return gegevens;
  return { ...gegevens, template: { pad, editor } };
}

/** De mailing staat in Maileon, maar het template of de teksten konden niet worden gezet. */
export class TemplateFout extends Error {
  readonly mailingId: number;
  readonly status: number;
  constructor(mailingId: number, oorzaak: unknown) {
    const reden = oorzaak instanceof MaileonFout ? `Maileon gaf een fout (${oorzaak.status}): ${oorzaak.message}` : "Maileon is niet bereikbaar.";
    super(
      `Mailing ${mailingId} staat als concept in Maileon, maar het template is niet goed gezet. ${reden} Verwijder het concept in Maileon, of kies daar het template.`
    );
    this.mailingId = mailingId;
    this.status = oorzaak instanceof MaileonFout ? oorzaak.status : 502;
  }
}

/**
 * Een nieuw concept op een template: aanmaken, template zetten, en daarna
 * onderwerp en preview-tekst (het template zet de inhoud terug). Gaat het
 * mis na het aanmaken, dan een `TemplateFout` met het mailing-ID.
 */
export async function zetTemplateConcept(api: MaileonTemplatesApi, invoer: TemplateConceptInvoer): Promise<number> {
  const mailingId = await api.maakAan(invoer.naam, invoer.onderwerp, invoer.template.editor);
  try {
    await api.zetTemplate(mailingId, invoer.template);
    await api.zetOnderwerp(mailingId, invoer.onderwerp);
    if (invoer.previewTekst) await api.zetPreviewTekst(mailingId, invoer.previewTekst);
  } catch (err) {
    throw new TemplateFout(mailingId, err);
  }
  return mailingId;
}
