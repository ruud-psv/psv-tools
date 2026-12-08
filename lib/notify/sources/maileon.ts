import type { MaileonAccountId } from "../../maileon/accounts";
import type { MaileonGet } from "../../maileon/dm-performance";
import { leesMailings, type Mailing } from "../../maileon/rapport";
import { formatMoment, vanAmsterdam } from "../tijd";
import type { Notification, NotificationSource } from "../types";

/**
 * Bron: mailings die in Maileon zijn ingepland. Per account met een sleutel
 * de mailings met een verzendmoment vanaf nu, alleen de reguliere die
 * ingepland staan. Eén melding per mailing; de version is het verzendmoment,
 * zodat verzetten een nieuwe melding geeft ("Mailing verplaatst").
 *
 * Maileon heeft geen webhook voor inplannen (alleen voor contactgebeurtenissen),
 * dus de cron vraagt het elke tien minuten na.
 *
 * Nog te verifiëren met echte calls (zie de dry-run, `docs/meldingen.md`):
 * welke `state` "ingepland" is, en de endpoints voor onderwerp en doelgroep.
 * Die twee zijn extra: lukken ze niet, dan staat het veld niet op de kaart.
 */

export const TOPIC_INGEPLAND = "maileon.mailing.scheduled";

/**
 * Statussen die "ingepland, nog niet verstuurd" betekenen. Gezien in de
 * dry-run van 8 december 2026: Maileon kent ze alle drie; `released` gebruiken
 * actieve triggermails (die vallen af op type). Hoe een ingeplande reguliere
 * mailing eruitziet, is nog niet gezien: er stond er toen geen.
 */
export const INGEPLANDE_STATUSSEN = new Set(["scheduled", "queued", "released"]);
/** Hierop zoekt de bron ook, naast het verzendmoment. */
const ZOEK_STATUSSEN = ["scheduled", "queued"];

export interface MaileonAccountBron {
  id: MaileonAccountId;
  naam: string;
  get: MaileonGet;
}

interface Details {
  version: string;
  onderwerp?: string;
  doelgroep?: string;
}

/** Wat de bron onthoudt: per mailing de laatste details, zodat Maileon niet elke run per mailing wordt gevraagd. */
export interface MaileonBronState {
  details: Record<string, Details>;
}

export interface MaileonBronDeps {
  accounts: MaileonAccountBron[];
  /** Het voorbeeld in PSV Tools, als dat er is. */
  voorbeeldIdVoor: (account: MaileonAccountId, mailingId: number) => Promise<string | null>;
  basisUrl: string;
  leesState: () => Promise<MaileonBronState | null>;
  bewaarState: (state: MaileonBronState) => Promise<void>;
  now?: () => Date;
}

const PAGINA = 1000;
const MAX_PAGINAS = 3;

function maileonTijd(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Amsterdam",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Het moment uit `GET /mailings/{id}/schedule`: volgens de documentatie een
 * dag (JJJJ-MM-DD) met uren en minuten; anders een datum met tijd ergens in
 * het antwoord. Als "JJJJ-MM-DD UU:MM:00", zoals `scheduleTime`.
 */
export function leesPlanning(xml: string): string | null {
  const dag = xml.match(/<date>\s*(\d{4}-\d{2}-\d{2})/)?.[1];
  const uur = xml.match(/<hours>\s*(\d{1,2})\s*</)?.[1];
  const minuut = xml.match(/<minutes>\s*(\d{1,2})\s*</)?.[1];
  if (dag && uur !== undefined) return `${dag} ${uur.padStart(2, "0")}:${(minuut ?? "0").padStart(2, "0")}:00`;
  const los = xml.match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
  return los ? `${los[1]} ${los[2]}:${los[3]}:00` : null;
}

export function isIngepland(m: Mailing, nu: Date): boolean {
  const moment = vanAmsterdam(m.verzonden);
  return m.type === "regular" && INGEPLANDE_STATUSSEN.has(m.status) && moment !== null && moment.getTime() > nu.getTime();
}

function tekstUit(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  const ruw = (m ? m[1] : xml).replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "").trim();
  if (!ruw || ruw.startsWith("<")) return null;
  return ruw.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/** Onderwerp en doelgroep. Elk apart: als het ene mislukt, komt het andere nog. */
async function haalDetails(get: MaileonGet, id: number): Promise<Omit<Details, "version">> {
  const uit: Omit<Details, "version"> = {};
  try {
    const s = tekstUit(await get(`/mailings/${id}/contents/subject`, []), "subject");
    if (s) uit.onderwerp = s;
  } catch (err) {
    console.warn(`[notify/maileon] onderwerp van ${id}:`, err instanceof Error ? err.message : err);
  }
  try {
    const antwoord = await get(`/mailings/${id}/targetgroupid`, []);
    const tgId = Number(tekstUit(antwoord, "targetgroupid") ?? tekstUit(antwoord, "id"));
    if (Number.isInteger(tgId) && tgId > 0) {
      const naam = tekstUit(await get(`/targetgroups/targetgroup/${tgId}`, []), "name");
      if (naam) uit.doelgroep = naam;
    }
  } catch (err) {
    console.warn(`[notify/maileon] doelgroep van ${id}:`, err instanceof Error ? err.message : err);
  }
  return uit;
}

export interface MaileonDiagnose {
  account: string;
  /** Alle mailings met een verzendmoment vanaf nu, ongefilterd: om te zien welke status "ingepland" is. */
  mailings: { id: number; naam: string; type: string; status: string; verzendmoment: string; ingepland: boolean }[];
  fout?: string;
  /** Alleen bij een dry-run: andere vragen aan Maileon, met de ruwe antwoorden. */
  verkenning?: Verkenning;
}

/** Statussen om in de dry-run na te vragen; een onbekende status geeft een foutmelding van Maileon, ook nuttig. */
const VERKEN_STATUSSEN = ["scheduled", "queued", "released", "checks", "blacklist", "preparing", "paused", "sending"];

export interface Verkenning {
  perStatus: Record<string, { aantal?: number; eerste?: { id: number; naam: string; type: string; scheduleTime: string }[]; fout?: string }>;
  /** De eerste mailing die per status gevonden is, met de ruwe antwoorden (ingekort). */
  voorbeeld?: { id: number; schedule?: string; subject?: string; targetgroupid?: string; fouten: string[] };
}

const kort = (tekst: string) => tekst.replace(/\s+/g, " ").trim().slice(0, 600);
const melding = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/**
 * Alleen lezen. Vraagt Maileon per status welke mailings er zijn, en van de
 * eerste de planning, het onderwerp en de doelgroep, zoals Maileon ze geeft.
 * Voor het vaststellen hoe ingeplande mailings eruitzien (docs/meldingen.md).
 */
export async function verkenMaileon(get: MaileonGet): Promise<Verkenning> {
  const perStatus: Verkenning["perStatus"] = {};
  let eersteId: number | null = null;
  for (const status of VERKEN_STATUSSEN) {
    try {
      const lijst = leesMailings(
        await get("/mailings/filter/states", [
          ["states", status],
          ["fields", "name"],
          ["fields", "state"],
          ["fields", "type"],
          ["fields", "scheduleTime"],
          ["page_size", "50"],
          ["page_index", "1"],
        ])
      );
      perStatus[status] = { aantal: lijst.length, eerste: lijst.slice(0, 3).map((m) => ({ id: m.id, naam: m.naam, type: m.type, scheduleTime: m.verzonden })) };
      if (eersteId === null && lijst.length && status !== "sending") eersteId = lijst[0].id;
    } catch (err) {
      perStatus[status] = { fout: melding(err) };
    }
  }
  if (eersteId === null) return { perStatus };

  const voorbeeld: NonNullable<Verkenning["voorbeeld"]> = { id: eersteId, fouten: [] };
  for (const [veld, pad] of [
    ["schedule", `/mailings/${eersteId}/schedule`],
    ["subject", `/mailings/${eersteId}/contents/subject`],
    ["targetgroupid", `/mailings/${eersteId}/targetgroupid`],
  ] as const) {
    try {
      voorbeeld[veld] = kort(await get(pad, []));
    } catch (err) {
      voorbeeld.fouten.push(`${pad}: ${melding(err)}`);
    }
  }
  return { perStatus, voorbeeld };
}

export function maileonSource(deps: MaileonBronDeps): NotificationSource {
  let diagnose: MaileonDiagnose[] = [];
  return {
    id: "maileon",
    diagnostics: () => diagnose,
    async detect(ctx) {
      const nu = deps.now?.() ?? new Date();
      const vorige = (await deps.leesState())?.details ?? {};
      const details: Record<string, Details> = {};
      const meldingen: Notification[] = [];
      const fouten: string[] = [];
      diagnose = [];

      for (const account of deps.accounts) {
        try {
          meldingen.push(...(await voorAccount(account)));
        } catch (err) {
          fouten.push(`${account.naam}: ${err instanceof Error ? err.message : String(err)}`);
          diagnose.push({ account: account.naam, mailings: [], fout: fouten.at(-1) });
          // Onthoud wat we van dit account wisten, zodat de volgende run het nog weet.
          for (const [k, v] of Object.entries(vorige)) if (k.startsWith(`${account.id}:`)) details[k] = v;
        }
      }
      if (ctx?.dryRun) {
        for (const account of deps.accounts) {
          const d = diagnose.find((x) => x.account === account.naam);
          if (d) d.verkenning = await verkenMaileon(account.get);
        }
      }
      if (fouten.length && fouten.length === deps.accounts.length) throw new Error(`Maileon: ${fouten.join("; ")}`);
      if (fouten.length) console.warn("[notify/maileon] accounts overgeslagen:", fouten.join("; "));

      if (!ctx?.dryRun) await deps.bewaarState({ details });
      return meldingen;

      async function voorAccount(account: MaileonAccountBron): Promise<Notification[]> {
        const uit: Notification[] = [];
        const mailings: Mailing[] = [];
        for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
          const xml = await account.get("/mailings/filter/scheduletime", [
            ["scheduleTime", maileonTijd(nu)],
            ["beforeSchedulingTime", "false"],
            ["fields", "name"],
            ["fields", "state"],
            ["fields", "type"],
            ["fields", "scheduleTime"],
            ["page_size", String(PAGINA)],
            ["page_index", String(pagina)],
          ]);
          const deel = leesMailings(xml);
          mailings.push(...deel);
          if (deel.length < PAGINA) break;
        }

        // Ook op status: een ingeplande mailing heeft zijn moment misschien niet in scheduleTime.
        const bekend = new Set(mailings.map((m) => m.id));
        for (const status of ZOEK_STATUSSEN) {
          const xml = await account.get("/mailings/filter/states", [
            ["states", status],
            ["fields", "name"],
            ["fields", "state"],
            ["fields", "type"],
            ["fields", "scheduleTime"],
            ["page_size", "100"],
            ["page_index", "1"],
          ]);
          for (const m of leesMailings(xml)) {
            if (bekend.has(m.id) || m.type !== "regular") continue;
            bekend.add(m.id);
            const moment = vanAmsterdam(m.verzonden);
            if (!moment || moment.getTime() <= nu.getTime()) {
              try {
                m.verzonden = leesPlanning(await account.get(`/mailings/${m.id}/schedule`, [])) ?? m.verzonden;
              } catch (err) {
                console.warn(`[notify/maileon] planning van ${m.id}:`, err instanceof Error ? err.message : err);
              }
            }
            mailings.push(m);
          }
        }

        diagnose.push({
          account: account.naam,
          mailings: mailings.map((x) => ({ id: x.id, naam: x.naam, type: x.type, status: x.status, verzendmoment: x.verzonden, ingepland: isIngepland(x, nu) })),
        });
        for (const m of mailings.filter((x) => isIngepland(x, nu))) {
          const sleutel = `${account.id}:${m.id}`;
          const moment = vanAmsterdam(m.verzonden)!;
          const version = moment.toISOString();
          const eerder = vorige[sleutel];
          const d: Details = eerder?.version === version ? eerder : { version, ...(await haalDetails(account.get, m.id)) };
          details[sleutel] = d;

          const voorbeeldId = await deps.voorbeeldIdVoor(account.id, m.id).catch(() => null);
          const verplaatstVan = eerder && eerder.version !== version ? new Date(eerder.version) : null;

          uit.push({
            topic: TOPIC_INGEPLAND,
            source: "maileon",
            severity: "info",
            dedupeKey: `maileon:${account.id}:${m.id}`,
            version,
            title: `Mailing ingepland: ${m.naam}`,
            summary: `Deze mailing gaat uit op ${formatMoment(moment, nu)}.`,
            changed: {
              title: `Mailing verplaatst: ${m.naam}`,
              summary: verplaatstVan
                ? `Deze mailing gaat nu uit op ${formatMoment(moment, nu)}, in plaats van ${formatMoment(verplaatstVan, nu)}.`
                : `Deze mailing gaat nu uit op ${formatMoment(moment, nu)}.`,
            },
            facts: [
              { label: "Verzendmoment", value: formatMoment(moment, nu) },
              ...(d.onderwerp ? [{ label: "Onderwerp", value: d.onderwerp }] : []),
              ...(d.doelgroep ? [{ label: "Doelgroep", value: d.doelgroep }] : []),
              { label: "Account", value: account.naam },
              { label: "Mailing-ID", value: String(m.id) },
            ],
            actions: voorbeeldId ? [{ label: "Bekijk voorbeeld", url: `${deps.basisUrl}/share/mail/${voorbeeldId}` }] : [],
          });
        }
        return uit;
      }
    },
  };
}
