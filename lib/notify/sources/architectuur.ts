import type { ControleUitslag } from "../../beheer/architectuur/controle";
import { DIENSTEN } from "../../beheer/architectuur/register";
import type { Notification, NotificationSource } from "../types";

/**
 * Bron: een koppeling is stuk. De nachtelijke controle van Beheer >
 * Architectuur (`/api/cron/architectuur`) kon een dienst niet bereiken. Eén
 * melding per storing: zolang de dienst onafgebroken faalt, blijft de
 * `dedupeKey` gelijk (`storingSinds`). Een dienst die weer werkt en later
 * opnieuw faalt, is een nieuwe storing.
 *
 * Welk Teams-kanaal hem krijgt, stel je in bij Beheer > Meldingen, met een
 * route voor `architectuur.*`.
 */

export const TOPIC_STORING = "architectuur.koppeling.storing";
/** Een controle ouder dan dit is geen nieuws meer. */
const MAX_LEEFTIJD_MS = 26 * 60 * 60 * 1000;

export interface ArchitectuurBronDeps {
  leesControle: () => Promise<ControleUitslag>;
  basisUrl: string;
  now?: () => Date;
}

export function architectuurSource(deps: ArchitectuurBronDeps): NotificationSource {
  const now = deps.now ?? (() => new Date());
  return {
    id: "architectuur",
    async detect(): Promise<Notification[]> {
      const uitslag = await deps.leesControle();
      const meldingen: Notification[] = [];
      for (const [id, u] of Object.entries(uitslag)) {
        if (u.status !== "fout" || !u.storingSinds) continue;
        if (now().getTime() - new Date(u.gecontroleerd).getTime() > MAX_LEEFTIJD_MS) continue;
        const naam = DIENSTEN.find((d) => d.id === id)?.naam ?? id;
        const tools = DIENSTEN.find((d) => d.id === id)?.tools.length ?? 0;
        meldingen.push({
          topic: TOPIC_STORING,
          source: "architectuur",
          severity: "warning",
          title: `Koppeling met ${naam} werkt niet`,
          ...(u.melding ? { summary: u.melding } : {}),
          facts: [
            { label: "Mis sinds", value: new Date(u.storingSinds).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" }) },
            { label: "Tools die ervan afhangen", value: String(tools) },
          ],
          actions: [{ label: "Architectuur openen", url: `${deps.basisUrl}/dashboard/beheer?tab=architectuur` }],
          dedupeKey: `architectuur:storing:${id}:${u.storingSinds}`,
        });
      }
      return meldingen;
    },
  };
}
