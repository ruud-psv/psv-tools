import { DIENSTEN, sleutelPast, type Dienst } from "./register";

/**
 * Welke sleutels uit het register nu zijn ingesteld. Alleen ja of nee (bij een
 * groep met `*`: hoeveel), nooit een waarde.
 */

export interface SleutelStatus {
  naam: string;
  /** Bij een groep met `*`: hoeveel environment variables eronder vallen. */
  aantal: number;
  ingesteld: boolean;
}

export type Env = Record<string, string | undefined>;

export function sleutelStatus(naam: string, env: Env): SleutelStatus {
  const aantal = Object.entries(env).filter(([k, v]) => sleutelPast(naam, k) && Boolean(v?.trim())).length;
  return { naam, aantal, ingesteld: aantal > 0 };
}

/** Per sleutelnaam uit het register: ingesteld of niet. */
export function alleSleutelStatussen(env: Env): Record<string, SleutelStatus> {
  const uit: Record<string, SleutelStatus> = {};
  for (const d of DIENSTEN) for (const s of d.sleutels) uit[s.naam] = sleutelStatus(s.naam, env);
  return uit;
}

/** De verplichte sleutels van een dienst die ontbreken. */
export function ontbrekendeSleutels(d: Dienst, env: Env): string[] {
  return d.sleutels.filter((s) => s.verplicht && !sleutelStatus(s.naam, env).ingesteld).map((s) => s.naam);
}

/** Een dienst is ingesteld als al zijn verplichte sleutels er zijn. */
export function isIngesteld(d: Dienst, env: Env): boolean {
  return ontbrekendeSleutels(d, env).length === 0;
}

/**
 * Haalt de waarden van ingestelde sleutels uit een tekst, voor het geval een
 * foutmelding van een dienst er een herhaalt. Korte waarden (zoals een
 * versienummer) blijven staan.
 */
export function zonderGeheimen(tekst: string, env: Env): string {
  let uit = tekst;
  for (const d of DIENSTEN) {
    for (const s of d.sleutels) {
      for (const [k, v] of Object.entries(env)) {
        const waarde = v?.trim();
        if (!waarde || waarde.length < 8 || !sleutelPast(s.naam, k)) continue;
        uit = uit.split(waarde).join("•••");
      }
    }
  }
  return uit;
}
