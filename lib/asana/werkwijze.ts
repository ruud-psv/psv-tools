import { instructiesVan, vaardighedenMetKoppeling } from "@/lib/assistent/vaardigheden";
import { readVaardigheden } from "@/lib/assistent/vaardigheden-store";

import { STANDAARD_FEEDBACK_WERKWIJZE } from "./mail-vaardigheden";

/**
 * De vaardigheden in Beheer > Assistent die de automaat van het Asana-testbord
 * volgt. Een wijziging in Beheer werkt binnen een halve minuut (de cache van
 * `readVaardigheden`).
 */

/** "Mail feedback verwerken" en andere vaardigheden met koppeling "mail-feedback"; zonder: de standaard. */
export async function feedbackWerkwijze(): Promise<string> {
  return instructiesVan(vaardighedenMetKoppeling(await readVaardigheden(), "mail-feedback")) ?? STANDAARD_FEEDBACK_WERKWIJZE;
}

/** "Mail concept maken" en andere vaardigheden met koppeling "mail-concept"; zonder: `null`, dan geen controle. */
export async function controleInstructies(): Promise<string | null> {
  return instructiesVan(vaardighedenMetKoppeling(await readVaardigheden(), "mail-concept"));
}
