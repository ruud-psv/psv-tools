/**
 * De dagelijkse telling van Active & Engaged Fans.
 *
 * 1. **Maileon**: de klikken van elke dag die nog niet is ingelezen, tot en met
 *    vandaag. Vandaag telt mee maar blijft open: de volgende run leest hem
 *    opnieuw, helemaal. De eerste keer is dat alles vanaf 1 juli; past dat niet
 *    in één run, dan gaat de volgende verder waar deze stopte.
 * 2. **MijnPSV (BlueConic)**: alle profielen waarvan de meest recente
 *    SSO-login op of na de vorige keer lezen valt. Elk profiel telt in de maand
 *    van die login. Alleen de maanden waarin gelezen is, zijn compleet. Past het
 *    segment niet in één run, dan gaat de volgende run verder met de cursor van
 *    BlueConic. Wat al gelezen is, telt meteen mee.
 * 3. **De stand van vandaag**: per bron het aantal fans in de maand en in het
 *    seizoen, de overlap, en het ontdubbelde totaal.
 *
 * Alleen als Maileon bij is, komt er een stand: een halve backfill zou een te
 * laag cijfer opleveren.
 */

import { doelenVoor, DOELEN, type SeizoenDoelen } from "./doelen";
import { zonderLegeMijnpsv } from "./herstel";
import type { MaileonKlikken } from "./maileon";
import { maakSet, normaliseerSso, overlap, voegSamen, LEGE_SET, type FanSet } from "./sets";
import { leesHistorie, leesSet, schrijfHistorie, schrijfSet, type BronSleutel, type Opslag } from "./store";
import { amsterdamDag, maandenTussen, maandVan, plusDagen } from "./tijd";
import { legeHistorie, type DagStand, type SegmentVoortgang, type Telling } from "./types";

export interface MijnpsvProfiel {
  sso: string;
  /** SSO Ingelogd Datum (meest recent), als `JJJJ-MM-DD` in Nederlandse tijd. */
  laatsteLogin: string;
}

export interface MijnpsvDeel {
  /** Profielen met een SSO-id en een meest recente SSO-login op of na `sinds`, uit dit deel. */
  profielen: MijnpsvProfiel[];
  /** Tot waar het segment nu gelezen is. */
  voortgang: SegmentVoortgang;
  /** Het hele segment is gelezen. */
  klaar: boolean;
}

/** BlueConic: het segment lezen vanaf `vanaf` (of vanaf het begin), zo ver als in de run past. */
export interface MijnpsvBron {
  lees(sinds: string, vanaf: SegmentVoortgang | null): Promise<MijnpsvDeel>;
}

export class FansFout extends Error {}

export interface MijnpsvVerslag {
  sinds: string;
  /** Profielen met een login op of na `sinds`, uit deze run. */
  fans: number;
  /** Profielen gelezen in deze run, en in de hele lezing tot nu toe. */
  dezeRun: number;
  gelezen: number;
  /** Het aantal profielen in het segment volgens BlueConic. */
  totaal: number | null;
  /** Het hele segment is gelezen; anders gaat de volgende run verder. */
  klaar: boolean;
}

export interface FansRunVerslag {
  seizoen: string;
  vandaag: string;
  maileon: { dagen: string[]; tot: string | null; klaar: boolean; endpoint: string | null };
  mijnpsv: MijnpsvVerslag | { fout: string } | null;
  stand: DagStand | null;
}

export async function fansRun(opties: {
  opslag: Opslag;
  maileon: MaileonKlikken;
  mijnpsv: MijnpsvBron | null;
  nu: Date;
  budgetMs: number;
  doelen?: SeizoenDoelen[];
}): Promise<FansRunVerslag> {
  const { opslag, maileon, mijnpsv, nu, budgetMs } = opties;
  const begin = Date.now();
  const vandaag = amsterdamDag(nu);
  const seizoen = doelenVoor(vandaag, opties.doelen ?? DOELEN);
  if (!seizoen) throw new FansFout(`Er zijn geen doelen voor het seizoen van ${vandaag}. Voeg ze toe in lib/fans/doelen.ts.`);

  const historie = (await leesHistorie(opslag, seizoen.seizoen)) ?? legeHistorie(seizoen.seizoen);

  // Sets: pas laden als ze nodig zijn, en alleen terugschrijven wat veranderde.
  const sets = new Map<string, FanSet>();
  const gewijzigd = new Set<string>();
  const sleutel = (bron: BronSleutel, s: string) => `${bron}|${s}`;
  async function set(bron: BronSleutel, s: string): Promise<FanSet> {
    const k = sleutel(bron, s);
    if (!sets.has(k)) sets.set(k, await leesSet(opslag, seizoen!.seizoen, bron, s));
    return sets.get(k)!;
  }
  async function voegToe(bron: BronSleutel, s: string, nieuw: FanSet): Promise<void> {
    if (nieuw.count === 0) return;
    sets.set(sleutel(bron, s), voegSamen(await set(bron, s), nieuw));
    gewijzigd.add(sleutel(bron, s));
  }

  // 1. Maileon
  const eind = vandaag < seizoen.eind ? vandaag : seizoen.eind;
  const gedaan: string[] = [];
  let klaar = true;
  for (let dag = historie.maileon.tot ? plusDagen(historie.maileon.tot, 1) : seizoen.start; dag <= eind; dag = plusDagen(dag, 1)) {
    if (Date.now() - begin > budgetMs) {
      klaar = false;
      break;
    }
    const nieuw = maakSet(await maileon.klikkersOpDag(dag), dag);
    await voegToe("maileon", "seizoen", nieuw);
    await voegToe("maileon", maandVan(dag), nieuw);
    if (dag < vandaag) historie.maileon.tot = dag;
    gedaan.push(dag);
  }
  historie.maileon.endpoint = maileon.endpoint() ?? historie.maileon.endpoint;

  // Per maand het aantal Maileon-fans, voor de vergelijking met de filters in
  // Maileon: de maanden van deze run, en die nog geen aantal hebben.
  const maileonMaanden = (historie.maileonMaanden ??= {});
  const aangeraakt = new Set(gedaan.map(maandVan));
  const totDag = gedaan.at(-1) ?? historie.maileon.tot;
  for (const m of totDag ? maandenTussen(seizoen.start, totDag) : []) {
    if (aangeraakt.has(m) || maileonMaanden[m] == null) maileonMaanden[m] = (await set("maileon", m)).count;
  }

  // Herstel: een stand met 0 MijnPSV-fans was een lege BlueConic-uitkomst. Is
  // de seizoensset leeg, dan begint MijnPSV opnieuw vanaf het begin.
  historie.dagen = historie.dagen.map(zonderLegeMijnpsv);
  if (historie.mijnpsv.laatste && (await set("mijnpsv", "seizoen")).count === 0) {
    historie.mijnpsv = { maanden: [], laatste: null };
  }

  // 2. MijnPSV: het hele segment, zo nodig verdeeld over meer runs. Wat een run
  // leest, gaat meteen de sets in: dat zijn echte logins, ook als de lezing
  // daarna stukloopt. De lezing telt pas als klaar als het hele segment gelezen is.
  let mijnpsvVerslag: FansRunVerslag["mijnpsv"] = null;
  if (klaar && mijnpsv) {
    const lezing = historie.mijnpsv.bezig ?? null;
    const sinds = lezing?.sinds ?? historie.mijnpsv.laatste ?? seizoen.start;
    const begonnen = lezing?.begonnen ?? vandaag;
    try {
      const deel = await mijnpsv.lees(sinds, lezing);
      const perMaand = new Map<string, string[]>();
      const seizoenIds: string[] = [];
      for (const p of deel.profielen) {
        const id = normaliseerSso(p.sso);
        if (!id || p.laatsteLogin < seizoen.start || p.laatsteLogin > eind) continue;
        seizoenIds.push(id);
        const m = maandVan(p.laatsteLogin);
        const lijst = perMaand.get(m);
        if (lijst) lijst.push(id);
        else perMaand.set(m, [id]);
      }
      await voegToe("mijnpsv", "seizoen", maakSet(seizoenIds, vandaag));
      for (const [m, ids] of perMaand) await voegToe("mijnpsv", m, maakSet(ids, vandaag));
      if (deel.klaar) {
        historie.mijnpsv.laatste = begonnen;
        for (const m of new Set([maandVan(begonnen), maandVan(vandaag)])) {
          if (!historie.mijnpsv.maanden.includes(m)) historie.mijnpsv.maanden.push(m);
        }
        delete historie.mijnpsv.bezig;
      } else {
        historie.mijnpsv.bezig = { ...deel.voortgang, sinds, begonnen };
      }
      mijnpsvVerslag = {
        sinds,
        fans: deel.profielen.length,
        dezeRun: deel.voortgang.gelezen - (lezing?.gelezen ?? 0),
        gelezen: deel.voortgang.gelezen,
        totaal: deel.voortgang.totaal,
        klaar: deel.klaar,
      };
    } catch (err) {
      // Na een fout begint de volgende lezing opnieuw: een cursor van een
      // mislukte lezing is niet te vertrouwen.
      delete historie.mijnpsv.bezig;
      mijnpsvVerslag = { fout: err instanceof Error ? err.message : String(err) };
    }
  }

  // 3. De stand van vandaag
  let stand: DagStand | null = null;
  if (klaar) {
    const maand = maandVan(vandaag);
    // Mislukte BlueConic vandaag, dan de stand van de vorige keer lezen: een dag
    // achter is beter dan geen totaal. De maand telt alleen als er in die maand
    // gelezen is.
    const telling = (ml: FanSet, bc: FanSet | null): Telling => {
      if (!bc) return { maileon: ml.count, mijnpsv: null, overlap: null, totaal: null };
      const dubbel = overlap(ml, bc);
      return { maileon: ml.count, mijnpsv: bc.count, overlap: dubbel, totaal: ml.count + bc.count - dubbel };
    };
    const bcMaand = mijnpsv && historie.mijnpsv.maanden.includes(maand) ? await set("mijnpsv", maand) : null;
    const bcSeizoen = mijnpsv && historie.mijnpsv.laatste ? await set("mijnpsv", "seizoen") : null;
    stand = {
      datum: vandaag,
      engaged: { maand, ...telling(await set("maileon", maand), bcMaand) },
      active: telling(await set("maileon", "seizoen"), bcSeizoen),
    };
    historie.dagen = [...historie.dagen.filter((d) => d.datum !== vandaag), stand].sort((a, b) => (a.datum < b.datum ? -1 : 1));
    historie.bijgewerkt = nu.toISOString();
  }

  // Eerst de sets, dan de historie: die mag nooit verder zijn dan de sets.
  for (const k of gewijzigd) {
    const [bron, s] = k.split("|") as [BronSleutel, string];
    await schrijfSet(opslag, seizoen.seizoen, bron, s, sets.get(k) ?? LEGE_SET);
  }
  await schrijfHistorie(opslag, historie);

  return {
    seizoen: seizoen.seizoen,
    vandaag,
    maileon: { dagen: gedaan, tot: historie.maileon.tot, klaar, endpoint: historie.maileon.endpoint },
    mijnpsv: mijnpsvVerslag,
    stand,
  };
}
