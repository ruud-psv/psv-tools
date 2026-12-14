import { randomBytes } from "node:crypto";

import { ruimOudeBestandenOp, STANDAARD_TERUG, telOpPerUurEnDag, type Optelling } from "@/lib/gebruik/bijwerken";
import { leesDagBestanden, type DagCache } from "@/lib/gebruik/lezen";
import type { Periode } from "@/lib/gebruik/rapport";
import { blobGebruikStore, gebruikMap, type GebruikStore } from "@/lib/gebruik/store";
import { dagEnUur, dagPlus } from "@/lib/gebruik/tijd";

import type { ModelKeuze } from "./config";
import { maakModelRapport, telPromptsOp, voegModelTotalenSamen, type ModelDag, type ModelPrompt, type ModelRapport, type ModelTotaal, type RuwePrompts } from "./gebruik";

/**
 * Opslag van het modelgebruik, in een eigen map naast het gebruik:
 * `gebruik/model/` in productie, `gebruik-test/model/` in previews en lokaal.
 * Dezelfde opbouw en bewaartermijnen als het gebruik (`lib/gebruik/store.ts`):
 *
 * - `ruw/<dag>/<uur>/<tijd>-<willekeurig>.json`: één bestand per prompt. 30 dagen.
 * - `uur/<dag>/<uur>-<bronnen>.json`: de optelling van een uur. 30 dagen.
 * - `dag/<dag>.json`: de optelling van een dag. 25 maanden.
 * - `status.json`: wanneer de cron voor het laatst heeft bijgewerkt.
 *
 * De cron van het gebruik (`/api/cron/gebruik`) telt het elk kwartier op.
 */

export function modelStore(): GebruikStore {
  return blobGebruikStore(`${gebruikMap()}model/`);
}

/** Legt één prompt vast als eigen bestand, zodat schrijvers elkaar nooit in de weg zitten. */
export async function registreerPrompt(store: GebruikStore, prompt: ModelPrompt, nu = new Date()): Promise<void> {
  const { dag, uur } = dagEnUur(nu);
  const bestand: RuwePrompts = { prompts: [prompt] };
  await store.schrijf(`ruw/${dag}/${uur}/${nu.getTime()}-${randomBytes(4).toString("hex")}.json`, bestand);
}

const OPTELLING: Optelling<ModelTotaal> = {
  telUur: (bestanden) =>
    telPromptsOp(
      bestanden.flatMap((b) => {
        const ruw = b as RuwePrompts | null;
        return Array.isArray(ruw?.prompts) ? ruw.prompts : [];
      })
    ),
  voegSamen: voegModelTotalenSamen,
};

export interface ModelBijwerkStatus {
  bijgewerktOp: string;
  uren: number;
  dagen: string[];
}

export interface ModelVerslag {
  uren: string[];
  dagen: string[];
  opgeruimd: { ruw: number; dagen: number } | null;
}

/** De cron: prompts optellen tot uren en dagen, en 's nachts opruimen. Opnieuw draaien telt niets dubbel. */
export async function werkModelgebruikBij(
  store: GebruikStore,
  { nu = new Date(), terug = STANDAARD_TERUG, opruimen }: { nu?: Date; terug?: number; opruimen?: boolean } = {}
): Promise<ModelVerslag> {
  const { dag: vandaag, uur: ditUur } = dagEnUur(nu);
  const dagen = Array.from({ length: terug + 1 }, (_, i) => dagPlus(vandaag, -terug + i));
  const opgeteld = await telOpPerUurEnDag(store, OPTELLING, dagen);
  const gewijzigd = opgeteld.dagen.map((d) => d.dag);

  // Opruimen: één keer per nacht (de runs tussen 04.00 en 05.00 uur), of op verzoek.
  const opgeruimd = (opruimen ?? ditUur === "04") ? await ruimOudeBestandenOp(store, vandaag) : null;

  const status: ModelBijwerkStatus = { bijgewerktOp: nu.toISOString(), uren: opgeteld.uren.length, dagen: gewijzigd };
  await store.schrijf("status.json", status);
  return { uren: opgeteld.uren.map((t) => `${t.dag} ${t.uur}:00`), dagen: gewijzigd, opgeruimd };
}

const cache: DagCache<ModelDag> = new Map();

export async function leesModelRapport(
  store: GebruikStore,
  periode: Periode,
  keuzes: Record<string, ModelKeuze>,
  nu = new Date()
): Promise<{ rapport: ModelRapport; status: ModelBijwerkStatus | null }> {
  const { dag: vandaag } = dagEnUur(nu);
  const [{ dagen, metenSinds }, status] = await Promise.all([
    leesDagBestanden(store, vandaag, cache),
    store.lees<ModelBijwerkStatus>("status.json"),
  ]);
  return { rapport: maakModelRapport({ dagen, periode, vandaag, metenSinds, keuzes }), status };
}
