import { AUTOMATISCH, type Analyse } from "../../yves/analyse";
import type { Notification, NotificationSource } from "../types";

/**
 * Bron: de analyse van elke ochtend voor `/yves/paid-ads` is klaar. Eén
 * melding per analyse, met hoeveel aanbevelingen er klaarstaan en een knop
 * naar de werklijst. Alleen de automatische analyse, en alleen als hij vers
 * is: een analyse met de knop meldt niets.
 *
 * Welk Teams-kanaal hem krijgt, stel je in bij Beheer > Meldingen, met een
 * route voor `paid-ads.*`.
 */

export const TOPIC_ANALYSE = "paid-ads.analyse.klaar";
/** Ouder dan dit is geen nieuws meer. */
const MAX_LEEFTIJD_MS = 20 * 60 * 60 * 1000;
const MAX_SAMENVATTING = 500;

export interface PaidAdsBronDeps {
  leesAnalyse: () => Promise<Analyse | null>;
  basisUrl: string;
  now?: () => Date;
}

export function paidAdsSource(deps: PaidAdsBronDeps): NotificationSource {
  const now = deps.now ?? (() => new Date());
  return {
    id: "paid-ads",
    async detect(): Promise<Notification[]> {
      const a = await deps.leesAnalyse();
      if (!a || a.door !== AUTOMATISCH) return [];
      if (now().getTime() - new Date(a.gemaakt).getTime() > MAX_LEEFTIJD_MS) return [];

      const open = a.aanbevelingen.filter((x) => x.status === "open");
      const doorvoeren = open.filter((x) => x.uitvoering === "doorvoeren").length;
      const samenvatting =
        a.samenvatting.length > MAX_SAMENVATTING ? `${a.samenvatting.slice(0, MAX_SAMENVATTING - 1)}…` : a.samenvatting;
      return [
        {
          topic: TOPIC_ANALYSE,
          source: "paid-ads",
          severity: "info",
          title: open.length
            ? `Paid Ads: ${open.length} aanbeveling${open.length === 1 ? "" : "en"} voor vandaag`
            : "Paid Ads: geen aanbevelingen vandaag",
          ...(samenvatting ? { summary: samenvatting.replace(/\*\*/g, "") } : {}),
          facts: [
            { label: "Aanbevelingen", value: String(open.length) },
            { label: "Doorvoeren kan", value: String(doorvoeren) },
            { label: "Adviezen voor opdrachtgevers", value: String(a.adviezen.length) },
          ],
          actions: [{ label: "Werklijst openen", url: `${deps.basisUrl}/yves/paid-ads` }],
          dedupeKey: `paid-ads:analyse:${a.id}`,
        },
      ];
    },
  };
}
