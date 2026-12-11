import { euro } from "./advertentiesets";
import { AD_ACCOUNT_ID } from "./account";
import { paren, type Aanbeveling, type AanbevelingCijfers, type Niveau } from "./analyse";

/**
 * De compacte werklijst op `/yves/paid-ads`: per aanbeveling of voorstel één
 * regel met de cijfers, de actie in een paar woorden en een link naar Ads
 * Manager. Puur, zodat de pagina en de tests dezelfde regels gebruiken.
 */

const ADS_MANAGER = "https://adsmanager.facebook.com/adsmanager/manage";

const ID = /^\d{5,25}$/;

/**
 * Een link die het item opent in Ads Manager, in het bewerkscherm (`/edit`).
 * Met de campagne en advertentieset erboven, zodat Ads Manager op dat ene
 * item filtert in plaats van het hele account te tonen.
 */
export function adsManagerLink(
  niveau: Niveau,
  id: string,
  ouders: { campagneId?: string; advertentiesetId?: string } = {}
): string {
  const act = AD_ACCOUNT_ID.replace(/^act_/, "");
  const pad = niveau === "campagne" ? "campaigns" : niveau === "advertentie" ? "ads" : "adsets";
  const params = new URLSearchParams({ act });
  const campagne = niveau === "campagne" ? id : ouders.campagneId;
  const set = niveau === "advertentieset" ? id : niveau === "advertentie" ? ouders.advertentiesetId : undefined;
  if (campagne && ID.test(campagne)) params.set("selected_campaign_ids", campagne);
  if (set && ID.test(set)) params.set("selected_adset_ids", set);
  if (niveau === "advertentie") params.set("selected_ad_ids", id);
  return `${ADS_MANAGER}/${pad}/edit?${params.toString()}`;
}

/** Het item van de regel in Ads Manager: waar de aanbeveling of het voorstel over gaat. */
export function linkVoor(a: Aanbeveling): string | null {
  const doel = a.itemId ?? a.argumenten?.entity_id ?? a.advertentiesetId;
  if (doel === undefined || doel === null || !ID.test(String(doel))) return null;
  // Oudere aanbevelingen zonder niveau gaan over de advertentieset.
  const niveau = a.niveau ?? "advertentieset";
  const id = !a.itemId && !a.niveau && a.advertentiesetId ? a.advertentiesetId : String(doel);
  return adsManagerLink(niveau, id, {
    campagneId: a.campagneId ?? a.cijfers?.campagneId,
    advertentiesetId: a.advertentiesetId || undefined,
  });
}

/** Een bedrag zonder centen als het een heel bedrag is: "€ 50", anders "€ 4,10". */
function bedrag(n: number): string {
  return Number.isInteger(n) ? `€ ${new Intl.NumberFormat("nl-NL").format(n)}` : euro(n);
}

function euroUitCenten(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n / 100 : null;
}

function datumKort(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (!Number.isFinite(t)) return null;
  return new Date(t).toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: "Europe/Amsterdam" });
}

/**
 * Wat er verandert, in een paar woorden: "Dagbudget € 50,00 → € 60,00",
 * "Pauzeren", "Naam → …". Zonder herkenbare velden de omschrijving van het
 * model.
 */
export function actieSamenvatting(a: Aanbeveling): string {
  if (!a.argumenten) return kort(a.wijziging || a.titel);
  const velden = new Map<string, unknown>();
  for (const [k, w] of paren(a.argumenten)) if (!velden.has(k)) velden.set(k, w);

  const delen: string[] = [];
  const budget = a.cijfers?.budget;
  for (const [sleutel, label, soort] of [
    ["daily_budget", "Dagbudget", "dag"],
    ["lifetime_budget", "Looptijdbudget", "looptijd"],
  ] as const) {
    const nieuw = euroUitCenten(velden.get(sleutel));
    if (nieuw === null) continue;
    const oud = budget && budget.soort === soort && String(budget.entityId) === String(a.argumenten.entity_id) ? budget.euro : null;
    delen.push(oud !== null ? `${label} ${bedrag(oud)} → ${bedrag(nieuw)}` : `${label} naar ${bedrag(nieuw)}`);
  }
  if (velden.get("status") === "PAUSED") delen.push("Pauzeren");
  if (typeof velden.get("name") === "string") delen.push(`Naam → "${kort(velden.get("name") as string, 60)}"`);
  const eind = datumKort(velden.get("end_time"));
  if (eind) delen.push(`Einddatum → ${eind}`);
  const bod = euroUitCenten(velden.get("bid_amount"));
  if (bod !== null) delen.push(`Bod → ${bedrag(bod)}`);
  if (typeof velden.get("bid_strategy") === "string") delen.push(`Biedstrategie → ${velden.get("bid_strategy")}`);
  return delen.length ? delen.join("; ") : kort(a.wijziging || a.titel);
}

function kort(tekst: string, max = 120): string {
  const t = tekst.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export type Toon = "goed" | "slecht" | "neutraal";

/** De CPA tegenover het doel: "€ 4,10" met "32% onder doel". */
export function cpaRegel(c: AanbevelingCijfers): { cpa: string; doel: string | null; toon: Toon } {
  if (c.cpa === null) return { cpa: "geen resultaten", doel: null, toon: c.besteed > 0 ? "slecht" : "neutraal" };
  if (c.cpaDoel === null) return { cpa: euro(c.cpa), doel: "geen doel", toon: "neutraal" };
  const pct = Math.round(((c.cpa - c.cpaDoel) / c.cpaDoel) * 100);
  if (pct === 0) return { cpa: euro(c.cpa), doel: "op doel", toon: "neutraal" };
  return { cpa: euro(c.cpa), doel: `${Math.abs(pct)}% ${pct < 0 ? "onder" : "boven"} doel`, toon: pct < 0 ? "goed" : "slecht" };
}

/** Hoe de CPA verandert tegenover de periode daarvoor. Een hogere CPA is slechter. */
export function cpaTrend(c: AanbevelingCijfers): { pijl: "↑" | "↓" | "→"; tekst: string; toon: Toon } | null {
  if (c.cpa === null || c.cpaVorige === null || c.cpaVorige === 0) return null;
  const pct = Math.round(((c.cpa - c.cpaVorige) / c.cpaVorige) * 100);
  if (Math.abs(pct) < 5) return { pijl: "→", tekst: "gelijk", toon: "neutraal" };
  return { pijl: pct > 0 ? "↑" : "↓", tekst: `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`, toon: pct > 0 ? "slecht" : "goed" };
}

/** Staat dit nog open: nog geen besluit, of doorvoeren mislukte. */
export function isOpen(a: Aanbeveling): boolean {
  return a.status === "open" || a.status === "mislukt";
}

/** Kan dit met één klik worden doorgevoerd? */
export function kanDoorvoeren(a: Aanbeveling): boolean {
  return isOpen(a) && a.uitvoering === "doorvoeren" && Boolean(a.argumenten);
}
