import { instructiesVan, vaardighedenMetKoppeling } from "@/lib/assistent/vaardigheden";
import { readVaardigheden } from "@/lib/assistent/vaardigheden-store";
import { STANDAARD_OPTIMALISATIE } from "./optimalisatie-standaard";

/**
 * De werkwijze van de Paid Ads-assistent op `/yves/paid-ads` (de analyse van
 * elke ochtend en de chat), als vaardigheid: het Paid Team past hem aan in
 * Beheer > Assistent (koppeling "Paid Ads-optimalisatie"). Vertaald uit de
 * instructie van het Paid Ads-dashboard (`app/api/paid-ads/vraag/route.ts`)
 * en de afgesproken aanpak (`METHODE_TEKST`), maar voor het Paid Team zelf en
 * voor optimaliseren in plaats van uitleggen.
 *
 * De harde regels (wat de assistent mag wijzigen, welke tools, de vorm van
 * het antwoord) staan niet hierin maar in de code; de cijfers, doelen en
 * benchmarks geeft PSV Tools elke keer mee.
 */

export { STANDAARD_OPTIMALISATIE };

/** De werkwijze uit Beheer (vaardigheden met de koppeling), of de standaard. */
export async function optimalisatieWerkwijze(): Promise<string> {
  const alle = await readVaardigheden().catch(() => []);
  return instructiesVan(vaardighedenMetKoppeling(alle, "paid-ads-optimalisatie")) ?? STANDAARD_OPTIMALISATIE;
}
