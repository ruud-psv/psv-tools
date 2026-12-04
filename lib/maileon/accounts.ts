/**
 * De Maileon-accounts van PSV. Elk account heeft een eigen API-sleutel in
 * Vercel; een sleutel geeft alleen toegang tot zijn eigen account.
 *
 * Dit bestand leest `process.env` alleen in `sleutelVoor`, zodat het dashboard
 * de namen kan importeren zonder sleutels mee te nemen.
 */

export const MAILEON_ACCOUNTS = [
  { id: "psv", naam: "PSV", sleutel: "MAILEON_API_KEY" },
  { id: "operational", naam: "PSV Operational", sleutel: "MAILEON_API_KEY_OPERATIONAL" },
  { id: "business", naam: "PSV Business", sleutel: "MAILEON_API_KEY_BUSINESS" },
  { id: "campaigns", naam: "PSV Campaigns", sleutel: "MAILEON_API_KEY_CAMPAIGNS" },
] as const;

export type MaileonAccountId = (typeof MAILEON_ACCOUNTS)[number]["id"];

/** Alle accounts samen. */
export const TOTAAL = "totaal";
export type AccountKeuze = MaileonAccountId | typeof TOTAAL;

/** De keuzes op DM Performance, in deze volgorde. */
export const ACCOUNT_KEUZES: { id: AccountKeuze; naam: string }[] = [
  { id: TOTAAL, naam: "Totaal" },
  ...MAILEON_ACCOUNTS.map(({ id, naam }) => ({ id, naam })),
];

/**
 * Campagnes: mailings die op een moment verstuurd zijn.
 * Triggers: doorlopende mails van triggers en automations, plus de
 * bevestigingsmails bij aanmelden (double opt-in).
 */
export type MailingSoort = "campagnes" | "triggers";

export function isAccountId(waarde: unknown): waarde is MaileonAccountId {
  return MAILEON_ACCOUNTS.some((a) => a.id === waarde);
}

/**
 * De keuze uit een verzoek. Zonder keuze het PSV-account, zoals vroeger, zodat
 * oude deellinks en de rapportage hetzelfde blijven tonen.
 */
export function leesAccountKeuze(waarde: string | null | undefined): AccountKeuze | null {
  if (!waarde) return "psv";
  if (waarde === TOTAAL || isAccountId(waarde)) return waarde;
  return null;
}

export function leesSoort(waarde: string | null | undefined): MailingSoort | null {
  if (!waarde) return "campagnes";
  if (waarde === "campagnes" || waarde === "triggers") return waarde;
  return null;
}

export function accountsVoor(keuze: AccountKeuze): MaileonAccountId[] {
  return keuze === TOTAAL ? MAILEON_ACCOUNTS.map((a) => a.id) : [keuze];
}

export function accountNaam(id: AccountKeuze): string {
  return ACCOUNT_KEUZES.find((a) => a.id === id)?.naam ?? id;
}

export function sleutelNaam(id: MaileonAccountId): string {
  return MAILEON_ACCOUNTS.find((a) => a.id === id)!.sleutel;
}

/** De API-sleutel van een account, of null als die niet in Vercel staat. */
export function sleutelVoor(id: MaileonAccountId, env: Record<string, string | undefined> = process.env): string | null {
  return env[sleutelNaam(id)]?.trim() || null;
}
