import type { KalenderTaak } from "@/lib/asana/kalender";
import type { Advies } from "@/lib/contactdruk/advies";
import type { Doelgroep } from "@/lib/contactdruk/instellingen";
import { fanDruk, perFanPerDag, type FanDruk } from "@/lib/contactdruk/per-fan";
import type { Wedstrijd } from "@/lib/contactdruk/wedstrijden";

/**
 * De check op contactdruk in stap 1 van de Mail Briefer: hoeveel mails krijgt
 * een fan uit de gekozen doelgroepen op de verzenddag, met deze mail erbij?
 * Dezelfde telling als de pagina Contactdruk (`perFanPerDag`, uit het advies
 * van Claude over het productiebord), en de rustigste andere dagen in
 * dezelfde week. Alleen een waarschuwing: de collega mag de dag houden.
 */

export interface DoelgroepOpDag {
  doelgroep: string;
  /** Mails die al gepland staan, zonder deze. */
  aantal: number;
  /** De namen van die mails. */
  mails: string[];
}

export interface RustigeDag {
  dag: string;
  /** Wat de zwaarst belaste fan uit de gekozen doelgroepen die dag krijgt, met deze mail erbij. */
  aantal: number;
  druk: FanDruk;
  wedstrijden: string[];
}

export interface DrukCheck {
  dag: string;
  maandag: string;
  /** Met deze mail erbij, voor de zwaarst belaste gekozen doelgroep. */
  aantal: number;
  druk: FanDruk;
  perDoelgroep: DoelgroepOpDag[];
  wedstrijden: string[];
  /** Hooguit drie dagen in dezelfde week, vanaf vandaag, waarop het rustiger is. */
  rustig: RustigeDag[];
  /** Gekozen doelgroepen die Contactdruk niet kent: die tellen niet mee. */
  onbekend: string[];
}

export const MAX_RUSTIG = 3;

function wedstrijdTekst(w: Wedstrijd): string {
  return `${w.naam}${w.tijd ? ` (${w.tijd.replace(":", ".")} uur)` : ""}`;
}

export function checkDruk(args: {
  taken: KalenderTaak[];
  advies: Pick<Advies, "mails" | "verschuivingen">;
  doelgroepen: Doelgroep[];
  gekozen: string[];
  dag: string;
  /** De zeven dagen van de week, maandag eerst. */
  dagen: string[];
  vandaag: string;
  wedstrijden: Wedstrijd[];
}): DrukCheck {
  const bekend = new Set(args.doelgroepen.map((d) => d.naam));
  const gekozen = args.gekozen.filter((g) => bekend.has(g));
  const matrix = perFanPerDag(args.taken, args.advies, args.doelgroepen, args.dagen);
  const naam = new Map(args.taken.map((t) => [t.gid, t.naam]));
  const opDag = (dag: string) => gekozen.map((g) => matrix.get(g)?.get(dag) ?? []);
  // Met deze mail erbij: één meer voor elke gekozen doelgroep.
  const zwaarste = (dag: string) => (gekozen.length ? Math.max(...opDag(dag).map((gids) => gids.length)) + 1 : 1);
  const wedstrijdenOp = (dag: string) => args.wedstrijden.filter((w) => w.dag === dag).map(wedstrijdTekst);

  const aantal = zwaarste(args.dag);
  const rustig = args.dagen
    .filter((d) => d !== args.dag && d >= args.vandaag)
    .map((d) => ({ dag: d, aantal: zwaarste(d), wedstrijden: wedstrijdenOp(d) }))
    .filter((d) => d.aantal < aantal)
    // Minst druk eerst; bij gelijke drukte zo dicht mogelijk bij de gekozen dag.
    .sort((a, b) => a.aantal - b.aantal || afstand(a.dag, args.dag) - afstand(b.dag, args.dag) || a.dag.localeCompare(b.dag))
    .slice(0, MAX_RUSTIG)
    .map((d) => ({ ...d, druk: fanDruk(d.aantal) }));

  return {
    dag: args.dag,
    maandag: args.dagen[0],
    aantal,
    druk: fanDruk(aantal),
    perDoelgroep: gekozen.map((g) => {
      const gids = matrix.get(g)?.get(args.dag) ?? [];
      return { doelgroep: g, aantal: gids.length, mails: gids.map((gid) => naam.get(gid) ?? gid) };
    }),
    wedstrijden: wedstrijdenOp(args.dag),
    rustig,
    onbekend: args.gekozen.filter((g) => !bekend.has(g)),
  };
}

function afstand(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`));
}
