import { ASANA_API } from "@/lib/asana/client";
import { blokken, inhoud } from "@/lib/maileon/rapport";

/**
 * De keuzelijsten van stap 1: de exploitaties uit Asana en de opt-ins uit
 * Maileon. De doelgroepen komen voorlopig uit de instellingen van
 * Contactdruk, zodat de check op contactdruk klopt.
 */

/** Het veld "PSV | Exploitatie" (meerkeuze) in PRODUCTIE | Digital Marketing. */
export const EXPLOITATIE_VELD = "1211289835529415";

/**
 * De opties van dat veld op 15 december 2026, voor als Asana niet antwoordt.
 * De lijst uit Asana zelf gaat voor: een nieuwe optie daar staat er zo vanzelf in.
 */
export const STANDAARD_EXPLOITATIES = [
  "MKT", "MEDIA", "STADION", "Phillips Stadion", "ACA", "ACADEMY", "BUSINESS", "ESPORTS", "FANCLUB", "FINANCE",
  "FOUNDATION", "JONG", "MERCH", "PSV Media", "TOURS", "N.BUSINESS", "PARTNER", "PO", "SOCCERSCHOOL", "MIJN PSV+",
  "PSV1", "TICKETING", "VROUWEN", "FACILITAIR", "SOCIAL", "PERS/COM", "ICT", "B&D", "OTHER", "EVENTS", "PLAY",
  "VITALITY", "FANDESK",
];

/** De namen van de opties die aan staan, zoals Asana ze geeft (`enum_options`). */
export function leesExploitaties(ruw: unknown): string[] {
  const opties = (ruw as { enum_options?: { name?: unknown; enabled?: unknown }[] } | null)?.enum_options ?? [];
  const namen = opties
    .filter((o) => o.enabled !== false && typeof o.name === "string")
    .map((o) => (o.name as string).trim())
    .filter(Boolean);
  return [...new Set(namen)];
}

export async function exploitatiesUitAsana(token: string, doeFetch: typeof fetch = fetch): Promise<string[]> {
  const url = new URL(`${ASANA_API}/custom_fields/${EXPLOITATIE_VELD}`);
  url.searchParams.set("opt_fields", "enum_options.name,enum_options.enabled");
  const res = await doeFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Asana gaf ${res.status} op het veld PSV | Exploitatie.`);
  const namen = leesExploitaties(((await res.json()) as { data?: unknown }).data);
  if (!namen.length) throw new Error("Het veld PSV | Exploitatie heeft geen opties.");
  return namen;
}

/* ---------- Opt-ins uit Maileon ---------- */

export interface OptIn {
  /** De preference in Maileon, zoals "Ticketing". */
  naam: string;
  /** De groep in Maileon, zoals "Email". */
  categorie: string;
  /** De omschrijving in Maileon (op de voorkeurenpagina), zoals "PSV Kaartverkoop thuiswedstrijden". */
  omschrijving: string;
}

/** `<preference_categories><preference_category><name/>…` */
export function leesCategorieen(xml: string): string[] {
  return blokken(xml, "preference_category").map((b) => inhoud(b, "name")).filter(Boolean);
}

/** `<preferences><preference><name/><description/><category/>…` */
export function leesPreferences(xml: string, categorie: string): OptIn[] {
  return blokken(xml, "preference")
    .map((b) => ({ naam: inhoud(b, "name"), categorie: inhoud(b, "category") || categorie, omschrijving: inhoud(b, "description") }))
    .filter((o) => o.naam);
}

/** Alle preferences van alle groepen in Maileon, op naam gesorteerd. */
export async function optInsUitMaileon(vraag: (pad: string) => Promise<string>): Promise<OptIn[]> {
  const categorieen = leesCategorieen(await vraag("/contacts/preference_categories"));
  const perGroep = await Promise.all(
    categorieen.map(async (c) => leesPreferences(await vraag(`/contacts/preference_categories/${encodeURIComponent(c)}/preferences`), c))
  );
  return perGroep.flat().sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
}

/** De tekst voor in de footer: de omschrijving als die er is, anders de naam. */
export function footerNaam(optIn: Pick<OptIn, "naam" | "omschrijving">): string {
  return optIn.omschrijving.trim() || optIn.naam.trim();
}
