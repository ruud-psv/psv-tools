/**
 * Ontvangers en unieke klikken per mail uit Maileon, voor de tabel "Welke
 * mails droegen bij" (`mails.ts`). Over alle ontvangers, ook zonder SSO-id,
 * zoals bij DM Performance:
 *
 * - **Campagnes**: het totaal van de mail (`/reports/mailing_summaries`, 50
 *   per vraag). Elke keer opnieuw: dat zijn maar een paar vragen.
 * - **Automatische mails** (triggers en bevestigingsmails): per periode, want
 *   die gaan elke dag de deur uit (`/reports/recipients/count` en
 *   `/reports/clicks/unique/count`), tot en met de dag tot waar de klikken
 *   per mail zijn ingelezen. Een periode die al tot zijn eind geteld is, wordt
 *   niet opnieuw gevraagd.
 *
 * Opslag: `fans/<seizoen>/mails/cijfers.json`, los van de stand, zodat het
 * inlezen van de klikken er niet op wacht.
 */

import { isTrigger, leesAantal, metLimiet, periodeMs, type MaileonGet } from "../maileon/dm-performance";
import { leesResultaten } from "../maileon/rapport";
import { DOELEN, type SeizoenDoelen } from "./doelen";
import type { MailStand } from "./mails";
import { paden, type Opslag } from "./store";
import { eersteDag, laatsteDag } from "./tijd";

export interface Cijfers {
  ontvangers: number;
  /** Unieke klikken. */
  kliks: number;
}

export interface MailCijfers {
  versie: 1;
  seizoen: string;
  /** Campagnes: het totaal per mailing-ID. */
  campagnes: Record<string, Cijfers>;
  /** Automatische mails per periode (`seizoen` of `JJJJ-MM`), geteld tot en met `tot`. */
  perioden: Record<string, { tot: string; mails: Record<string, Cijfers> }>;
  bijgewerkt: string | null;
}

/** Waar de cijfers vandaan komen; in de tests een nep-bron. */
export interface CijferBron {
  /** Totalen van campagnes. Kent Maileon een mail niet, dan ontbreekt hij. */
  campagnes(ids: number[]): Promise<Map<number, Cijfers>>;
  /** Ontvangers en unieke klikken van één mail van `van` tot en met `tot` (Nederlandse tijd). */
  inPeriode(id: number, van: string, tot: string): Promise<Cijfers>;
}

const PER_VRAAG = 50;
const GELIJKTIJDIG = 5;

export function maileonCijferBron(get: MaileonGet): CijferBron {
  return {
    async campagnes(ids) {
      const uit = new Map<number, Cijfers>();
      for (let i = 0; i < ids.length; i += PER_VRAAG) {
        const xml = await get("/reports/mailing_summaries", ids.slice(i, i + PER_VRAAG).map((id): [string, string] => ["mailing_id", String(id)]));
        for (const r of leesResultaten(xml)) uit.set(r.mailingId, { ontvangers: r.ontvangers, kliks: r.uniekGeklikt });
      }
      return uit;
    },
    async inPeriode(id, van, tot) {
      const periode = periodeMs(van, tot);
      const tel = async (pad: string) =>
        leesAantal(
          await get(pad, [
            ["mailing_id", String(id)],
            ["from_date", String(periode.van)],
            ["to_date", String(periode.tot)],
          ])
        );
      const [ontvangers, kliks] = await Promise.all([tel("/reports/recipients/count"), tel("/reports/clicks/unique/count")]);
      return { ontvangers, kliks };
    },
  };
}

export function legeCijfers(seizoen: string): MailCijfers {
  return { versie: 1, seizoen, campagnes: {}, perioden: {}, bijgewerkt: null };
}

export async function leesCijfers(opslag: Opslag, seizoen: string): Promise<MailCijfers | null> {
  const bytes = await opslag.lees(paden.mailsCijfers(seizoen));
  if (!bytes) return null;
  try {
    const c = JSON.parse(bytes.toString("utf8")) as MailCijfers | null;
    return c && c.versie === 1 && c.campagnes && c.perioden ? c : null;
  } catch {
    console.error(`[fans-mails] ${paden.mailsCijfers(seizoen)} niet te lezen.`);
    return null;
  }
}

/** Van wanneer tot wanneer een periode loopt, binnen het seizoen en tot en met `tot`. */
export function periodeBereik(sleutel: string, seizoen: SeizoenDoelen, tot: string): { van: string; tot: string } {
  const min = (...dagen: string[]) => [...dagen].sort()[0];
  if (sleutel === "seizoen") return { van: seizoen.start, tot: min(seizoen.eind, tot) };
  const van = [eersteDag(sleutel), seizoen.start].sort()[1];
  return { van, tot: min(laatsteDag(sleutel), seizoen.eind, tot) };
}

export interface CijfersVerslag {
  /** Alles bij; anders was de tijd op. */
  klaar: boolean;
  /** Zoveel perioden zijn in deze run (deels) geteld. */
  perioden: number;
  /** De eerste fout bij het tellen; die mails volgen de volgende run. */
  fout: string | null;
}

/**
 * Werkt de cijfers bij voor de mails in de stand. Stopt met nieuwe vragen na
 * `deadline` (ms); wat dan af is, staat al in de opslag.
 */
export async function werkCijfersBij(opties: {
  opslag: Opslag;
  stand: MailStand;
  bron: CijferBron;
  nu: Date;
  deadline: number;
  doelen?: SeizoenDoelen[];
}): Promise<CijfersVerslag> {
  const { opslag, stand, bron, nu, deadline } = opties;
  const seizoen = (opties.doelen ?? DOELEN).find((d) => d.seizoen === stand.seizoen);
  if (!seizoen || !stand.tot) return { klaar: true, perioden: 0, fout: null };
  const tot = stand.tot;

  const cijfers = (await leesCijfers(opslag, stand.seizoen)) ?? legeCijfers(stand.seizoen);
  const bewaar = async () => {
    cijfers.bijgewerkt = nu.toISOString();
    await opslag.schrijf(paden.mailsCijfers(stand.seizoen), JSON.stringify(cijfers), "application/json");
  };
  const automatisch = (id: string) => isTrigger(stand.mails[id]?.type ?? "");
  let fout: string | null = null;
  const onthoud = (err: unknown) => {
    fout ??= err instanceof Error ? err.message : String(err);
  };

  // Campagnes: het totaal van elke mail.
  const campagnes = stand.index.map(String).filter((id) => !automatisch(id));
  if (campagnes.length) {
    try {
      const totalen = await bron.campagnes(campagnes.map(Number));
      cijfers.campagnes = Object.fromEntries([...totalen].map(([id, c]) => [String(id), c]));
      await bewaar();
    } catch (err) {
      onthoud(err);
    }
  }

  // Automatische mails per periode.
  let klaar = true;
  let perioden = 0;
  for (const sleutel of Object.keys(stand.perioden)) {
    const bereik = periodeBereik(sleutel, seizoen, tot);
    const ids = Object.keys(stand.perioden[sleutel].bereik).filter(automatisch);
    const bestaand = cijfers.perioden[sleutel];
    const zelfdeTot = bestaand?.tot === bereik.tot;
    const teDoen = zelfdeTot ? ids.filter((id) => !bestaand.mails[id]) : ids;
    if (teDoen.length === 0 && zelfdeTot) continue;
    if (Date.now() > deadline) {
      klaar = false;
      break;
    }

    const mails: Record<string, Cijfers> = zelfdeTot ? { ...bestaand.mails } : {};
    await metLimiet(teDoen, GELIJKTIJDIG, async (id) => {
      if (Date.now() > deadline) {
        klaar = false;
        return;
      }
      try {
        mails[id] = await bron.inPeriode(Number(id), bereik.van, bereik.tot);
      } catch (err) {
        onthoud(err);
      }
    });
    cijfers.perioden[sleutel] = { tot: bereik.tot, mails };
    perioden++;
    await bewaar();
    if (!klaar) break;
  }

  return { klaar, perioden, fout };
}
