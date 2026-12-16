/**
 * Memberships uit Ringside: wat we bewaren en hoe een rij uit de stroom daarin
 * terechtkomt.
 *
 * Een membership is in SeatGeek een product van het type `Memberships`. Elke
 * periode is één verkoopregel in `/v1/sales` met `product_start_date` en
 * `product_end_date`; een verlenging is een nieuwe regel van dezelfde klant
 * (gemeten op 16 december 2026, zie `docs/memberships.md`). Ringside kan niet
 * op product filteren, dus de stroom wordt doorgelopen en alleen de geldige
 * membershipregels blijven bewaard (`applySale()`).
 *
 * Persoonsgegevens: per regel alleen een vingerafdruk van de eigenaar
 * (`ownerFingerprint()`, niet terug te rekenen). Geen naam, adres of
 * klantnummer. De pagina toont alleen aantallen.
 *
 * Dit bestand is puur: geen opslag en geen netwerk.
 */

import { getProductDisplayName } from "../ringside/products";
import { SOLD_SALE_TYPES } from "../ringside/sales";
import { ownerFingerprint } from "../ringside/seat-state";
import { isExcludedProduct } from "./groups";

/** Hoe iemand aan de periode kwam. */
export const CHANNEL_ONLINE = 0;
/** Door het systeem aangemaakt (`sale_point` SYSTEM): bijvoorbeeld de omzetting bij de start van Mijn PSV+. */
export const CHANNEL_SYSTEM = 1;
/** Aan de balie of door een medewerker. */
export const CHANNEL_OTHER = 2;

/**
 * Eén geldige periode, compact. `product` is de plaats in `productIds`, `owner`
 * de vingerafdruk van de eigenaar, `start` en `end` dagnummers (dagen sinds
 * 1970-01-01, de laatste dag telt mee), `cents` wat ervoor betaald is.
 */
export type MembershipRow = [product: number, owner: string, start: number, end: number, cents: number, channel: number];

export interface MembershipProduct {
  name: string;
  index: number;
}

export interface MembershipChecks {
  /** Geldige regels zonder begin- of einddatum; aangevuld met de transactiedatum en een jaar. */
  missingDates: number;
  /** Geldige regels zonder eigenaar; die tellen niet mee. */
  missingOwner: number;
  /** Membershipregels van een product dat niet in de productenlijst staat. */
  unknownProduct: number;
}

export interface MembershipData {
  productsCursor: string | null;
  salesCursor: string | null;
  productsRead: number;
  salesRead: number;
  /** `true` zodra `/v1/sales` één keer tot het eind is gelezen. */
  salesComplete: boolean;
  /** Wanneer de verkoop voor het laatst tot het eind van de stroom is bijgewerkt. */
  salesCaughtUpAt: string | null;
  /** Membershipproducten op `product_id` (kleine letters). */
  products: Record<string, MembershipProduct>;
  /** `product_id` per plaats; de regels verwijzen hiernaar. */
  productIds: string[];
  /** Per verkoopregel (`rowKey()`) de laatste versie, alleen zolang hij geldt. Honderdduizenden, dus compact. */
  rows: Record<string, MembershipRow>;
  checks: MembershipChecks;
}

export function emptyMembershipData(): MembershipData {
  return {
    productsCursor: null,
    salesCursor: null,
    productsRead: 0,
    salesRead: 0,
    salesComplete: false,
    salesCaughtUpAt: null,
    products: {},
    productIds: [],
    rows: {},
    checks: { missingDates: 0, missingOwner: 0, unknownProduct: 0 },
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function isTrue(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return typeof value === "string" && value.toLowerCase() === "true";
}

/* ---------- Dagen ---------- */

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` (ook met een tijd erachter) → dagnummer. De datum zelf, zonder tijdzone. */
export function dayNumber(value: unknown): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(value));
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null;
}

/** Dagnummer → `YYYY-MM-DD`. */
export function dayString(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/* ---------- Producten ---------- */

export interface ProductFeedRow {
  product_id?: unknown;
  product_type?: unknown;
  product_description?: unknown;
  product_details?: unknown;
}

/** Werkt de membershipproducten bij uit een pagina van `/v1/products`. */
export function applyProducts(data: MembershipData, rows: readonly ProductFeedRow[]): void {
  for (const row of rows) {
    if (text(row.product_type) !== "Memberships") continue;
    const productId = text(row.product_id).toLowerCase();
    if (!productId) continue;
    const name = getProductDisplayName(row) || text(row.product_description) || "Onbekend";
    if (isExcludedProduct(name)) continue;

    const existing = data.products[productId];
    if (existing) {
      existing.name = name;
      continue;
    }
    data.products[productId] = { name, index: data.productIds.length };
    data.productIds.push(productId);
  }
}

/* ---------- Verkoop ---------- */

export interface SalesFeedRow {
  _ringside_operation?: unknown;
  sales_item_id?: unknown;
  product_id?: unknown;
  item_type?: unknown;
  sale_type?: unknown;
  current_status?: unknown;
  forward_item_id?: unknown;
  transaction_date?: unknown;
  product_start_date?: unknown;
  product_end_date?: unknown;
  own_client_guid?: unknown;
  purch_client_guid?: unknown;
  price_after_discount?: unknown;
  total_price?: unknown;
  sale_point?: unknown;
  application_channel?: unknown;
}

/**
 * De sleutel van een verkoopregel: `sales_item_id` zonder streepjes. Niet
 * inkorten: de GUID's van SeatGeek zijn deels oplopend en delen lange stukken,
 * dus een deel ervan is niet uniek.
 */
export function rowKey(salesItemId: unknown): string {
  return text(salesItemId).toLowerCase().replace(/-/g, "");
}

const SOLD: ReadonlySet<string> = new Set(SOLD_SALE_TYPES);

/**
 * Of een regel een geldende periode is. Dezelfde definitie als een verkocht
 * ticket (`lib/ringside/sales.ts`), zonder `item_type`: een retour zet
 * `forward_item_id` op de oorspronkelijke regel, en de retourregel zelf is geen
 * `Sale`. Een reservering telt pas als hij bevestigd is.
 */
export function isValidMembershipRow(row: SalesFeedRow): boolean {
  return (
    SOLD.has(text(row.sale_type)) &&
    isTrue(row.current_status) &&
    (row.forward_item_id === null || row.forward_item_id === undefined || text(row.forward_item_id) === "")
  );
}

/** Bedrag in centen: `price_after_discount`, anders `total_price` ("€ 25,00"). */
export function priceCents(row: SalesFeedRow): number {
  const after = row.price_after_discount;
  if (typeof after === "number" && Number.isFinite(after)) return Math.round(after * 100);
  const raw = text(after) || text(row.total_price);
  if (!raw) return 0;
  // "€ 1.234,50" en "1234.50" allebei: alles behalve cijfers en het laatste scheidingsteken weg.
  const cleaned = raw.replace(/[^\d,.-]/g, "");
  const lastSep = Math.max(cleaned.lastIndexOf(","), cleaned.lastIndexOf("."));
  const normalized =
    lastSep >= 0 && cleaned.length - lastSep - 1 === 2
      ? `${cleaned.slice(0, lastSep).replace(/[,.]/g, "")}.${cleaned.slice(lastSep + 1)}`
      : cleaned.replace(/[,.]/g, "");
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
}

export function channelOf(row: SalesFeedRow): number {
  if (text(row.sale_point).toUpperCase() === "SYSTEM") return CHANNEL_SYSTEM;
  if (text(row.application_channel) === "eSRO") return CHANNEL_ONLINE;
  return CHANNEL_OTHER;
}

/** Wat een periode zonder einddatum krijgt: een jaar. */
const DEFAULT_LENGTH_DAYS = 365;

/**
 * Verwerkt één verkoopregel. Geeft `true` als er iets veranderde.
 *
 * De laatste versie van een regel (zelfde `sales_item_id`) wint. Geldt hij niet
 * meer (retour, verwijderd), dan gaat hij eruit. Zo bewaren we alleen wat telt.
 */
export function applySale(data: MembershipData, row: SalesFeedRow): boolean {
  const key = rowKey(row.sales_item_id);
  if (!key) return false;

  const productId = text(row.product_id).toLowerCase();
  const product = data.products[productId];
  if (!product) {
    // Ook een verwijderde regel van een product dat we niet kennen, kan van ons zijn.
    if (data.rows[key]) {
      delete data.rows[key];
      return true;
    }
    if (text(row.item_type) === "Membership" && row._ringside_operation !== "D") data.checks.unknownProduct++;
    return false;
  }

  if (row._ringside_operation === "D" || !isValidMembershipRow(row)) {
    if (!data.rows[key]) return false;
    delete data.rows[key];
    return true;
  }

  const owner = ownerFingerprint(text(row.own_client_guid) ? row.own_client_guid : row.purch_client_guid);
  if (!owner) {
    data.checks.missingOwner++;
    delete data.rows[key];
    return false;
  }

  let start = dayNumber(row.product_start_date);
  let end = dayNumber(row.product_end_date);
  if (start === null || end === null) {
    data.checks.missingDates++;
    start ??= dayNumber(row.transaction_date);
    if (start === null) return false;
    end ??= start + DEFAULT_LENGTH_DAYS - 1;
  }
  if (end < start) end = start;

  data.rows[key] = [product.index, owner, start, end, priceCents(row), channelOf(row)];
  return true;
}
