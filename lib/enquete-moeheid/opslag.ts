/**
 * Opslag van de enquêtemoeheid-analyse in Vercel Blob (privé). Alles staat
 * onder `enquete-moeheid/`:
 *
 * - `mailings.json`: de gevonden mailings en de include-keuzes (stap 1);
 * - `job.json`: de toestand van het ophalen, met de dekkingscijfers per mailing;
 * - `stop.json`: de stopknop, los van de job zodat een lopende run hem niet overschrijft;
 * - `resultaat.json`: de laatste analyse, alleen aggregaten;
 * - `ruw/…`: de ruwe data (contact-ID's). Gepseudonimiseerde persoonsgegevens:
 *   weg met "Wis ruwe data", en vanzelf na 30 dagen (`BEWAARTERMIJN_DAGEN`).
 *
 * Achter een interface, zodat de job en de tests met een nepopslag werken; de
 * echte opslag staat in `opslag-blob.ts` (de tests kunnen @vercel/blob niet laden).
 */

export const PREFIX = "enquete-moeheid/";
export const RUW_PREFIX = `${PREFIX}ruw/`;
export const BEWAARTERMIJN_DAGEN = 30;

export const PADEN = {
  mailings: `${PREFIX}mailings.json`,
  job: `${PREFIX}job.json`,
  stop: `${PREFIX}stop.json`,
  resultaat: `${PREFIX}resultaat.json`,
  afmeldingenTotaal: `${RUW_PREFIX}afmeldingen-totaal.json.gz`,
  tracking: `${RUW_PREFIX}tracking.json.gz`,
  mailing: (id: number) => `${RUW_PREFIX}mailing-${id}.json.gz`,
  delenVan: (id: number | "totaal") => `${RUW_PREFIX}delen/${id}/`,
  deel: (id: number | "totaal", stroom: string, nummer: number) =>
    `${RUW_PREFIX}delen/${id}/${stroom}-${String(nummer).padStart(4, "0")}.json.gz`,
};

export interface Opslag {
  leesJson<T>(pad: string): Promise<T | null>;
  schrijfJson(pad: string, data: unknown): Promise<void>;
  leesGz<T>(pad: string): Promise<T | null>;
  schrijfGz(pad: string, data: unknown): Promise<void>;
  /** Alle paden onder een prefix. */
  lijst(prefix: string): Promise<string[]>;
  verwijder(paden: string[]): Promise<void>;
}

/** Voor tests: alles in het geheugen, met dezelfde (de)serialisatie. */
export function geheugenOpslag(): Opslag & { bestanden: Map<string, string> } {
  const bestanden = new Map<string, string>();
  return {
    bestanden,
    leesJson: async <T>(pad: string) => (bestanden.has(pad) ? (JSON.parse(bestanden.get(pad)!) as T) : null),
    schrijfJson: async (pad, data) => void bestanden.set(pad, JSON.stringify(data)),
    leesGz: async <T>(pad: string) => (bestanden.has(pad) ? (JSON.parse(bestanden.get(pad)!) as T) : null),
    schrijfGz: async (pad, data) => void bestanden.set(pad, JSON.stringify(data)),
    lijst: async (prefix) => [...bestanden.keys()].filter((p) => p.startsWith(prefix)).sort(),
    verwijder: async (paden) => paden.forEach((p) => bestanden.delete(p)),
  };
}
