import type { MailingData } from "./types";

/**
 * Hoe de ruwe data van een mailing in de opslag staat: compact, want het gaat
 * om honderdduizenden ontvangers per mailing. Contact-ID's gesorteerd en als
 * verschil met de vorige ("delta"), tijden in seconden na de vroegste tijd.
 * Het geheel gaat daarna gezipt de opslag in (`opslag.ts`).
 *
 * Geen e-mailadressen: die komen hier nooit in.
 */

export interface RuweMailing {
  v: 1;
  mailingId: number;
  /** Contact-ID's van de ontvangers, oplopend, als delta. */
  ontvangers: number[];
  /** Per ontvanger: seconden na `tijdBasis`, of null als de tijd onbekend is. */
  tijden: (number | null)[];
  /** De vroegste ontvangsttijd in ms sinds epoch; null als geen enkele tijd bekend is. */
  tijdBasis: number | null;
  /** Contact-ID's van de unieke clickers met een ID, oplopend, als delta. */
  klikken: number[];
  /** Contact-ID's van wie zich via deze mailing afmeldde, oplopend, als delta. */
  afmeldingen: number[];
}

export function deltaCodeer(oplopend: ArrayLike<number>): number[] {
  const uit = new Array<number>(oplopend.length);
  let vorige = 0;
  for (let i = 0; i < oplopend.length; i++) {
    uit[i] = oplopend[i] - vorige;
    vorige = oplopend[i];
  }
  return uit;
}

export function deltaDecodeer(delta: ArrayLike<number>): number[] {
  const uit = new Array<number>(delta.length);
  let som = 0;
  for (let i = 0; i < delta.length; i++) {
    som += delta[i];
    uit[i] = som;
  }
  return uit;
}

/** Unieke ID's, oplopend. */
export function uniekOplopend(ids: ArrayLike<number>): number[] {
  return [...new Set(Array.from(ids))].sort((a, b) => a - b);
}

/**
 * Ontvangers ontdubbelen op contact-ID. Staat iemand er vaker in (bij een
 * trigger kan dat), dan telt de vroegste bekende tijd.
 */
export function ontdubbelOntvangers(contacts: ArrayLike<number>, ts: ArrayLike<number>): { contacts: number[]; ts: number[] } {
  const vroegst = new Map<number, number>();
  for (let i = 0; i < contacts.length; i++) {
    const id = contacts[i];
    const t = ts[i];
    const eerder = vroegst.get(id);
    if (eerder === undefined || (Number.isNaN(eerder) && !Number.isNaN(t)) || t < eerder) vroegst.set(id, t);
  }
  const ids = [...vroegst.keys()].sort((a, b) => a - b);
  return { contacts: ids, ts: ids.map((id) => vroegst.get(id)!) };
}

export function codeerMailing(data: MailingData): RuweMailing {
  const { contacts, ts } = ontdubbelOntvangers(data.contacts, data.ts);
  let basis = Infinity;
  for (const t of ts) if (!Number.isNaN(t) && t < basis) basis = t;
  const tijdBasis = Number.isFinite(basis) ? basis : null;
  return {
    v: 1,
    mailingId: data.mailingId,
    ontvangers: deltaCodeer(contacts),
    tijden: ts.map((t) => (tijdBasis === null || Number.isNaN(t) ? null : Math.round((t - tijdBasis) / 1000))),
    tijdBasis,
    klikken: deltaCodeer(uniekOplopend(data.clicks)),
    afmeldingen: deltaCodeer(uniekOplopend(data.unsubs)),
  };
}

export function decodeerMailing(ruw: RuweMailing): MailingData {
  const contacts = deltaDecodeer(ruw.ontvangers);
  const ts = new Float64Array(contacts.length);
  for (let i = 0; i < contacts.length; i++) {
    const s = ruw.tijden[i];
    ts[i] = ruw.tijdBasis === null || s === null || s === undefined ? NaN : ruw.tijdBasis + s * 1000;
  }
  return {
    mailingId: ruw.mailingId,
    contacts,
    ts,
    clicks: deltaDecodeer(ruw.klikken),
    unsubs: deltaDecodeer(ruw.afmeldingen),
  };
}

/**
 * Een tijd van Maileon ("2025-01-10 14:03:22", "2025-01-10 14:03:22.0",
 * "2025-01-10T14:03:22+01:00" of alleen "2025-01-10") als ms sinds epoch.
 * Zonder tijdzone als UTC gelezen: het gaat alleen om de volgorde, en alle
 * tijden komen uit hetzelfde account. NaN als het geen tijd is.
 */
export function leesTijd(waarde: string | null | undefined): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec((waarde ?? "").trim());
  if (!m) return NaN;
  const [, j, mnd, d, u = "0", min = "0", s = "0"] = m;
  const t = Date.UTC(Number(j), Number(mnd) - 1, Number(d), Number(u), Number(min), Number(s));
  return Number.isFinite(t) ? t : NaN;
}
