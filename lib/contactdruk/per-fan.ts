import type { KalenderTaak } from "@/lib/asana/kalender";
import type { Advies } from "./advies";
import type { Doelgroep } from "./instellingen";

/**
 * "Mails per fan per dag": hoeveel mails een fan uit elke doelgroep op een dag
 * krijgt, volgens de analyse van Claude. Alleen direct contact telt. Puur, zodat
 * de pagina het ook kan rekenen (ook met de voorgestelde verschuivingen).
 */

/** Voor één fan op één dag: 1 is prima, 2 is veel, 3 of meer is te veel. */
export const FAN_GRENZEN = { veel: 2, teVeel: 3 } as const;

export type FanDruk = "geen" | "prima" | "veel" | "te-veel";

export function fanDruk(aantal: number): FanDruk {
  if (aantal <= 0) return "geen";
  if (aantal >= FAN_GRENZEN.teVeel) return "te-veel";
  if (aantal >= FAN_GRENZEN.veel) return "veel";
  return "prima";
}

/** Per doelgroep per dag de taak-ID's. Met `metVoorstel` staan verschoven taken op hun nieuwe dag. */
export function perFanPerDag(
  taken: KalenderTaak[],
  advies: Pick<Advies, "mails" | "verschuivingen">,
  doelgroepen: Doelgroep[],
  dagen: string[],
  metVoorstel = false
): Map<string, Map<string, string[]>> {
  const opMail = new Map(advies.mails.map((m) => [m.gid, m]));
  const naar = new Map(metVoorstel ? advies.verschuivingen.map((v) => [v.gid, v.naar]) : []);
  const uit = new Map(doelgroepen.map((d) => [d.naam, new Map(dagen.map((dag) => [dag, [] as string[]]))]));
  for (const t of taken) {
    const m = opMail.get(t.gid);
    if (!m?.direct) continue;
    const dag = naar.get(t.gid) ?? t.dag;
    for (const g of m.doelgroepen) uit.get(g)?.get(dag)?.push(t.gid);
  }
  return uit;
}

/** Per dag het hoogste aantal voor één doelgroep: wat de zwaarst belaste fan die dag krijgt. */
export function zwaarstePerDag(matrix: Map<string, Map<string, string[]>>, dagen: string[]): Map<string, { aantal: number; doelgroepen: string[] }> {
  const uit = new Map<string, { aantal: number; doelgroepen: string[] }>();
  for (const dag of dagen) {
    let aantal = 0;
    let groepen: string[] = [];
    for (const [groep, perDag] of matrix) {
      const n = perDag.get(dag)?.length ?? 0;
      if (n > aantal) {
        aantal = n;
        groepen = [groep];
      } else if (n === aantal && n > 0) groepen.push(groep);
    }
    uit.set(dag, { aantal, doelgroepen: groepen });
  }
  return uit;
}
