import { MAILEON_HOST, MAILEON_MIME, MaileonFout } from "../maileon/rapport";

/**
 * De Maileon-client van de enquêtemoeheid-analyse. Alleen GET, op Mailings en
 * Reports. De sleutel blijft op de server: hij gaat in de Authorization-header
 * mee en komt nooit in een URL, log of antwoord terecht.
 *
 * Sleutel: `MAILEON_API_KEY_ENQUETE` als die er is (een sleutel met alleen
 * GET-rechten op Mailings en Reports), anders `MAILEON_API_KEY` van het
 * PSV-account. Auth zoals de rest van PSV Tools: `Basic base64(sleutel)`.
 *
 * Bij 429 en 5xx: opnieuw proberen met exponentiële backoff (1, 2, 4 … s, of
 * langer als Maileon `Retry-After` stuurt), hooguit zeven pogingen. Met een
 * `deadline` stopt het wachten eerder, zodat een achtergrondrun netjes kan
 * opslaan voordat zijn tijd op is.
 */

export const PAGINA_GROOTTE = 1000;
const MAX_POGINGEN = 7;
const OPNIEUW = new Set([429, 500, 502, 503, 504]);

export class MaileonSleutelFout extends Error {}

/** De run heeft geen tijd meer om op Maileon te wachten; de volgende run gaat verder. */
export class TijdOp extends Error {
  constructor() {
    super("De tijd van deze run is op.");
  }
}

export function enqueteSleutel(env: Record<string, string | undefined> = process.env): string {
  const sleutel = env.MAILEON_API_KEY_ENQUETE?.trim() || env.MAILEON_API_KEY?.trim();
  if (!sleutel) throw new MaileonSleutelFout("Er staat geen Maileon-sleutel in Vercel (MAILEON_API_KEY_ENQUETE of MAILEON_API_KEY).");
  return sleutel;
}

export interface MaileonAntwoord {
  xml: string;
  /** `X-Pages`, als Maileon die stuurt. */
  paginas: number | null;
  /** `X-Items`, als Maileon die stuurt. */
  items: number | null;
  status: number;
}

export interface EnqueteMaileon {
  get(pad: string, params: [string, string][], opties?: { deadline?: number }): Promise<MaileonAntwoord>;
  /** Hoeveel verzoeken er zijn gedaan en hoe vaak er opnieuw geprobeerd is. */
  telling(): { verzoeken: number; opnieuw: number; teVeel: number };
}

export interface ClientOpties {
  doeFetch?: typeof fetch;
  slaap?: (ms: number) => Promise<void>;
  nu?: () => number;
  maxPogingen?: number;
}

/** Retry-After in ms: een aantal seconden of een HTTP-datum. */
export function retryAfterMs(waarde: string | null, nu = Date.now()): number {
  if (!waarde) return 0;
  const sec = Number(waarde);
  if (Number.isFinite(sec)) return Math.max(0, sec * 1000);
  const datum = Date.parse(waarde);
  return Number.isFinite(datum) ? Math.max(0, datum - nu) : 0;
}

function kopGetal(res: Response, naam: string): number | null {
  const n = Number(res.headers.get(naam));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Vervangt alles wat op een e-mailadres lijkt, voor foutmeldingen die gelogd worden. */
export function zonderEmail(tekst: string): string {
  return tekst.replace(/[^\s<>"'@:;,()]+@[^\s<>"'@:;,()]+\.[^\s<>"'@:;,()]+/g, "‹e-mail›");
}

export function enqueteMaileon(apiKey: string, opties: ClientOpties = {}): EnqueteMaileon {
  const auth = `Basic ${Buffer.from(apiKey).toString("base64")}`;
  const doeFetch = opties.doeFetch ?? fetch;
  const slaap = opties.slaap ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const nu = opties.nu ?? Date.now;
  const maxPogingen = opties.maxPogingen ?? MAX_POGINGEN;
  const tel = { verzoeken: 0, opnieuw: 0, teVeel: 0 };

  return {
    async get(pad, params, { deadline } = {}) {
      const url = new URL(`${MAILEON_HOST}${pad}`);
      for (const [k, v] of params) url.searchParams.append(k, v);
      let laatste = "";
      for (let poging = 0; poging < maxPogingen; poging++) {
        let res: Response | null = null;
        let wacht = 2 ** poging * 1000;
        try {
          tel.verzoeken++;
          res = await doeFetch(url, { headers: { Authorization: auth, Accept: MAILEON_MIME }, cache: "no-store" });
        } catch (err) {
          laatste = err instanceof Error ? err.message : String(err);
        }
        if (res) {
          const tekst = await res.text();
          if (res.ok) {
            return { xml: tekst, paginas: kopGetal(res, "X-Pages"), items: kopGetal(res, "X-Items"), status: res.status };
          }
          if (res.status === 401) {
            throw new MaileonFout("401 Unauthorized: controleer de API-sleutel en of die GET-rechten op Reports en Mailings heeft.", 401);
          }
          // De melding komt in de jobstatus en in de logs: e-mailadressen eruit.
          const melding = zonderEmail(
            tekst.match(/<message>([\s\S]*?)<\/message>/)?.[1]?.trim() || tekst.slice(0, 200) || res.statusText
          );
          if (!OPNIEUW.has(res.status)) throw new MaileonFout(`${res.status} bij ${pad}: ${melding}`, res.status);
          if (res.status === 429) tel.teVeel++;
          wacht = Math.max(wacht, retryAfterMs(res.headers.get("Retry-After"), nu()));
          laatste = `${res.status} bij ${pad}: ${melding}`;
        }
        if (poging === maxPogingen - 1) break;
        if (deadline !== undefined && nu() + wacht > deadline) throw new TijdOp();
        tel.opnieuw++;
        await slaap(wacht);
      }
      throw new MaileonFout(`Blijvende fout na ${maxPogingen} pogingen. ${laatste}`, 503);
    },
    telling: () => ({ ...tel }),
  };
}
