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
 * - **Eigenschappen**: alleen vaste waarden uit een lijst. Nooit vrije tekst
 *   (geen prompts, gegenereerde copy, zoektermen, namen of e-mailadressen). De
 *   ontvanger laat een waarde die niet in de lijst staat weg.
 * - **Kernacties**: per tool de handelingen die laten zien dat de tool zijn werk
 *   deed. Elke tool in `lib/tools.ts` heeft er minstens één; de test
 *   `lib/gebruik/events.test.ts` faalt als een nieuwe tool ontbreekt of als een
 *   event nergens in de code wordt verstuurd.
 */

export interface EventDef {
  omschrijving: string;
  /** Per eigenschap de toegestane waarden. */
  eigenschappen?: Record<string, readonly string[]>;
  /** Verstuurd door PSV Tools zelf (tracker, middleware), niet door een tool. */
  automatisch?: true;
}

const NIEUW_IDS = NIEUW.map((item) => item.id);

export const EVENTS = {
  /* ---------- Automatisch, voor alle tools ---------- */
  pagina_bekeken: { omschrijving: "Een pagina geopend.", automatisch: true },
  toegang_geweigerd: {
    omschrijving: "Geprobeerd een tool te openen zonder toegang. Laat zien naar welke tools vraag is.",
    automatisch: true,
  },
  deellink_bekeken: {
    omschrijving: "Een openbare deellink geopend, meestal door iemand buiten PSV Tools. Zonder gebruiker geteld.",
    automatisch: true,
  },
  fout_getoond: { omschrijving: "Een pagina liep vast en toonde de foutmelding.", automatisch: true },
  nieuw_geklikt: {
    omschrijving: "Op een melding in Wat is er nieuw geklikt om het te proberen.",
    eigenschappen: { melding: NIEUW_IDS },
    automatisch: true,
  },

  /* ---------- Overzicht ---------- */
  chat_gestart: { omschrijving: "Vanaf het overzicht een vraag aan de assistent gesteld." },

  /* ---------- Gedeeld door meerdere tools ---------- */
  vraag_beantwoord: { omschrijving: "Een vraag aan de AI kreeg een antwoord." },
  analyse_gemaakt: { omschrijving: "Een AI-analyse van de cijfers gemaakt." },
  export_gedownload: { omschrijving: "Cijfers of een lijst gedownload (CSV of Excel)." },
  deellink_gemaakt: { omschrijving: "Een deellink gemaakt." },
  link_gekopieerd: { omschrijving: "Een link gekopieerd." },
  periode_gewijzigd: { omschrijving: "Een andere periode gekozen." },
  beeld_gegenereerd: { omschrijving: "Een beeld gegenereerd." },
  beeld_gedownload: { omschrijving: "Een gegenereerd beeld gedownload." },
  vervolgvraag_gesteld: { omschrijving: "Een vervolgvraag gesteld op een gegenereerde tekst." },

  /* ---------- Per tool ---------- */
  copy_gegenereerd: {
    omschrijving: "Copy gegenereerd.",
    eigenschappen: { soort: ["mail_nl", "partner_copy", "engels", "social_copy", "anders"] },
  },
  tekst_gecontroleerd: { omschrijving: "Een tekst op de huisstijl gecontroleerd." },
  tekst_gekopieerd: { omschrijving: "De verbeterde tekst gekopieerd." },
  link_gemaakt: { omschrijving: "Een nieuwe UTM-link gemaakt en bewaard." },
  mail_gedownload: { omschrijving: "Een mail als HTML gedownload." },
  html_gekopieerd: { omschrijving: "De HTML van een mail gekopieerd." },
  rapport_opgeslagen: { omschrijving: "Een rapportage opgeslagen (met deellink)." },
  ontbreekt_gemeld: { omschrijving: "Gemeld dat er iets ontbreekt in de kennisbank." },
  bron_geupload: { omschrijving: "Een nieuwe SSO-bron geüpload." },
  campagne_toegevoegd: { omschrijving: "Een campagne-export toegevoegd." },
  doel_opgeslagen: { omschrijving: "Een CPA-doel opgeslagen." },
  bezetting_bekeken: { omschrijving: "De bezetting van een wedstrijd opgehaald." },
  campagne_bekeken: { omschrijving: "Een campagne opengeklikt voor de details." },
  product_bekeken: { omschrijving: "Een product opengeklikt voor de details." },
  samenvatting_gemaakt: { omschrijving: "Een AI-samenvatting van een periode gemaakt." },
  domein_geopend: { omschrijving: "Een domein of de screenshot ervan geopend." },
  stuk_gedeeld: { omschrijving: "Een stuk van de assistent gedeeld." },
  campagne_gepubliceerd: { omschrijving: "Een campagne gepubliceerd." },
  fotos_gekoppeld: { omschrijving: "Foto's aan codes gekoppeld." },
  codes_gemaakt: { omschrijving: "Nieuwe codes gemaakt." },
  filter_geimporteerd: { omschrijving: "Een contactfilter naar Maileon gezet." },
  pagina_gepubliceerd: { omschrijving: "Een pagina naar Playable gepubliceerd." },
  aanpassing_gevraagd: { omschrijving: "De AI een aanpassing aan de pagina gevraagd." },
  code_gekopieerd: { omschrijving: "Code gekopieerd." },
  cijfers_bijgewerkt: { omschrijving: "De cijfers met de hand bijgewerkt." },
  advies_gemaakt: { omschrijving: "Een AI-advies over de planning gemaakt." },
  taak_geopend: { omschrijving: "Een taak in de kalender opengeklikt." },
  lijst_gemaakt: { omschrijving: "Een lijst gemaakt." },
  naar_maileon_gezet: { omschrijving: "Een lijst naar Maileon gezet." },
} as const satisfies Record<string, EventDef>;

export type EventNaam = keyof typeof EVENTS;

/** De eigenschappen die een event mag hebben, met de toegestane waarden als type. */
export type EigVan<N extends EventNaam> = (typeof EVENTS)[N] extends { eigenschappen: infer E }
  ? { [K in keyof E]?: E[K] extends readonly (infer V)[] ? V : never }
  : Record<string, never>;

/**
 * Per tool (href uit `lib/tools.ts`): de kernacties, de handelingen die laten
 * zien dat de tool zijn werk deed. Een nieuwe tool krijgt hier een regel, en
 * de events worden verstuurd met `track()` (browser) of `trackServer()`
 * (API-route).
 */
export const KERNACTIES: Record<string, readonly EventNaam[]> = {
  "/dashboard/copy-generator": ["copy_gegenereerd", "vervolgvraag_gesteld"],
  "/dashboard/utm-builder": ["link_gemaakt", "link_gekopieerd"],
  "/dashboard/mail-builder": ["mail_gedownload", "html_gekopieerd"],
  "/dashboard/huisstijl-checker": ["tekst_gecontroleerd", "tekst_gekopieerd"],
  "/dashboard/rapportage-generator": ["rapport_opgeslagen", "link_gekopieerd"],
  "/dashboard/kennisbank": ["vraag_beantwoord"],
  "/dashboard/database": ["campagne_toegevoegd", "bron_geupload", "export_gedownload"],
  "/dashboard/paid-ads": ["vraag_beantwoord", "doel_opgeslagen"],
  "/dashboard/ticketing-stadion": ["export_gedownload", "deellink_gemaakt", "vraag_beantwoord"],
  "/dashboard/ticketing-herdgang": ["bezetting_bekeken"],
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
  "/dashboard/playable-loader": ["pagina_gepubliceerd", "aanpassing_gevraagd"],
  "/dashboard/fans": ["cijfers_bijgewerkt"],
  "/dashboard/contactdruk": ["advies_gemaakt", "taak_geopend"],
};

export function isEventNaam(naam: unknown): naam is EventNaam {
  return typeof naam === "string" && Object.prototype.hasOwnProperty.call(EVENTS, naam);
}

export function isKernactie(tool: string, naam: string): boolean {
  return (KERNACTIES[tool] ?? []).includes(naam as EventNaam);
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
