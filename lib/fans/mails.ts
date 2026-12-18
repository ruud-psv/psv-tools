/**
 * Welke mails droegen bij aan Active & Engaged Fans. Per mail, per maand en
 * over het seizoen:
 *
 * - **Bereik**: hoeveel fans (met een SSO-id) op de mail klikten.
 * - **Eerste klik**: voor hoeveel fans dit de eerste mail was waarop ze in die
 *   maand (of in het seizoen) klikten. Zo telt elke fan één keer, en is de
 *   som over alle mails het aantal fans uit Maileon in die periode. Logins op
 *   MijnPSV tellen hier niet mee: BlueConic bewaart alleen de laatste
 *   logindatum, dus een login is niet voor of na een klik te zetten.
 *
 * Los van de telling (`run.ts`), met een eigen slot en eigen opslag: gaat hier
 * iets mis, dan blijven de doelcijfers kloppen. Alleen afgesloten dagen (tot
 * en met gisteren), en alleen dagen die de telling al gelezen heeft: of een
 * klik de eerste was, volgt uit de eerste dag per fan in de sets van de
 * telling. De eerste keer leest hij het seizoen vanaf 1 juli, over meer runs.
 *
 * Opslag (`store.ts`, onder `fans/<seizoen>/mails/`): `stand.json` met de
 * aantallen, en per maand en voor het seizoen een set met per fan en mail één
 * record: de 48-bits hash van het SSO-id, met in de onderste 16 bits de plek
 * van de mail in `index`. Geen SSO-id's.
 */

import { IndexBuilder, dayAt, dayOf, isoToDay } from "../database/index-format";
import { alleMailings, isTrigger, metLimiet, type MaileonGet } from "../maileon/dm-performance";
import { MaileonFout } from "../maileon/rapport";
import { doelenVoor, DOELEN, type SeizoenDoelen } from "./doelen";
import type { Klik } from "./maileon";
import type { MailCijfers } from "./mails-cijfers";
import { LEGE_SET, naarBytes, uitBytes, type FanSet } from "./sets";
import { leesHistorie, leesSet, paden, type Opslag } from "./store";
import { amsterdamDag, maandVan, plusDagen } from "./tijd";

export const SEIZOEN = "seizoen";
/** Zoveel mails passen in de 16 bits van een record. */
const MAX_MAILS = 0x10000;

export class MailsFout extends Error {}

export interface MailInfo {
  naam: string;
  /** Het type in Maileon: `regular`, `trigger`, `doi`, … */
  type: string;
  /** Verzendmoment zoals Maileon het geeft, of `null` bij automatische mails. */
  verzonden: string | null;
}

export interface PeriodeTelling {
  /** Per mailing-ID: fans die erop klikten. */
  bereik: Record<string, number>;
  /** Per mailing-ID: fans voor wie dit de eerste klik in de periode was. */
  eersteKlik: Record<string, number>;
}

export interface MailStand {
  versie: 1;
  seizoen: string;
  /** De laatste dag waarvan de klikken per mail zijn ingelezen. */
  tot: string | null;
  /** Het mailing-ID op elke plek; de plek staat in de onderste 16 bits van een record. */
  index: number[];
  /** Naam, type en verzendmoment per mailing-ID, uit Maileon. */
  mails: Record<string, MailInfo>;
  /** Per maand (`JJJJ-MM`) en voor het seizoen (`seizoen`). */
  perioden: Record<string, PeriodeTelling>;
  /** Klikken zonder mail in het rapport; die tellen niet mee. */
  zonderMail: number;
  bijgewerkt: string | null;
}

export function legeStand(seizoen: string): MailStand {
  return { versie: 1, seizoen, tot: null, index: [], mails: {}, perioden: {}, zonderMail: 0, bijgewerkt: null };
}

export async function leesStand(opslag: Opslag, seizoen: string): Promise<MailStand | null> {
  const bytes = await opslag.lees(paden.mailsStand(seizoen));
  if (!bytes) return null;
  const s = JSON.parse(bytes.toString("utf8")) as MailStand | null;
  if (!s || s.versie !== 1 || !Array.isArray(s.index)) throw new MailsFout(`${paden.mailsStand(seizoen)} heeft niet de verwachte vorm.`);
  return s;
}

/* ---------- Records: fan en mail ---------- */

/** Gesorteerd, en elk record (fan én mail) één keer. */
function uniek(set: FanSet): FanSet {
  if (set.count < 2) return set;
  const uit = new Uint32Array(set.count * 2);
  let n = 0;
  for (let i = 0; i < set.count; i++) {
    const lo = set.words[i * 2];
    const hi = set.words[i * 2 + 1];
    if (n > 0 && uit[(n - 1) * 2] === lo && uit[(n - 1) * 2 + 1] === hi) continue;
    uit[n * 2] = lo;
    uit[n * 2 + 1] = hi;
    n++;
  }
  return { words: uit.slice(0, n * 2), count: n };
}

/** Records uit paren van SSO-id en plek. */
export function maakRecords(paren: Iterable<[string, number]>): FanSet {
  const builder = new IndexBuilder();
  for (const [sso, plek] of paren) builder.add(sso, plek);
  return uniek(builder.finish());
}

/** Alle records uit deze sets samen, gesorteerd en elk één keer. */
export function voegRecordsSamen(...sets: FanSet[]): FanSet {
  const vol = sets.filter((s) => s.count > 0);
  if (vol.length === 0) return LEGE_SET;
  if (vol.length === 1) return vol[0];
  const totaal = vol.reduce((n, s) => n + s.count, 0);
  const words = new Uint32Array(totaal * 2);
  let plek = 0;
  for (const s of vol) {
    words.set(s.words.subarray(0, s.count * 2), plek);
    plek += s.count * 2;
  }
  new BigUint64Array(words.buffer).sort();
  return uniek({ words, count: totaal });
}

/** Per plek het aantal fans. */
export function perPlek(set: FanSet): Map<number, number> {
  const uit = new Map<number, number>();
  for (let i = 0; i < set.count; i++) {
    const plek = dayAt(set, i);
    uit.set(plek, (uit.get(plek) ?? 0) + 1);
  }
  return uit;
}

/* ---------- Eén dag ---------- */

/**
 * Per fan de eerste klik van de dag: de vroegste, en bij gelijk moment of
 * zonder moment de mail met het laagste ID. Alleen klikken met een mail.
 */
export function eersteKlikken(klikken: Klik[]): Map<string, number> {
  const beste = new Map<string, Klik>();
  for (const k of klikken) {
    if (k.mailing == null) continue;
    const nu = beste.get(k.sso);
    if (!nu) {
      beste.set(k.sso, k);
      continue;
    }
    const a = k.moment ?? Number.POSITIVE_INFINITY;
    const b = nu.moment ?? Number.POSITIVE_INFINITY;
    if (a < b || (a === b && k.mailing < nu.mailing!)) beste.set(k.sso, k);
  }
  return new Map([...beste].map(([sso, k]) => [sso, k.mailing!]));
}

/* ---------- De run ---------- */

export interface MailsVerslag {
  seizoen: string;
  vandaag: string;
  /** De dagen die deze run las. */
  dagen: string[];
  tot: string | null;
  /** Bij tot en met de laatste dag die nu kan. */
  klaar: boolean;
  /** Waarom er niets te doen was, als dat zo is. */
  reden: string | null;
  /** Een fout bij het ophalen van de namen; de aantallen staan er wel. */
  namenFout: string | null;
}

/**
 * De laatste dag die nu ingelezen kan worden: tot en met gisteren, en niet
 * verder dan de dag na de laatste die de telling helemaal las.
 */
export function grensVoor(maileonTot: string, vandaag: string, seizoenEind: string): string {
  return [plusDagen(maileonTot, 1), plusDagen(vandaag, -1), seizoenEind].sort()[0];
}

/** Zo vaak bewaart een run wat hij gelezen heeft, zodat een afgebroken run niet alles kwijt is. */
const BEWAAR_ELKE_MS = 60_000;

export async function mailsRun(opties: {
  opslag: Opslag;
  maileon: { klikkenOpDag(dag: string): Promise<Klik[]> };
  /** Naam, type en verzendmoment van mails; zonder blijven de namen leeg. */
  mailInfo?: (vanaf: string) => Promise<Map<number, MailInfo>>;
  /** Naam en type van één mail, voor oudere mails die niet in `mailInfo` staan; `null` als hij niet meer bestaat. */
  mailNaam?: (id: number) => Promise<MailInfo | null>;
  nu: Date;
  budgetMs: number;
  doelen?: SeizoenDoelen[];
  /** Tussendoor bewaren na zoveel ms; 0 is na elke dag. */
  bewaarElkeMs?: number;
}): Promise<MailsVerslag> {
  const { opslag, maileon, nu, budgetMs } = opties;
  const bewaarElkeMs = opties.bewaarElkeMs ?? BEWAAR_ELKE_MS;
  const begin = Date.now();
  const vandaag = amsterdamDag(nu);
  const seizoen = doelenVoor(vandaag, opties.doelen ?? DOELEN);
  if (!seizoen) throw new MailsFout(`Er zijn geen doelen voor het seizoen van ${vandaag}. Voeg ze toe in lib/fans/doelen.ts.`);
  const verslag = (stand: MailStand, dagen: string[], klaar: boolean, reden: string | null, namenFout: string | null = null): MailsVerslag => ({
    seizoen: seizoen.seizoen,
    vandaag,
    dagen,
    tot: stand.tot,
    klaar,
    reden,
    namenFout,
  });

  const stand = (await leesStand(opslag, seizoen.seizoen)) ?? legeStand(seizoen.seizoen);
  const historie = await leesHistorie(opslag, seizoen.seizoen);
  if (!historie?.maileon.tot) return verslag(stand, [], true, "De telling heeft Maileon nog niet ingelezen.");

  const grens = grensVoor(historie.maileon.tot, vandaag, seizoen.eind);

  // Sets: die van de telling (alleen lezen) en die van de mails (lezen en schrijven).
  const telling = new Map<string, FanSet>();
  async function tellingSet(sleutel: string): Promise<FanSet> {
    if (!telling.has(sleutel)) telling.set(sleutel, await leesSet(opslag, seizoen!.seizoen, "maileon", sleutel));
    return telling.get(sleutel)!;
  }
  // De nieuwe records per periode; bij het bewaren in één keer bij de opgeslagen set.
  const nieuweRecords = new Map<string, FanSet[]>();
  const opgeslagenSets = new Map<string, FanSet>();
  async function opgeslagen(sleutel: string): Promise<FanSet> {
    if (!opgeslagenSets.has(sleutel)) {
      const bytes = await opslag.lees(paden.mailsSet(seizoen!.seizoen, sleutel));
      opgeslagenSets.set(sleutel, bytes ? uitBytes(new Uint8Array(bytes)) : LEGE_SET);
    }
    return opgeslagenSets.get(sleutel)!;
  }

  const plekken = new Map(stand.index.map((id, plek) => [id, plek]));
  function plekVan(mailing: number): number {
    let plek = plekken.get(mailing);
    if (plek == null) {
      plek = stand.index.length;
      if (plek >= MAX_MAILS) throw new MailsFout(`Meer dan ${MAX_MAILS} mails in één seizoen; de bijdrage per mail is gestopt.`);
      stand.index.push(mailing);
      plekken.set(mailing, plek);
    }
    return plek;
  }
  const periode = (sleutel: string): PeriodeTelling => (stand.perioden[sleutel] ??= { bereik: {}, eersteKlik: {} });

  /**
   * De nieuwe records bij de sets, het bereik daaruit opnieuw, en dan de stand.
   * Eerst de sets, dan de stand: die mag nooit verder zijn dan de sets. Wordt
   * de run daartussen afgebroken, dan leest de volgende die dagen opnieuw: het
   * bereik telt dan niet dubbel (sets), en de eerste klikken staan nog niet in
   * de stand.
   */
  async function bewaar(): Promise<void> {
    for (const [sleutel, lijst] of nieuweRecords) {
      const set = voegRecordsSamen(await opgeslagen(sleutel), ...lijst);
      await opslag.schrijf(paden.mailsSet(seizoen!.seizoen, sleutel), naarBytes(set), "application/octet-stream");
      opgeslagenSets.set(sleutel, set);
      const bereik: Record<string, number> = {};
      for (const [plek, n] of perPlek(set)) bereik[String(stand.index[plek])] = n;
      periode(sleutel).bereik = bereik;
    }
    nieuweRecords.clear();
    stand.bijgewerkt = nu.toISOString();
    await opslag.schrijf(paden.mailsStand(seizoen!.seizoen), JSON.stringify(stand), "application/json");
    laatstBewaard = Date.now();
  }

  const dagen: string[] = [];
  let klaar = true;
  let laatstBewaard = Date.now();
  let onbewaard = 0;
  try {
    for (let dag = stand.tot ? plusDagen(stand.tot, 1) : seizoen.start; dag <= grens; dag = plusDagen(dag, 1)) {
      if (Date.now() - begin > budgetMs) {
        klaar = false;
        break;
      }
      const klikken = await maileon.klikkenOpDag(dag);
      const metMail = klikken.filter((k) => k.mailing != null);
      if (klikken.length > 0 && metMail.length === 0) {
        throw new MailsFout(`Maileon gaf bij de klikken van ${dag} geen mail mee; de bijdrage per mail kan niet geteld worden.`);
      }

      // Bereik: per fan en mail één record, in de maand en in het seizoen. Eerst, want
      // een plek toewijzen kan mislukken, en dan mag er van deze dag nog niets geteld zijn.
      const nieuw = maakRecords(metMail.map((k): [string, number] => [k.sso, plekVan(k.mailing!)]));

      // Eerste klik: de fan staat nog niet in de set van de telling, of pas vanaf vandaag.
      const maand = maandVan(dag);
      const dagnummer = isoToDay(dag);
      const maandSet = await tellingSet(maand);
      const seizoenSet = await tellingSet(SEIZOEN);
      for (const [sso, mailing] of eersteKlikken(metMail)) {
        const id = String(mailing);
        const inMaand = dayOf(maandSet, sso);
        if (inMaand < 0 || inMaand >= dagnummer) periode(maand).eersteKlik[id] = (periode(maand).eersteKlik[id] ?? 0) + 1;
        const inSeizoen = dayOf(seizoenSet, sso);
        if (inSeizoen < 0 || inSeizoen >= dagnummer) periode(SEIZOEN).eersteKlik[id] = (periode(SEIZOEN).eersteKlik[id] ?? 0) + 1;
      }

      for (const sleutel of [maand, SEIZOEN]) {
        const lijst = nieuweRecords.get(sleutel);
        if (lijst) lijst.push(nieuw);
        else nieuweRecords.set(sleutel, [nieuw]);
      }
      stand.zonderMail += klikken.length - metMail.length;
      stand.tot = dag;
      dagen.push(dag);
      onbewaard++;
      if (Date.now() - laatstBewaard >= bewaarElkeMs) {
        await bewaar();
        onbewaard = 0;
      }
    }
  } catch (err) {
    // Wat voor de fout gelezen is, klopt: dat bewaren, dan de fout doorgeven.
    if (onbewaard > 0) await bewaar();
    throw err;
  }

  // Namen van mails die er nog geen hebben. Mislukt dat, dan staan de aantallen er wel.
  let namenFout: string | null = null;
  const zonderNaam = stand.index.filter((id) => !stand.mails[String(id)]);
  if (zonderNaam.length && opties.mailInfo) {
    try {
      const info = await opties.mailInfo(plusDagen(seizoen.start, -60));
      for (const id of zonderNaam) {
        const i = info.get(id);
        if (i) stand.mails[String(id)] = i;
      }
    } catch (err) {
      namenFout = err instanceof Error ? err.message : String(err);
    }
  }
  // Oudere mails die nog klikken krijgen: per mail. Bestaat hij niet meer, dan niet elke run opnieuw vragen.
  const nogZonder = stand.index.filter((id) => !stand.mails[String(id)]).slice(0, MAX_NAMEN_PER_RUN);
  if (nogZonder.length && opties.mailNaam) {
    const mailNaam = opties.mailNaam;
    await metLimiet(nogZonder, 4, async (id) => {
      try {
        stand.mails[String(id)] = (await mailNaam(id)) ?? ONBEKENDE_MAIL;
      } catch (err) {
        namenFout ??= err instanceof Error ? err.message : String(err);
      }
    });
  }

  await bewaar();
  const volgende = stand.tot ? plusDagen(stand.tot, 1) : seizoen.start;
  return verslag(stand, dagen, klaar && volgende > grens, null, namenFout);
}

/* ---------- Namen uit Maileon ---------- */

/** Zoveel mails per run los opvragen; de rest volgt de volgende run. */
const MAX_NAMEN_PER_RUN = 150;
/** Een mail die Maileon niet meer kent: zo staat hij in de stand, zodat hij niet elke run opnieuw gevraagd wordt. */
const ONBEKENDE_MAIL: MailInfo = { naam: "", type: "", verzonden: null };

/** De tekst uit `<tag>…</tag>`, of het hele antwoord; CDATA en entiteiten eraf. */
function xmlTekst(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  const ruw = (m ? m[1] : xml.replace(/^\s*<\?xml[^>]*\?>/, "")).replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "").trim();
  if (ruw.startsWith("<")) return "";
  return ruw.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/**
 * Naam en type van één mail (`/mailings/{id}/name` en `/type`), voor oudere
 * mails buiten de lijst van `mailInfoUitMaileon`. `null` als Maileon hem niet
 * meer kent; het type is leeg als dat niet lukt.
 */
export async function mailInfoPerId(get: MaileonGet, id: number): Promise<MailInfo | null> {
  let naam: string;
  try {
    naam = xmlTekst(await get(`/mailings/${id}/name`, []), "name");
  } catch (err) {
    if (err instanceof MaileonFout && err.status === 404) return null;
    throw err;
  }
  const type = await get(`/mailings/${id}/type`, [])
    .then((xml) => xmlTekst(xml, "type"))
    .catch(() => "");
  return naam ? { naam, type, verzonden: null } : null;
}

/**
 * Naam, type en verzendmoment van de mails: de campagnes die vanaf `vanaf`
 * verstuurd zijn, en de automatische mails (triggers en bevestigingsmails).
 */
export async function mailInfoUitMaileon(get: MaileonGet, vanaf: string): Promise<Map<number, MailInfo>> {
  const velden: [string, string][] = [
    ["fields", "name"],
    ["fields", "state"],
    ["fields", "type"],
    ["fields", "scheduleTime"],
  ];
  const [campagnes, automatisch] = await Promise.all([
    alleMailings(get, "/mailings/filter/scheduletime", [["scheduleTime", `${vanaf} 00:00:00`], ["beforeSchedulingTime", "false"], ...velden]),
    alleMailings(get, "/mailings/filter/types", [["types", "trigger"], ["types", "doi"], ...velden]),
  ]);
  const uit = new Map<number, MailInfo>();
  for (const m of [...campagnes, ...automatisch]) {
    uit.set(m.id, { naam: m.naam, type: m.type, verzonden: isTrigger(m.type) ? null : m.verzonden || null });
  }
  return uit;
}

/* ---------- Voor de pagina ---------- */

export type MailSoort = "campagne" | "automatisch";

export interface MailRij {
  id: number;
  naam: string;
  soort: MailSoort;
  /** Het type uit Maileon: `regular`, `trigger`, `doi`, …; leeg als onbekend. */
  type: string;
  /** Uit de naam: "[DATUM] [EXPLOITATIE] - [ONDERWERP] - [DMID]". */
  exploitatie: string;
  verzonden: string | null;
  bereik: number;
  eersteKlik: number;
  /** Uit Maileon, over alle ontvangers: bij campagnes het totaal, bij automatische mails de periode. `null` als nog niet bekend. */
  ontvangers: number | null;
  /** Unieke klikken gedeeld door ontvangers, in procenten. */
  klikPct: number | null;
  /** Eerste klikken per 1.000 ontvangers. */
  perDuizend: number | null;
}

export interface MailPeriode {
  /** `seizoen` of `JJJJ-MM`. */
  sleutel: string;
  /** Fans met een klik in de periode: de som van de eerste klikken. */
  fans: number;
  mails: MailRij[];
}

export interface MailOverzicht {
  seizoen: string;
  tot: string | null;
  bijgewerkt: string | null;
  /** Wanneer ontvangers en klikken uit Maileon zijn bijgewerkt; `null` als nog nooit. */
  cijfersBijgewerkt: string | null;
  zonderMail: number;
  /** Eerst het seizoen, dan de maanden van nieuw naar oud. */
  perioden: MailPeriode[];
}

export const AUTOMATISCH = "Automatische mails";
export const OVERIG = "Overig";

/**
 * De exploitatie uit de naam van een mail, volgens de naamgeving van Maileon:
 * "[DATUM] [EXPLOITATIE] - [ONDERWERP] - …". Ook met een streepje na de datum
 * ("2026.08.29 - PSV Kaartverkoop - …"), een maand of dag van één cijfer, en
 * een streepje met maar aan één kant een spatie ("info- Vlaggenparade"). Een
 * woord dat twee keer staat ("PSV PSV Play") telt één keer.
 */
export function exploitatieVan(naam: string, type: string): string {
  const m = naam.match(/^\s*\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}\s*(?:[-–—]\s*)?(.+?)(?:\s*[-–—]\s+|\s+[-–—]\s*)/);
  const exploitatie = m?.[1].replace(/\b(\S+)(\s+\1\b)+/gi, "$1").trim();
  if (exploitatie) return exploitatie;
  return isTrigger(type) ? AUTOMATISCH : OVERIG;
}

export function mailOverzicht(stand: MailStand | null, seizoen: string, cijfers: MailCijfers | null = null): MailOverzicht {
  if (!stand) return { seizoen, tot: null, bijgewerkt: null, cijfersBijgewerkt: null, zonderMail: 0, perioden: [] };
  const sleutels = Object.keys(stand.perioden).filter((s) => s !== SEIZOEN).sort().reverse();
  if (stand.perioden[SEIZOEN]) sleutels.unshift(SEIZOEN);

  const perioden = sleutels.map((sleutel): MailPeriode => {
    const p = stand.perioden[sleutel];
    const ids = new Set([...Object.keys(p.bereik), ...Object.keys(p.eersteKlik)]);
    const mails = [...ids]
      .map((id): MailRij => {
        const info = stand.mails[id];
        const type = info?.type ?? "";
        const automatisch = isTrigger(type);
        const eersteKlik = p.eersteKlik[id] ?? 0;
        // Campagnes: het totaal van de mail; automatische mails: deze periode.
        const c = automatisch ? cijfers?.perioden[sleutel]?.mails[id] : cijfers?.campagnes[id];
        const metOntvangers = c && c.ontvangers > 0 ? c : null;
        return {
          id: Number(id),
          naam: info?.naam || `Mail ${id}`,
          soort: automatisch ? "automatisch" : "campagne",
          type,
          exploitatie: info?.naam ? exploitatieVan(info.naam, type) : OVERIG,
          verzonden: info?.verzonden ?? null,
          bereik: p.bereik[id] ?? 0,
          eersteKlik,
          ontvangers: c ? c.ontvangers : null,
          klikPct: metOntvangers ? (metOntvangers.kliks / metOntvangers.ontvangers) * 100 : null,
          perDuizend: metOntvangers ? (eersteKlik / metOntvangers.ontvangers) * 1000 : null,
        };
      })
      .sort((a, b) => b.eersteKlik - a.eersteKlik || b.bereik - a.bereik || a.id - b.id);

    return { sleutel, fans: mails.reduce((s, m) => s + m.eersteKlik, 0), mails };
  });

  return {
    seizoen: stand.seizoen,
    tot: stand.tot,
    bijgewerkt: stand.bijgewerkt,
    cijfersBijgewerkt: cijfers?.bijgewerkt ?? null,
    zonderMail: stand.zonderMail,
    perioden,
  };
}
