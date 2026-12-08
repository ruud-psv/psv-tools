/**
 * Enquêtemoeheid: neemt de click rate af naarmate een contact meer enquête-
 * of onderzoeksmails van PSV ontvangt? Verborgen tool op
 * `/marnix/enquete-moeheid`; uitleg in `docs/enquete-moeheid.md`.
 *
 * De identifier is overal het contact-ID van Maileon. E-mailadressen worden
 * nergens bewaard. Contact-ID's zijn wel gepseudonimiseerde persoonsgegevens:
 * ze blijven op de server, de pagina krijgt alleen aggregaten.
 */

/** Een gevonden mailing in stap 1, met de keuze of hij meedoet. */
export interface EnqueteMailing {
  mailingId: number;
  /** Zoals Maileon hem geeft ("JJJJ-MM-DD UU:MM:SS"); leeg als hij er niet is. */
  scheduleTime: string;
  datumOnbekend: boolean;
  type: string;
  state: string;
  name: string;
  subject: string;
  matchName: boolean;
  matchSubject: boolean;
  /** Aantal ontvangers volgens `/reports/recipients/count`; null als dat niet lukte. */
  recipients: number | null;
  include: boolean;
}

/** De dekkingscijfers van één opgehaalde mailing (het "meta-record"). */
export interface MailingMeta {
  mailingId: number;
  recipientsApiCount: number | null;
  uniqueClickersAll: number | null;
  recipientsWithId: number;
  recipientsAnonymousFlag: number;
  recipientsWithoutId: number;
  clickersWithId: number;
  clickersWithoutId: number;
  unsubsWithId: number;
  fetchedAt: string;
}

/** De ruwe data van één mailing in het geheugen. Tijden in ms sinds epoch, NaN als onbekend. */
export interface MailingData {
  mailingId: number;
  contacts: ArrayLike<number>;
  ts: ArrayLike<number>;
  clicks: ArrayLike<number>;
  unsubs: ArrayLike<number>;
}

export interface AnalyseInstellingen {
  /** Cohort = contacten met minstens zoveel enquêtemails, alleen hun eerste zoveel. */
  cohortMin: number;
  /** Volgnummers en aantallen hierboven worden samengevoegd ("10+"). */
  maxK: number;
  /** Afmelders uit de click-analyse halen. */
  afmeldersUitsluiten: boolean;
}

export const STANDAARD_TREFWOORDEN = ["enquete", "onderzoek"];
export const STANDAARD_START = "2024-07-01";

export const STANDAARD_INSTELLINGEN: AnalyseInstellingen = { cohortMin: 3, maxK: 10, afmeldersUitsluiten: true };

export interface AnalyseInvoer {
  /** De aangevinkte mailings. */
  mailings: Pick<EnqueteMailing, "mailingId" | "scheduleTime" | "name" | "subject">[];
  /** Ruwe data van de aangevinkte mailings die zijn opgehaald. */
  data: MailingData[];
  metas: MailingMeta[];
  /** Alle afmeldingen sinds de startdatum (contact-ID's). */
  unsubsAll: ArrayLike<number>;
  /** Als er een tracking-lijst is geüpload: alleen deze contacten. */
  tracking: Set<number> | null;
}

/* ---------- Resultaat: alleen aggregaten ---------- */

export interface DekkingMailing {
  mailingId: number;
  scheduleTime: string;
  name: string;
  subject: string;
  opgehaald: boolean;
  recipientsApiCount: number | null;
  recipientsWithId: number | null;
  uniqueClickersAll: number | null;
  clickersWithId: number | null;
  ctrIdentificeerbaar: number | null;
  ctrTotaal: number | null;
}

export interface Dekking {
  perMailing: DekkingMailing[];
  /** Aandeel ontvangers met een contact-ID (0–1); null als Maileon geen totaal gaf. */
  ontvangersMetId: number | null;
  clickersMetId: number | null;
  /** CTR identificeerbaar / CTR totaal, over alle mailings samen. */
  ratio: number | null;
  totaalOntvangers: number;
  totaalClickers: number;
  waarschuwing: boolean;
}

export interface Populatie {
  mailingsMetData: number;
  /** Aangevinkt maar (nog) niet opgehaald. */
  mailingsZonderData: number;
  contactenVolledig: number;
  ontvangenVolledig: number;
  tracking: { voor: number; na: number } | null;
  afmeldersUitgesloten: number;
  contacten: number;
  ontvangen: number;
  mailings: number;
  mediaanDagenTussen: number | null;
}

export interface RijA {
  nCap: number;
  contacten: number;
  ontvangen: number;
  clicks: number;
  gemCtrPerContactPct: number;
  ctrGepooldPct: number;
}

export interface BVariant {
  ontvangen: number;
  ctrPct: number;
  afwijkingPp: number;
}

export interface RijB {
  kCap: number;
  alle: BVariant;
  cohort: BVariant | null;
}

export interface TabelB2 {
  rijen: number[];
  kolommen: number[];
  /** waarden[rij][kolom] in %, null als die combinatie niet voorkomt. */
  waarden: (number | null)[][];
}

export interface RijD {
  kCap: number;
  ontvangen: number;
  afmeldingen: number;
  afmeldratioPct: number;
}

export interface ModelUitkomst {
  /** Procentpunt per extra eerder ontvangen enquêtemail. */
  pp: number;
  sePp: number;
  laagPp: number;
  hoogPp: number;
}

export interface Regressie {
  rijen: number;
  contacten: number;
  model1: ModelUitkomst | null;
  model2: ModelUitkomst | null;
  iteraties: number;
  /** var(x̃) / var(x), 0–1. */
  restvariantie: number;
}

export type HeadlineSoort = "daling" | "stijging" | "geen-effect" | "niet-betrouwbaar" | "te-weinig-data";

export interface Headline {
  soort: HeadlineSoort;
  tekst: string;
}

export interface AnalyseResultaat {
  berekendOp: string;
  instellingen: AnalyseInstellingen;
  dekking: Dekking;
  populatie: Populatie;
  tabelA: RijA[];
  tabelB: RijB[];
  tabelB2: TabelB2;
  tabelD: RijD[];
  regressie: Regressie | null;
  headline: Headline;
  /** Aantal milliseconden dat de berekening duurde. */
  duurMs: number;
}

/** Eén aanroep van de API-proef: de opbouw van het antwoord, zonder waarden. */
export interface ProefUitkomst {
  naam: string;
  pad: string;
  params: string;
  status: number | null;
  paginas: number | null;
  items: number | null;
  structuur: string | null;
  fout: string | null;
}
