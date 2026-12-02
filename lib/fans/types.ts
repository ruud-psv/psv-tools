/**
 * Wat de dagelijkse telling bewaart (`fans/<seizoen>/historie.json`). Alleen
 * aantallen: de SSO-id's zelf staan alleen als hash in de sets ernaast. Tijdens
 * een BlueConic-lezing over meer runs staat ook de cursor van BlueConic erin.
 */

/** Eén telling, ontdubbeld op SSO-id. MijnPSV (BlueConic) is `null` zolang die bron ontbreekt. */
export interface Telling {
  maileon: number;
  mijnpsv: number | null;
  /** Fans die in beide bronnen voorkomen. */
  overlap: number | null;
  /** maileon + mijnpsv − overlap; `null` zonder MijnPSV. */
  totaal: number | null;
}

export interface DagStand {
  datum: string;
  /** Engaged Fans in de maand van `datum`, tot en met die dag. */
  engaged: Telling & { maand: string };
  /** Active Fans sinds het begin van het seizoen. */
  active: Telling;
}

/**
 * Tot waar het BlueConic-segment gelezen is. Het hele segment past niet in één
 * run; een volgende run gaat verder met de cursor van BlueConic. Geen SSO-id's.
 */
export interface SegmentVoortgang {
  /** De cursor van BlueConic voor de volgende pagina (`*` is het begin). */
  cursor: string;
  /** Gelezen profielen, en hoeveel daarvan een SSO-id en een logindatum hadden. */
  gelezen: number;
  metSso: number;
  metLogin: number;
  /** Het aantal profielen in het segment volgens BlueConic. */
  totaal: number | null;
  paginas: number;
  /** De traagste pagina tot nu toe, in ms: zo is te zien of er nog een in de run past. */
  paginaMs: number;
}

export interface MijnpsvLezing extends SegmentVoortgang {
  /** Logins op of na deze dag tellen mee. Blijft gelijk tot de lezing klaar is. */
  sinds: string;
  /** De dag waarop de lezing begon; wordt `laatste` als hij klaar is. */
  begonnen: string;
}

export interface Historie {
  versie: 1;
  seizoen: string;
  /** Eén stand per dag, oplopend op datum. */
  dagen: DagStand[];
  maileon: {
    /** De laatste dag waarvan alle klikken zijn ingelezen. */
    tot: string | null;
    /** Het rapport-endpoint dat Maileon accepteerde. */
    endpoint: string | null;
  };
  mijnpsv: {
    /**
     * Maanden waarin BlueConic gelezen is. Alleen die maanden zijn compleet:
     * BlueConic bewaart de meest recente logindatum, dus wie in een maand
     * inlogde en daarna opnieuw, is achteraf niet meer aan die maand te zien.
     */
    maanden: string[];
    /** De dag waarop de laatste volledige lezing begon. */
    laatste: string | null;
    /** Een lezing die nog niet klaar is; de volgende run gaat daar verder. */
    bezig?: MijnpsvLezing | null;
  };
  /**
   * Fans met een klik in Maileon per maand, tot waar ingelezen. Om naast de
   * Maileon-filters te leggen. Ontbreekt in historie van vóór deze teller.
   */
  maileonMaanden?: Record<string, number>;
  /** Moment van de laatste geslaagde run. */
  bijgewerkt: string | null;
}

export function legeHistorie(seizoen: string): Historie {
  return {
    versie: 1,
    seizoen,
    dagen: [],
    maileon: { tot: null, endpoint: null },
    mijnpsv: { maanden: [], laatste: null },
    maileonMaanden: {},
    bijgewerkt: null,
  };
}
