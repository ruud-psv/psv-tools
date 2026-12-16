import type { ControleUitslag } from "../../beheer/architectuur/controle";
import type { PakketRapport } from "../../beheer/architectuur/pakketten";
import { DIENSTEN } from "../../beheer/architectuur/register";
import type { Notification, NotificationSource } from "../types";

/**
 * Bron: een koppeling is stuk. De nachtelijke controle van Beheer >
 * Architectuur (`/api/cron/architectuur`) kon een dienst niet bereiken. Eén
 * melding per storing: zolang de dienst onafgebroken faalt, blijft de
 * `dedupeKey` gelijk (`storingSinds`). Een dienst die weer werkt en later
 * opnieuw faalt, is een nieuwe storing.
 *
 * Daarnaast: ernstige lekken (kritiek of hoog) in npm-pakketten die live
 * meedraaien. Eén melding per set lekken: pas als er een lek bijkomt of
 * verdwijnt, volgt een nieuwe melding.
 *
 * Welk Teams-kanaal hem krijgt, stel je in bij Beheer > Meldingen, met een
 * route voor `architectuur.*`.
 */

export const TOPIC_STORING = "architectuur.koppeling.storing";
export const TOPIC_LEK = "architectuur.pakket.lek";
/** Een controle ouder dan dit is geen nieuws meer. */
const MAX_LEEFTIJD_MS = 26 * 60 * 60 * 1000;

export interface ArchitectuurBronDeps {
  leesControle: () => Promise<ControleUitslag>;
  leesPakketten?: () => Promise<PakketRapport | null>;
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
      const rapport = await deps.leesPakketten?.().catch(() => null);
      if (rapport && now().getTime() - new Date(rapport.gecontroleerd).getTime() <= MAX_LEEFTIJD_MS) {
        const ernstig = rapport.lekken.filter((l) => l.productie && (l.ernst === "kritiek" || l.ernst === "hoog"));
        if (ernstig.length) {
          const kritiek = ernstig.filter((l) => l.ernst === "kritiek").length;
          const pakketten = [...new Set(ernstig.map((l) => l.naam))];
          const ids = [...new Set(ernstig.map((l) => `${l.id}:${l.naam}`))].sort().join(",");
          meldingen.push({
            topic: TOPIC_LEK,
            source: "architectuur",
            severity: kritiek ? "error" : "warning",
            title: `${ernstig.length} ernstige ${ernstig.length === 1 ? "lek" : "lekken"} in pakketten die live draaien`,
            summary: `In ${pakketten.slice(0, 6).join(", ")}${pakketten.length > 6 ? ` en ${pakketten.length - 6} meer` : ""}.`,
            facts: [
              { label: "Kritiek", value: String(kritiek) },
              { label: "Hoog", value: String(ernstig.length - kritiek) },
            ],
            actions: [{ label: "Pakketten openen", url: `${deps.basisUrl}/dashboard/beheer?tab=architectuur` }],
            dedupeKey: `architectuur:lekken:${hash(ids)}`,
          });
        }
      }
      return meldingen;
    },
  };
}

/** Korte, vaste hash van een tekst (FNV-1a), voor de dedupeKey. */
function hash(tekst: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < tekst.length; i++) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}
