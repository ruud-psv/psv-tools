import { NIEUW } from "@/lib/nieuw";

/**
 * Het meetplan van PSV Tools: welke events er zijn, wat ze betekenen en welke
 * eigenschappen ze mogen hebben. Zie `docs/gebruik.md`.
 *
 * Afspraken:
 * - **Naam**: object + voltooid deelwoord, Nederlands, snake_case
 *   (`link_gekopieerd`, `rapport_opgeslagen`). De tool staat niet in de naam:
 *   die komt uit het pad. Zo is `export_gedownload` over alle tools te
 *   vergelijken.
 * - **Label**: wat Beheer laat zien, in gewone taal ("copy gegenereerd").
 * - **Eigenschappen**: alleen vaste waarden uit een lijst. Nooit vrije tekst
 *   (geen prompts, gegenereerde copy, zoektermen, namen of e-mailadressen). De
 *   ontvanger laat een waarde die niet in de lijst staat weg.
 * - **Acties**: alles wat iemand in een tool doet, behalve de automatische
 *   events. Beheer telt ze per tool en laat per event zien hoe vaak het gebeurde.
 * - **Per tool** (`EVENTS_PER_TOOL`): welke events een tool verstuurt. Elke tool
 *   in `lib/tools.ts` heeft er minstens één; de test
 *   `lib/gebruik/events.test.ts` faalt als een nieuwe tool ontbreekt of als een
 *   event nergens in de code wordt verstuurd.
 */

export interface EventDef {
  /** Kort, in gewone taal, zonder hoofdletter aan het begin: "export gedownload". */
  label: string;
  omschrijving: string;
  /** Per eigenschap de toegestane waarden. */
  eigenschappen?: Record<string, readonly string[]>;
  /** Namen voor Beheer, per eigenschap en waarde. */
  namen?: Record<string, Record<string, string>>;
  /** Verstuurd door PSV Tools zelf (tracker, middleware), niet door een tool. */
  automatisch?: true;
}

const NIEUW_IDS = NIEUW.map((item) => item.id);

/** Het soort tekst in de Mail tekst generator (het veld Doel). */
const COPY_SOORTEN = ["mail_nl", "partner_copy", "engels", "social_copy", "anders"] as const;
const COPY_SOORT_NAMEN = { mail_nl: "PSV-mailing", partner_copy: "partnermailing", engels: "Engelse tekst", social_copy: "social", anders: "anders" };

export const EVENTS = {
  /* ---------- Automatisch, voor alle tools ---------- */
  pagina_bekeken: { label: "pagina geopend", omschrijving: "Een pagina geopend.", automatisch: true },
  toegang_geweigerd: {
    label: "geen toegang",
    omschrijving: "Geprobeerd een tool te openen zonder toegang. Laat zien naar welke tools vraag is.",
    automatisch: true,
  },
  deellink_bekeken: {
    label: "deellink bekeken",
    omschrijving: "Een openbare deellink geopend, meestal door iemand buiten PSV Tools. Zonder gebruiker geteld.",
    automatisch: true,
  },
  fout_getoond: { label: "foutmelding getoond", omschrijving: "Een pagina liep vast en toonde de foutmelding.", automatisch: true },
  nieuw_geklikt: {
    label: "melding in Wat is er nieuw aangeklikt",
    omschrijving: "Op een melding in Wat is er nieuw geklikt om het te proberen.",
    eigenschappen: { melding: NIEUW_IDS },
    automatisch: true,
  },

  /* ---------- Overzicht ---------- */
  chat_gestart: { label: "vraag aan de assistent gesteld", omschrijving: "Vanaf het overzicht een vraag aan de assistent gesteld." },

  /* ---------- Gedeeld door meerdere tools ---------- */
  vraag_beantwoord: { label: "vraag beantwoord", omschrijving: "Een vraag aan de AI kreeg een antwoord." },
  analyse_gemaakt: { label: "AI-analyse gemaakt", omschrijving: "Een AI-analyse van de cijfers gemaakt." },
  export_gedownload: { label: "export gedownload", omschrijving: "Cijfers of een lijst gedownload (CSV of Excel)." },
  deellink_gemaakt: { label: "deellink gemaakt", omschrijving: "Een deellink gemaakt." },
  link_gekopieerd: { label: "link gekopieerd", omschrijving: "Een link gekopieerd." },
  periode_gewijzigd: { label: "periode gewijzigd", omschrijving: "Een andere periode gekozen." },
  beeld_gegenereerd: { label: "beeld gegenereerd", omschrijving: "Een beeld gegenereerd." },
  beeld_gedownload: { label: "beeld gedownload", omschrijving: "Een gegenereerd beeld gedownload." },
  vervolgvraag_gesteld: { label: "vervolgvraag gesteld", omschrijving: "Een vervolgvraag gesteld op een gegenereerde tekst." },

  /* ---------- Per tool ---------- */
  copy_aangevraagd: {
    label: "copy aangevraagd",
    omschrijving: "Op Verstuur geklikt om een tekst te laten schrijven. Telt ook als het schrijven daarna mislukt; vergelijk met copy gegenereerd.",
    eigenschappen: { soort: COPY_SOORTEN },
    namen: { soort: COPY_SOORT_NAMEN },
  },
  copy_gegenereerd: {
    label: "copy gegenereerd",
    omschrijving: "Er kwam een tekst terug na Verstuur.",
    eigenschappen: { soort: COPY_SOORTEN },
    namen: { soort: COPY_SOORT_NAMEN },
  },
  tekst_gecontroleerd: { label: "tekst gecontroleerd", omschrijving: "Een tekst op de huisstijl gecontroleerd." },
  tekst_gekopieerd: { label: "verbeterde tekst gekopieerd", omschrijving: "De verbeterde tekst gekopieerd." },
  link_gemaakt: { label: "UTM-link gemaakt", omschrijving: "Een nieuwe UTM-link gemaakt en bewaard." },
  mail_gedownload: { label: "mail gedownload", omschrijving: "Een mail als HTML gedownload." },
  html_gekopieerd: { label: "HTML gekopieerd", omschrijving: "De HTML van een mail gekopieerd." },
  rapport_opgeslagen: { label: "rapportage opgeslagen", omschrijving: "Een rapportage opgeslagen (met deellink)." },
  ontbreekt_gemeld: { label: "ontbrekende informatie gemeld", omschrijving: "Gemeld dat er iets ontbreekt in de kennisbank." },
  bron_geupload: { label: "SSO-bron geüpload", omschrijving: "Een nieuwe SSO-bron geüpload." },
  campagne_toegevoegd: { label: "campagne toegevoegd", omschrijving: "Een campagne-export toegevoegd." },
  doel_opgeslagen: { label: "CPA-doel opgeslagen", omschrijving: "Een CPA-doel opgeslagen." },
  bezetting_bekeken: { label: "bezetting opgehaald", omschrijving: "De bezetting van een wedstrijd opgehaald." },
  campagne_bekeken: { label: "campagne bekeken", omschrijving: "Een campagne opengeklikt voor de details." },
  product_bekeken: { label: "product bekeken", omschrijving: "Een product opengeklikt voor de details." },
  samenvatting_gemaakt: { label: "AI-samenvatting gemaakt", omschrijving: "Een AI-samenvatting van een periode gemaakt." },
  domein_geopend: { label: "domein geopend", omschrijving: "Een domein of de screenshot ervan geopend." },
  stuk_gedeeld: { label: "stuk gedeeld", omschrijving: "Een stuk van de assistent gedeeld." },
  campagne_gepubliceerd: { label: "campagne gepubliceerd", omschrijving: "Een campagne gepubliceerd." },
  fotos_gekoppeld: { label: "foto's gekoppeld", omschrijving: "Foto's aan codes gekoppeld." },
  codes_gemaakt: { label: "codes gemaakt", omschrijving: "Nieuwe codes gemaakt." },
  filter_geimporteerd: { label: "filter naar Maileon gezet", omschrijving: "Een contactfilter naar Maileon gezet." },
  pagina_gepubliceerd: { label: "pagina gepubliceerd", omschrijving: "Een pagina naar Playable gepubliceerd." },
  aanpassing_gevraagd: { label: "aanpassing gevraagd", omschrijving: "De AI een aanpassing aan de pagina gevraagd." },
  code_gekopieerd: { label: "code gekopieerd", omschrijving: "Code gekopieerd." },
  cijfers_bijgewerkt: { label: "cijfers bijgewerkt", omschrijving: "De cijfers met de hand bijgewerkt." },
  advies_gemaakt: { label: "AI-advies gemaakt", omschrijving: "Een AI-advies over de planning gemaakt." },
  taak_geopend: { label: "taak geopend", omschrijving: "Een taak in de kalender opengeklikt." },
  lijst_gemaakt: { label: "lijst gemaakt", omschrijving: "Een lijst gemaakt." },
  naar_maileon_gezet: { label: "lijst naar Maileon gezet", omschrijving: "Een lijst naar Maileon gezet." },
} as const satisfies Record<string, EventDef>;

export type EventNaam = keyof typeof EVENTS;

/** De eigenschappen die een event mag hebben, met de toegestane waarden als type. */
export type EigVan<N extends EventNaam> = (typeof EVENTS)[N] extends { eigenschappen: infer E }
  ? { [K in keyof E]?: E[K] extends readonly (infer V)[] ? V : never }
  : Record<string, never>;

/**
 * Per tool (href uit `lib/tools.ts`): de events die de tool verstuurt. Een
 * nieuwe tool krijgt hier een regel, en de events worden verstuurd met
 * `track()` (browser) of `trackServer()` (API-route). Beheer telt alles wat een
 * tool verstuurt, ook als het hier (nog) niet staat; deze lijst is er om niets
 * te vergeten en om te zien wat in een periode niet is gebeurd.
 */
export const EVENTS_PER_TOOL: Record<string, readonly EventNaam[]> = {
  "/dashboard/copy-generator": ["copy_aangevraagd", "copy_gegenereerd", "vervolgvraag_gesteld"],
  "/dashboard/utm-builder": ["link_gemaakt", "link_gekopieerd"],
  "/dashboard/mail-builder": ["mail_gedownload", "html_gekopieerd"],
  "/dashboard/huisstijl-checker": ["tekst_gecontroleerd", "vervolgvraag_gesteld", "tekst_gekopieerd"],
  "/dashboard/rapportage-generator": ["rapport_opgeslagen", "link_gekopieerd"],
  "/dashboard/kennisbank": ["vraag_beantwoord", "ontbreekt_gemeld"],
  "/dashboard/database": ["campagne_toegevoegd", "bron_geupload", "export_gedownload"],
  "/dashboard/paid-ads": ["vraag_beantwoord", "doel_opgeslagen", "periode_gewijzigd"],
  "/dashboard/ticketing-stadion": ["export_gedownload", "deellink_gemaakt", "vraag_beantwoord"],
  "/dashboard/ticketing-herdgang": ["bezetting_bekeken"],
  "/dashboard/memberships": ["product_bekeken", "periode_gewijzigd", "export_gedownload"],
  "/dashboard/dm-performance": ["analyse_gemaakt", "vraag_beantwoord", "deellink_gemaakt"],
  "/dashboard/web-verkeer": ["analyse_gemaakt", "periode_gewijzigd"],
  "/dashboard/landingspaginas": ["campagne_bekeken", "analyse_gemaakt", "vraag_beantwoord"],
  "/dashboard/psv-play": ["periode_gewijzigd"],
  "/dashboard/fanstore": ["product_bekeken", "periode_gewijzigd"],
  "/dashboard/fandesk": ["samenvatting_gemaakt", "periode_gewijzigd"],
  "/dashboard/tld-overzicht": ["domein_geopend"],
  "/dashboard/assistent": ["vraag_beantwoord", "stuk_gedeeld"],
  "/dashboard/kleurplaat": ["beeld_gegenereerd", "beeld_gedownload"],
  "/dashboard/aangrenzende-stoelen": ["lijst_gemaakt", "export_gedownload", "naar_maileon_gezet"],
  "/dashboard/groepsfoto": ["beeld_gegenereerd", "beeld_gedownload", "campagne_gepubliceerd"],
  "/dashboard/fotomoment": ["fotos_gekoppeld", "codes_gemaakt", "export_gedownload"],
  "/dashboard/contact-filter-import": ["filter_geimporteerd"],
  "/dashboard/playable-loader": ["pagina_gepubliceerd", "aanpassing_gevraagd", "code_gekopieerd"],
  "/dashboard/fans": ["cijfers_bijgewerkt"],
  "/dashboard/contactdruk": ["advies_gemaakt", "taak_geopend"],
};

export function isEventNaam(naam: unknown): naam is EventNaam {
  return typeof naam === "string" && Object.prototype.hasOwnProperty.call(EVENTS, naam);
}

/** Het label voor Beheer; een onbekend event houdt zijn naam. */
export function eventLabel(naam: string): string {
  return isEventNaam(naam) ? EVENTS[naam].label : naam;
}

/** De naam van een waarde van een eigenschap, voor Beheer. */
export function waardeNaam(naam: string, sleutel: string, waarde: string): string {
  if (!isEventNaam(naam)) return waarde;
  const def: EventDef = EVENTS[naam];
  return def.namen?.[sleutel]?.[waarde] ?? waarde;
}

/**
 * Controleert een event tegen het meetplan. Een onbekend event geeft `null`;
 * een eigenschap of waarde die niet in de lijst staat wordt weggelaten, zodat
 * er nooit vrije tekst in de opslag komt.
 */
export function valideerEvent(naam: unknown, eig: unknown): { naam: EventNaam; eig?: Record<string, string> } | null {
  if (!isEventNaam(naam)) return null;
  const def: EventDef = EVENTS[naam];
  if (!def.eigenschappen || !eig || typeof eig !== "object" || Array.isArray(eig)) return { naam };
  const schoon: Record<string, string> = {};
  for (const [sleutel, waarde] of Object.entries(eig as Record<string, unknown>)) {
    const toegestaan = def.eigenschappen[sleutel];
    if (toegestaan && typeof waarde === "string" && toegestaan.includes(waarde)) schoon[sleutel] = waarde;
  }
  return Object.keys(schoon).length > 0 ? { naam, eig: schoon } : { naam };
}
