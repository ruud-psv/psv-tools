import type { MaileonAccountId, MailingSoort } from "./accounts";
import { MAILEON_HOST, MAILEON_MIME, MaileonFout, leesMailings, leesResultaten, type Mailing } from "./rapport";

/**
 * De cijfers voor DM Performance (`app/api/maileon/route.ts`), per account.
 *
 * Campagnes: mailings met een verzendmoment in de periode (status done of
 * archived), met de totalen per mailing uit `/reports/mailing_summaries`.
 *
 * Triggers: de mails van triggers en automations, en de bevestigingsmails bij
 * aanmelden (type `trigger` en `doi`). Die lopen door, dus de totalen sinds de
 * start zeggen niets over een periode. Per mailing tellen we daarom wat er in
 * de periode is verstuurd, geopend en geklikt, met de tel-endpoints van
 * Maileon (`from_date` telt mee, `to_date` niet; beide in milliseconden).
 */

/** Haalt XML op bij Maileon; in de tests een nepversie. */
export type MaileonGet = (pad: string, params: [string, string][]) => Promise<string>;

export interface DmMailing {
  id: number;
  account: MaileonAccountId;
  accountNaam: string;
  name: string;
  state: string;
  type: string;
  scheduleTime: string;
  recipients: number;
  opens: number;
  uniqueOpens: number;
  clicks: number;
  uniqueClicks: number;
  bounces: number;
  unsubscriptions: number;
  openRate: number;
  clickRate: number;
  bounceRate: number;
  unsubscribeRate: number;
  clickToOpenRate: number;
}

export interface DmTotalen {
  mailings: number;
  recipients: number;
  opens: number;
  uniqueOpens: number;
  clicks: number;
  uniqueClicks: number;
  bounces: number;
  unsubscriptions: number;
  avgOpenRate: number;
  avgClickRate: number;
  avgBounceRate: number;
  avgUnsubRate: number;
  avgCtor: number;
}

type Telling = Pick<DmMailing, "recipients" | "opens" | "uniqueOpens" | "clicks" | "uniqueClicks" | "bounces" | "unsubscriptions">;

const LEEG: Telling = { recipients: 0, opens: 0, uniqueOpens: 0, clicks: 0, uniqueClicks: 0, bounces: 0, unsubscriptions: 0 };

const PAGINA = 1000;
const MAX_PAGINAS = 10;
/** Zoveel mailings per verzoek om samenvattingen. */
const PER_VERZOEK = 50;
/** Zoveel verzoeken tegelijk per account. */
const GELIJKTIJDIG = 5;

const TRIGGER_TYPES = new Set(["trigger", "doi", "trigger_template"]);

export function isTrigger(type: string): boolean {
  return TRIGGER_TYPES.has(type);
}

/* ---------- Maileon ---------- */

const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET met de sleutel van één account. Bij "te veel verzoeken" nog twee keer proberen. */
export function maileonGet(apiKey: string): MaileonGet {
  const auth = `Basic ${Buffer.from(apiKey).toString("base64")}`;
  return async (pad, params) => {
    const url = new URL(`${MAILEON_HOST}${pad}`);
    for (const [key, value] of params) url.searchParams.append(key, value);
    for (let poging = 0; ; poging++) {
      const res = await fetch(url, { headers: { Authorization: auth, Accept: MAILEON_MIME }, cache: "no-store" });
      const tekst = await res.text();
      if (res.ok) return tekst;
      if ((res.status === 429 || res.status === 503) && poging < 2) {
        await wacht(1000 * (poging + 1));
        continue;
      }
      const melding = tekst.match(/<message>([\s\S]*?)<\/message>/)?.[1]?.trim() || tekst.slice(0, 200) || res.statusText;
      throw new MaileonFout(melding, res.status);
    }
  };
}

/** Het getal uit een tel-endpoint: `<count>12</count>`, of alleen het getal. */
export function leesAantal(xml: string): number {
  const m = xml.match(/<count[^>]*>\s*(\d+)\s*<\/count>/i) ?? xml.match(/>\s*(\d+)\s*</) ?? xml.match(/^\s*(\d+)\s*$/);
  if (!m) throw new MaileonFout(`Onverwacht antwoord van Maileon: ${xml.slice(0, 100)}`, 502);
  return Number(m[1]);
}

/** Alle mailings van een lijst-endpoint, in pagina's van 1000. */
export async function alleMailings(get: MaileonGet, pad: string, params: [string, string][]): Promise<Mailing[]> {
  const mailings: Mailing[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const deel = leesMailings(await get(pad, [...params, ["page_size", String(PAGINA)], ["page_index", String(pagina)]]));
    mailings.push(...deel);
    if (deel.length < PAGINA) break;
  }
  return mailings;
}

/** Voert `werk` uit voor elk item, met hooguit `limiet` tegelijk; de volgorde blijft. */
export async function metLimiet<T, R>(items: T[], limiet: number, werk: (item: T) => Promise<R>): Promise<R[]> {
  const uit: R[] = new Array(items.length);
  let volgende = 0;
  async function loper() {
    while (volgende < items.length) {
      const i = volgende++;
      uit[i] = await werk(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limiet, items.length) }, loper));
  return uit;
}

/* ---------- Periode ---------- */

function amsterdamVerschil(t: number): number {
  const delen = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Amsterdam",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(t));
  const deel = (type: string) => Number(delen.find((d) => d.type === type)!.value);
  return Date.UTC(deel("year"), deel("month") - 1, deel("day"), deel("hour"), deel("minute"), deel("second")) - t;
}

/** Middernacht in Nederland aan het begin van deze dag (JJJJ-MM-DD), in milliseconden. */
export function middernacht(dag: string, extraDagen = 0): number {
  const [j, m, d] = dag.split("-").map(Number);
  const utc = Date.UTC(j, m - 1, d + extraDagen);
  const t = utc - amsterdamVerschil(utc);
  return utc - amsterdamVerschil(t);
}

/** Van het begin van `van` tot het eind van `tot`, Nederlandse tijd. */
export function periodeMs(van: string, tot: string): { van: number; tot: number } {
  return { van: middernacht(van), tot: middernacht(tot, 1) };
}

/* ---------- Percentages en totalen ---------- */

function pct(deel: number, geheel: number): number {
  return geheel > 0 ? (deel / geheel) * 100 : 0;
}

function metPercentages(basis: Omit<DmMailing, "openRate" | "clickRate" | "bounceRate" | "unsubscribeRate" | "clickToOpenRate">): DmMailing {
  return {
    ...basis,
    openRate: pct(basis.uniqueOpens, basis.recipients),
    clickRate: pct(basis.uniqueClicks, basis.recipients),
    bounceRate: pct(basis.bounces, basis.recipients),
    unsubscribeRate: pct(basis.unsubscriptions, basis.recipients),
    clickToOpenRate: pct(basis.uniqueClicks, basis.uniqueOpens),
  };
}

/** Totalen over alle mailings; percentages gewogen naar ontvangers. */
export function totalen(mailings: DmMailing[]): DmTotalen {
  const som = mailings.reduce<Telling>(
    (acc, m) => ({
      recipients: acc.recipients + m.recipients,
      opens: acc.opens + m.opens,
      uniqueOpens: acc.uniqueOpens + m.uniqueOpens,
      clicks: acc.clicks + m.clicks,
      uniqueClicks: acc.uniqueClicks + m.uniqueClicks,
      bounces: acc.bounces + m.bounces,
      unsubscriptions: acc.unsubscriptions + m.unsubscriptions,
    }),
    LEEG
  );
  return {
    mailings: mailings.length,
    ...som,
    avgOpenRate: pct(som.uniqueOpens, som.recipients),
    avgClickRate: pct(som.uniqueClicks, som.recipients),
    avgBounceRate: pct(som.bounces, som.recipients),
    avgUnsubRate: pct(som.unsubscriptions, som.recipients),
    avgCtor: pct(som.uniqueClicks, som.uniqueOpens),
  };
}

/** Campagnes op datum, nieuwste eerst; triggers op ontvangers, meeste eerst. */
export function sorteer(mailings: DmMailing[], soort: MailingSoort): DmMailing[] {
  return [...mailings].sort((a, b) =>
    soort === "triggers" ? b.recipients - a.recipients : b.scheduleTime.localeCompare(a.scheduleTime)
  );
}

/* ---------- Per account ---------- */

export interface AccountUitkomst {
  mailings: DmMailing[];
  /** Triggers waarvan Maileon de cijfers niet gaf; ze tellen niet mee. */
  overgeslagen: number;
}

interface Account {
  id: MaileonAccountId;
  naam: string;
}

async function campagnes(get: MaileonGet, account: Account, van: string, tot: string): Promise<AccountUitkomst> {
  const alle = await alleMailings(get, "/mailings/filter/scheduletime", [
    ["scheduleTime", `${van} 00:00:00`],
    ["beforeSchedulingTime", "false"],
    ["fields", "name"],
    ["fields", "state"],
    ["fields", "type"],
    ["fields", "scheduleTime"],
  ]);
  const verstuurd = alle.filter(
    (m) =>
      (m.status === "done" || m.status === "archived") &&
      !isTrigger(m.type) &&
      (!m.verzonden || m.verzonden.slice(0, 10) <= tot)
  );

  const mailings: DmMailing[] = [];
  for (let i = 0; i < verstuurd.length; i += PER_VERZOEK) {
    const partij = verstuurd.slice(i, i + PER_VERZOEK);
    let perId = new Map<number, Telling>();
    try {
      const xml = await get("/reports/mailing_summaries", partij.map((m) => ["mailing_id", String(m.id)]));
      perId = new Map(
        leesResultaten(xml).map((r) => [
          r.mailingId,
          {
            recipients: r.ontvangers,
            opens: r.geopend,
            uniqueOpens: r.uniekGeopend,
            clicks: r.geklikt,
            uniqueClicks: r.uniekGeklikt,
            bounces: r.bounces,
            unsubscriptions: r.afmeldingen,
          },
        ])
      );
    } catch (err) {
      // Zoals altijd: lukt een partij niet, dan staan de mailings er met nullen.
      console.error(`[maileon] Samenvattingen ${account.naam} mislukt:`, err);
    }
    for (const m of partij) {
      mailings.push(
        metPercentages({
          id: m.id,
          account: account.id,
          accountNaam: account.naam,
          name: m.naam,
          state: m.status,
          type: m.type,
          scheduleTime: m.verzonden,
          ...(perId.get(m.id) ?? LEEG),
        })
      );
    }
  }
  return { mailings, overgeslagen: 0 };
}

const TELLINGEN: [keyof Telling, string][] = [
  ["opens", "/reports/opens/count"],
  ["uniqueOpens", "/reports/opens/unique/count"],
  ["clicks", "/reports/clicks/count"],
  ["uniqueClicks", "/reports/clicks/unique/count"],
  ["bounces", "/reports/bounces/count"],
  ["unsubscriptions", "/reports/unsubscriptions/count"],
];

async function triggers(get: MaileonGet, account: Account, van: string, tot: string): Promise<AccountUitkomst> {
  const alle = await alleMailings(get, "/mailings/filter/types", [
    ["types", "trigger"],
    ["types", "doi"],
    ["fields", "name"],
    ["fields", "state"],
    ["fields", "type"],
  ]);
  const periode = periodeMs(van, tot);
  const tel = async (pad: string, id: number) =>
    leesAantal(
      await get(pad, [
        ["mailing_id", String(id)],
        ["from_date", String(periode.van)],
        ["to_date", String(periode.tot)],
      ])
    );

  let fouten = 0;
  let eersteFout: unknown = null;
  const fout = (err: unknown) => {
    fouten += 1;
    eersteFout ??= err;
    return null;
  };

  // Stap 1: hoeveel ontvangers had elke trigger in de periode? Alleen wie er een had, telt verder mee.
  const ontvangers = await metLimiet(alle, GELIJKTIJDIG, (m) => tel("/reports/recipients/count", m.id).catch(fout));
  if (alle.length > 0 && fouten === alle.length) throw eersteFout;
  const actief = alle.flatMap((m, i) => (ontvangers[i] ? [{ mailing: m, recipients: ontvangers[i]! }] : []));

  // Stap 2: de rest van de cijfers voor de actieve triggers.
  const taken = actief.flatMap((a, i) => TELLINGEN.map(([veld, pad]) => ({ i, veld, pad, id: a.mailing.id })));
  const uitkomsten = await metLimiet(taken, GELIJKTIJDIG, (t) => tel(t.pad, t.id).catch(fout));

  const tellingen: (Telling | null)[] = actief.map((a) => ({ ...LEEG, recipients: a.recipients }));
  taken.forEach((t, j) => {
    const telling = tellingen[t.i];
    if (!telling) return;
    const waarde = uitkomsten[j];
    if (waarde === null) tellingen[t.i] = null;
    else telling[t.veld] = waarde;
  });

  const mailings = actief.flatMap((a, i) => {
    const telling = tellingen[i];
    if (!telling) return [];
    return [
      metPercentages({
        id: a.mailing.id,
        account: account.id,
        accountNaam: account.naam,
        name: a.mailing.naam,
        state: a.mailing.status,
        type: a.mailing.type,
        scheduleTime: "",
        ...telling,
      }),
    ];
  });

  const overgeslagen = ontvangers.filter((n) => n === null).length + tellingen.filter((t) => t === null).length;
  if (overgeslagen > 0) console.error(`[maileon] ${overgeslagen} triggers van ${account.naam} overgeslagen:`, eersteFout);
  return { mailings, overgeslagen };
}

export function dmVoorAccount(
  get: MaileonGet,
  account: Account,
  soort: MailingSoort,
  van: string,
  tot: string
): Promise<AccountUitkomst> {
  return soort === "triggers" ? triggers(get, account, van, tot) : campagnes(get, account, van, tot);
}
