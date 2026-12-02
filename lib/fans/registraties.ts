/**
 * Nieuwe SSO-accounts: het totaal aantal registraties op login.psv.nl, als
 * stand op een dag. Bron: Sports Alliance, Tableau "SSO Registraties",
 * grafiek "Registraties per dag cumulatief". Met hover geeft die het exacte
 * aantal per dag.
 *
 * De prognose van Active Fans gebruikt dit twee keer (`registratieModel` in
 * `bereken.ts`):
 * - hoeveel Active Fans er per nieuwe registratie bijkomen, tussen de
 *   peilingen van dit seizoen;
 * - hoeveel registraties er tot 30 juni nog komen, met dezelfde dagen van
 *   vorig seizoen als voorbeeld.
 *
 * Tussen twee standen telt Tools rechtlijnig door. Nodig: standen van 1 juli
 * vorig seizoen tot nu. Voeg elke maand de stand op de 1e toe; een stand op
 * een peildatum van Active Fans maakt de verhouding nauwkeuriger.
 */

import { dagenTussen } from "./tijd";

export interface RegistratieStand {
  datum: string;
  /** Totaal aantal registraties op die dag, sinds het begin. */
  totaal: number;
  /** Afgelezen uit de grafiek, niet met hover: zo'n 1.500 naast het echte aantal. */
  geschat?: boolean;
}

// Afgelezen uit een screenshot van de grafiek van 2 december 2026 (eindstand
// 453.910). Vervangen door de exacte aantallen uit Tableau, en dan `geschat`
// weghalen.
export const REGISTRATIES: RegistratieStand[] = [
  { datum: "2025-07-01", totaal: 308_300, geschat: true },
  { datum: "2025-08-01", totaal: 318_900, geschat: true },
  { datum: "2025-09-01", totaal: 334_300, geschat: true },
  { datum: "2025-10-01", totaal: 344_500, geschat: true },
  { datum: "2025-11-01", totaal: 352_100, geschat: true },
  { datum: "2025-12-01", totaal: 358_400, geschat: true },
  { datum: "2026-01-01", totaal: 366_900, geschat: true },
  { datum: "2026-02-01", totaal: 374_800, geschat: true },
  { datum: "2026-03-01", totaal: 382_600, geschat: true },
  { datum: "2026-04-01", totaal: 390_000, geschat: true },
  { datum: "2026-05-01", totaal: 396_400, geschat: true },
  { datum: "2026-06-01", totaal: 402_100, geschat: true },
  { datum: "2026-07-01", totaal: 404_200, geschat: true },
  { datum: "2026-08-01", totaal: 411_900, geschat: true },
  { datum: "2026-09-01", totaal: 425_100, geschat: true },
  { datum: "2026-10-01", totaal: 436_600, geschat: true },
  { datum: "2026-11-01", totaal: 443_500, geschat: true },
  { datum: "2026-12-01", totaal: 452_200, geschat: true },
];

/** De stand op `datum`, rechtlijnig tussen de twee standen eromheen; `null` buiten de reeks. */
export function registratiesOp(standen: RegistratieStand[], datum: string): number | null {
  const reeks = [...standen].sort((a, b) => (a.datum < b.datum ? -1 : 1));
  for (let i = 0; i < reeks.length; i++) {
    const b = reeks[i];
    if (b.datum === datum) return b.totaal;
    if (b.datum < datum) continue;
    const a = reeks[i - 1];
    if (!a) return null;
    return a.totaal + ((b.totaal - a.totaal) * dagenTussen(a.datum, datum)) / dagenTussen(a.datum, b.datum);
  }
  return null;
}
