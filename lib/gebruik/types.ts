/**
 * Gebruik van PSV Tools meten: de vormen van de data. Zie `docs/gebruik.md`.
 *
 * Er staat nooit een e-mailadres of naam in: een gebruiker is een pseudoniem
 * (`lib/gebruik/pseudoniem.ts`), en eigenschappen hebben alleen vaste waarden
 * uit het meetplan (`lib/gebruik/events.ts`).
 */

export type Bron = "browser" | "server";

/** Eén gemeten handeling, zoals hij in de opslag staat. */
export interface GebruikEvent {
  /** Naam uit het meetplan, zoals `pagina_bekeken` of `copy_gegenereerd`. */
  naam: string;
  /**
   * Waar het bij hoort: de href van een tool uit `lib/tools.ts`, of een ander
   * vast pad (`/dashboard`, `/dashboard/nieuw`, `/share/dm`).
   */
  tool: string;
  /** Het pad, zonder zoekparameters en met id's vervangen door `:id`. */
  pad: string;
  /** Tijd van de server, ISO. */
  ts: string;
  /** Pseudoniem van de collega; `null` bij deellinks (externe bezoekers). */
  gebruiker: string | null;
  /** Eigenschappen, met waarden uit het meetplan. */
  eig?: Record<string, string>;
  bron: Bron;
}

/** Eén bestand met ruwe events: wat de browser in één keer stuurde, of één event van de server. */
export interface RuwBatch {
  events: GebruikEvent[];
}

export interface EventTotaal {
  aantal: number;
  /** Pseudoniemen, gesorteerd en uniek. */
  gebruikers: string[];
  /** Per eigenschap: per waarde het aantal. */
  eig: Record<string, Record<string, number>>;
}

export interface ToolTotaal {
  /** Aantal keer `pagina_bekeken`. */
  weergaven: number;
  /** Wie iets deed op deze tool (weergave of event). */
  gebruikers: string[];
  /** Alle events behalve `pagina_bekeken`. */
  events: Record<string, EventTotaal>;
  /** Weergaven per pad, voor tools met subpagina's. */
  paden: Record<string, number>;
}

/** De optelling van een uur of een dag. */
export interface Totaal {
  /** Iedereen die iets deed, over alle tools. */
  gebruikers: string[];
  tools: Record<string, ToolTotaal>;
  /** Aantal events per uur van de dag (Nederlandse tijd), 24 vakjes. */
  uren: number[];
}

export interface DagTotaal extends Totaal {
  /** JJJJ-MM-DD, Nederlandse tijd. */
  dag: string;
}

/** Per pseudoniem: wanneer we hem voor het eerst en laatst zagen, en per tool de eerste dag. */
export interface GebruikerHistorie {
  eerste: string;
  laatst: string;
  tools: Record<string, string>;
}

export type GebruikersRegister = Record<string, GebruikerHistorie>;

export interface GebruikInstellingen {
  /** Staat meten aan? Standaard uit: pas aanzetten na de privacy-check. */
  aan: boolean;
  /** Tellen admins mee? Standaard niet, zodat bouwen en testen de cijfers niet scheeftrekken. */
  adminsMeetellen: boolean;
  gewijzigdOp?: string;
  gewijzigdDoor?: string;
}
