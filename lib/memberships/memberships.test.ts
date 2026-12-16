import { test } from "node:test";
import assert from "node:assert/strict";

import { analyzeGroup, buildMembershipSummary } from "./analysis";
import {
  CHANNEL_ONLINE,
  CHANNEL_SYSTEM,
  applyProducts,
  applySale,
  dayNumber,
  dayString,
  emptyMembershipData,
  priceCents,
  rowKey,
  type MembershipData,
  type SalesFeedRow,
} from "./data";
import { groupOf } from "./groups";

const PLUS = "b0a78090-e3cc-ef11-84e8-b1c3eab7ea25";
const PLUS_CC = "135e9fc8-0f03-f011-84f5-ca8b17d336f8";
const FANCLUB = "d948de05-7fe7-ea11-a9d2-026f7c91f9fe";

function withProducts(): MembershipData {
  const data = emptyMembershipData();
  applyProducts(data, [
    { product_id: PLUS.toUpperCase(), product_type: "Memberships", product_description: "Mijn PSV+" },
    { product_id: PLUS_CC, product_type: "Memberships", product_description: "Mijn PSV+ (inclusief Club Card)" },
    { product_id: FANCLUB, product_type: "Memberships", product_description: "PSV Fanclub" },
    { product_id: "wacht", product_type: "Memberships", product_description: "Wachtlijst" },
    { product_id: "event", product_type: "Event", product_description: "PSV - AZ" },
  ]);
  return data;
}

let counter = 0;
function sale(product: string, owner: string, start: string, end: string, extra: Partial<SalesFeedRow> = {}): SalesFeedRow {
  counter++;
  return {
    _ringside_operation: "U",
    sales_item_id: `00000000-0000-0000-0000-${String(counter).padStart(12, "0")}`,
    product_id: product,
    item_type: "Membership",
    sale_type: "Sale",
    current_status: true,
    forward_item_id: null,
    transaction_date: `${start}T10:00:00`,
    product_start_date: start,
    product_end_date: end,
    own_client_guid: owner,
    purch_client_guid: owner,
    price_after_discount: 25,
    total_price: "€ 25,00",
    sale_point: "Internet PSV - eSRO",
    application_channel: "eSRO",
    ...extra,
  };
}

test("producten: alleen memberships, zonder de wachtlijst; product_id in kleine letters", () => {
  const data = withProducts();
  assert.deepEqual(data.productIds, [PLUS, PLUS_CC, FANCLUB]);
  assert.equal(data.products[PLUS].name, "Mijn PSV+");
  // Opnieuw binnenkomen verandert de plaats niet.
  applyProducts(data, [{ product_id: PLUS, product_type: "Memberships", product_description: "Mijn PSV+ nieuw" }]);
  assert.equal(data.products[PLUS].index, 0);
  assert.equal(data.products[PLUS].name, "Mijn PSV+ nieuw");
});

test("verkoop: een geldige periode wordt bewaard, een retour haalt hem eraf", () => {
  const data = withProducts();
  const row = sale(PLUS, "GUID-A", "2025-07-01", "2026-06-30");
  assert.equal(applySale(data, row), true);
  const stored = data.rows[rowKey(row.sales_item_id)];
  assert.deepEqual(stored.slice(2), [dayNumber("2025-07-01"), dayNumber("2026-06-30"), 2500, CHANNEL_ONLINE]);
  assert.equal(stored[0], 0);
  assert.equal(stored[1].length, 16);
  assert.ok(!stored[1].includes("GUID"), "de GUID zelf wordt niet bewaard");

  // De retour zet forward_item_id op dezelfde regel.
  assert.equal(applySale(data, { ...row, forward_item_id: "11111111-2222-3333-4444-555555555555" }), true);
  assert.equal(Object.keys(data.rows).length, 0);

  // De retourregel zelf telt niet.
  assert.equal(applySale(data, sale(PLUS, "GUID-A", "2025-07-01", "2026-06-30", { sale_type: "Return" })), false);
  // Een onbevestigde reservering ook niet.
  assert.equal(applySale(data, sale(PLUS, "GUID-A", "2025-07-01", "2026-06-30", { sale_type: "Reservation" })), false);
  assert.equal(Object.keys(data.rows).length, 0);
});

test("verkoop: een verwijderde regel gaat eruit; regels van andere producten tellen niet", () => {
  const data = withProducts();
  const row = sale(FANCLUB, "GUID-B", "2025-07-01", "2026-06-30");
  applySale(data, row);
  assert.equal(applySale(data, { ...row, _ringside_operation: "D" }), true);
  assert.equal(Object.keys(data.rows).length, 0);

  assert.equal(applySale(data, sale("onbekend", "GUID-B", "2025-07-01", "2026-06-30")), false);
  assert.equal(data.checks.unknownProduct, 1);
  assert.equal(applySale(data, sale("event", "GUID-B", "2025-07-01", "2026-06-30", { item_type: "Ticket" })), false);
  assert.equal(data.checks.unknownProduct, 1);
});

test("verkoop: zonder datums een jaar vanaf de transactie, zonder eigenaar niet", () => {
  const data = withProducts();
  const row = sale(PLUS, "GUID-C", "2025-08-08", "2026-08-08", { product_start_date: null, product_end_date: null });
  applySale(data, row);
  const stored = data.rows[rowKey(row.sales_item_id)];
  assert.equal(dayString(stored[2]), "2025-08-08");
  assert.equal(dayString(stored[3]), "2026-08-07");
  assert.equal(data.checks.missingDates, 1);

  assert.equal(applySale(data, sale(PLUS, "", "2025-08-08", "2026-08-08", { purch_client_guid: null })), false);
  assert.equal(data.checks.missingOwner, 1);
});

test("verkoop: gratis omzetting door het systeem", () => {
  const data = withProducts();
  const row = sale(PLUS, "GUID-D", "2025-06-25", "2026-06-30", {
    price_after_discount: 0,
    total_price: "€ 0,00",
    sale_point: "SYSTEM",
    application_channel: "Internal",
  });
  applySale(data, row);
  const stored = data.rows[rowKey(row.sales_item_id)];
  assert.equal(stored[4], 0);
  assert.equal(stored[5], CHANNEL_SYSTEM);
});

test("priceCents leest getallen en bedragen in euro's", () => {
  assert.equal(priceCents({ price_after_discount: 15 }), 1500);
  assert.equal(priceCents({ price_after_discount: "19.95" }), 1995);
  assert.equal(priceCents({ price_after_discount: null, total_price: "€ 1.234,50" }), 123450);
  assert.equal(priceCents({ price_after_discount: null, total_price: "€ 45,00" }), 4500);
  assert.equal(priceCents({}), 0);
});

test("groepen: varianten van Mijn PSV+ samen, Phoxy en FC PSV apart, de rest op zichzelf", () => {
  assert.equal(groupOf("a", "Mijn PSV+").id, "mijn-psv-plus");
  assert.equal(groupOf("a", "Mijn PSV+ (inclusief Club Card)").id, "mijn-psv-plus");
  assert.equal(groupOf("a", "Mijn PSV+ & Supportersvereniging PSV").id, "mijn-psv-plus");
  assert.equal(groupOf("a", "PSV Fanclub").id, "fanclub");
  assert.equal(groupOf("a", "Kidsclub indien SCC").id, "fanclub");
  assert.equal(groupOf("a", "PSV Club Card").id, "club-card");
  assert.equal(groupOf("a", "SCC Club Card Supportersvereniging PSV").id, "club-card");
  assert.equal(groupOf("a", "Phoxy Club 0 tot en met 2 jaar").id, "phoxy");
  assert.equal(groupOf("a", "FC PSV indien SCC (7 tot en met 10 jaar)").id, "fc-psv");
  assert.deepEqual(groupOf("x1", "AmateurPartnerCard"), { id: "product-x1", name: "AmateurPartnerCard", description: null });
});

const TODAY = "2026-12-16";
const T = dayNumber(TODAY)!;

function p(owner: string, start: string, end: string, paid = true, product = 0) {
  return { product, owner, start: dayNumber(start)!, end: dayNumber(end)!, paid };
}

test("analyse: leden, nieuw, verlengd, gestopt, terug en nog open", () => {
  const result = analyzeGroup(
    [
      // A: betaald, verlengt aansluitend.
      p("A", "2025-07-01", "2026-06-30"),
      p("A", "2026-07-01", "2027-06-30"),
      // B: gratis omgezet, stopt.
      p("B", "2025-06-25", "2026-06-30", false),
      // C: nieuw, deze maand.
      p("C", "2026-12-01", "2027-11-30"),
      // D: stopte in 2024, kwam terug.
      p("D", "2024-01-01", "2024-12-31"),
      p("D", "2026-03-01", "2027-02-28"),
      // E: net verlopen, kan nog verlengen.
      p("E", "2025-12-01", "2026-11-30"),
    ],
    T
  );

  assert.equal(result.kpis.active, 3);
  assert.equal(result.kpis.activePaid, 3);
  assert.equal(result.kpis.activeFree, 0);
  assert.equal(result.kpis.nieuw30, 1);
  assert.deepEqual(result.kpis.renewal12, { verlengd: 1, gestopt: 1, open: 1, rate: 0.5 });
  assert.deepEqual(result.kpis.renewal12Free, { verlengd: 0, gestopt: 1, open: 0, rate: 0 });
  assert.deepEqual(result.kpis.renewal12Paid, { verlengd: 1, gestopt: 0, open: 1, rate: 1 });
  assert.equal(result.kpis.expiring30, 0);
  assert.equal(result.kpis.expiring90, 1);
  assert.equal(result.firstDay, "2024-01-01");

  const month = (m: string) => result.months.find((x) => x.month === m)!;
  assert.equal(month("2025-07").nieuw, 1);
  assert.equal(month("2026-07").verlengd, 1);
  assert.equal(month("2026-03").terug, 1);
  assert.deepEqual(month("2026-06").einde, { verlengd: 1, gestopt: 1, open: 0 });
  assert.deepEqual(month("2026-11").einde, { verlengd: 0, gestopt: 0, open: 1 });
  // Eind juni 2026: A, B, D en E.
  assert.equal(month("2026-06").active, 4);
  assert.equal(month("2026-06").activePaid, 3);
  // De lopende maand telt tot vandaag.
  assert.equal(result.months.at(-1)!.month, "2026-12");
  assert.equal(result.months.at(-1)!.active, 3);

  const season = (s: string) => result.seasons.find((x) => x.season === s)!;
  // In 2025/26 waren A, B, D en E lid.
  assert.equal(season("2025/26").members, 4);
  assert.equal(season("2025/26").renewalRate, 0.5);
  assert.equal(season("2026/27").partial, true);
  assert.equal(season("2026/27").members, 4);

  assert.equal(result.upcoming[0].month, "2026-12");
  assert.equal(result.upcoming.find((u) => u.month === "2027-02")!.count, 1);
});

test("analyse: een wissel van variant halverwege en een dubbele periode tellen niet", () => {
  const result = analyzeGroup(
    [
      p("A", "2025-07-01", "2026-06-30", true, 0),
      // Halverwege naar de variant met Club Card.
      p("A", "2025-12-01", "2026-11-30", true, 1),
      // Dezelfde periode twee keer.
      p("B", "2026-01-01", "2026-12-31"),
      p("B", "2026-01-01", "2026-12-31"),
    ],
    T
  );
  assert.equal(result.kpis.active, 1);
  assert.equal(result.months.reduce((n, m) => n + m.nieuw, 0), 2);
  assert.equal(result.months.reduce((n, m) => n + m.verlengd, 0), 0);
  // A liep af op 30 november en heeft nog tot eind januari om te verlengen.
  assert.deepEqual(result.kpis.renewal12, { verlengd: 0, gestopt: 0, open: 1, rate: null });
});

test("analyse: een kaart zonder einde", () => {
  const result = analyzeGroup([p("A", "2015-02-09", "2099-01-01"), p("B", "2023-06-06", "2105-01-31")], T);
  assert.equal(result.openEnded, true);
  assert.equal(result.kpis.active, 2);
  assert.equal(result.kpis.expiring90, 0);
  assert.deepEqual(result.kpis.renewal12, { verlengd: 0, gestopt: 0, open: 0, rate: null });
});

test("samenvatting: per groep, met de producten erin", () => {
  const data = withProducts();
  applySale(data, sale(PLUS, "GUID-A", "2025-07-01", "2026-06-30"));
  applySale(data, sale(PLUS_CC, "GUID-A", "2026-07-01", "2027-06-30"));
  applySale(data, sale(FANCLUB, "GUID-K", "2026-07-01", "2027-06-30"));

  const summary = buildMembershipSummary(data, TODAY, "2026-12-16T05:00:00.000Z");
  assert.deepEqual(summary.groups.map((g) => g.id), ["mijn-psv-plus", "fanclub"]);
  const plus = summary.groups[0];
  assert.equal(plus.kpis.active, 1);
  assert.deepEqual(plus.kpis.renewal12, { verlengd: 1, gestopt: 0, open: 0, rate: 1 });
  assert.deepEqual(
    plus.products.map((x) => [x.name, x.active]),
    [
      ["Mijn PSV+ (inclusief Club Card)", 1],
      ["Mijn PSV+", 0],
    ]
  );
  assert.equal(summary.rows, 3);
  assert.equal(summary.graceDays, 60);
});

test("samenvatting: een los product zonder recente leden krijgt geen knop", () => {
  const data = withProducts();
  applyProducts(data, [
    { product_id: "oud", product_type: "Memberships", product_description: "" },
    { product_id: "partner", product_type: "Memberships", product_description: "AmateurPartnerCard" },
  ]);
  applySale(data, sale("oud", "GUID-O", "2014-10-01", "2016-11-30"));
  applySale(data, sale("partner", "GUID-P", "2022-08-31", "2099-12-31"));
  applySale(data, sale(FANCLUB, "GUID-K", "2019-07-01", "2020-06-30"));

  const summary = buildMembershipSummary(data, TODAY);
  // De Fanclub is een vaste groep en blijft, ook zonder leden nu.
  assert.deepEqual(summary.groups.map((g) => g.name), ["PSV Fanclub", "AmateurPartnerCard"]);
});
