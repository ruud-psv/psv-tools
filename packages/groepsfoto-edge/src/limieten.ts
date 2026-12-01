/**
 * Het dagplafond van de hele campagne: een teller in de privé opslag. Bunny
 * Storage kan niet atomair ophogen; twee gelijktijdige aanvragen kunnen
 * dezelfde stand lezen, dus de teller kan iets te laag uitvallen. Voor een
 * dagplafond is dat acceptabel: de harde grens is de bestedingslimiet op de
 * Replicate-sleutel.
 *
 * Er is bewust geen limiet per IP-adres: fans achter dezelfde provider of wifi
 * delen een adres en blokkeerden elkaar. Per fan geldt een maximum per sessie
 * in de widget, en het aantal sessies stelt Playable in.
 */

import type { Opslag } from "./opslag.ts";

/** De datum in Nederland, zodat "per dag" om middernacht hier omslaat. */
export function dagVan(nu: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nu));
}

export const tellerPad = (campagne: string, dag: string) => `tellers/${campagne}/${dag}.json`;

export interface DagTeller {
  /** Hoog op als er nog ruimte is; `false` als het plafond bereikt is. */
  reserveer(campagne: string, plafond: number, nu: number): Promise<boolean>;
}

export function opslagDagTeller(opslag: Opslag): DagTeller {
  return {
    async reserveer(campagne, plafond, nu) {
      const pad = tellerPad(campagne, dagVan(nu));
      const ruw = await opslag.leesTekst(pad);
      let aantal = 0;
      if (ruw) {
        try {
          aantal = Number((JSON.parse(ruw) as { aantal?: unknown }).aantal) || 0;
        } catch {
          aantal = 0;
        }
      }
      if (aantal >= plafond) return false;
      await opslag.schrijf(pad, JSON.stringify({ aantal: aantal + 1, bijgewerkt: new Date(nu).toISOString() }), "application/json");
      return true;
    },
  };
}
