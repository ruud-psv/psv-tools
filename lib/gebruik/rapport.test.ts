import { test } from "node:test";
import assert from "node:assert/strict";

import { telOp } from "./optellen";
import { ALLE_TOOLS } from "./pad";
import { maakRapport } from "./rapport";
import { dagPlus } from "./tijd";
import type { DagTotaal, GebruikEvent, GebruikersRegister } from "./types";

const VANDAAG = "2026-12-11";

function ev(naam: string, tool: string, dag: string, gebruiker: string | null, eig?: Record<string, string>): GebruikEvent {
  return { naam, tool, pad: tool, ts: `${dag}T10:00:00Z`, gebruiker, bron: "browser", ...(eig ? { eig } : {}) };
}

function dagen(perDag: Record<string, GebruikEvent[]>): Map<string, DagTotaal> {
  return new Map(Object.entries(perDag).map(([dag, events]) => [dag, { dag, ...telOp(events) }]));
}

const UTM = "/dashboard/utm-builder";
const KENNIS = "/dashboard/kennisbank";

test("KPI's en tools over de periode, met de vorige periode ernaast", () => {
  const d = dagen({
    [VANDAAG]: [ev("pagina_bekeken", UTM, VANDAAG, "aaa"), ev("link_gemaakt", UTM, VANDAAG, "aaa"), ev("link_gekopieerd", UTM, VANDAAG, "aaa")],
    [dagPlus(VANDAAG, -3)]: [ev("pagina_bekeken", UTM, dagPlus(VANDAAG, -3), "bbb"), ev("pagina_bekeken", KENNIS, dagPlus(VANDAAG, -3), "bbb")],
    [dagPlus(VANDAAG, -10)]: [ev("pagina_bekeken", UTM, dagPlus(VANDAAG, -10), "aaa")],
  });
  const register: GebruikersRegister = {
    aaa: { eerste: dagPlus(VANDAAG, -10), laatst: VANDAAG, tools: { [UTM]: dagPlus(VANDAAG, -10) } },
    bbb: { eerste: dagPlus(VANDAAG, -3), laatst: dagPlus(VANDAAG, -3), tools: { [UTM]: dagPlus(VANDAAG, -3), [KENNIS]: dagPlus(VANDAAG, -3) } },
  };
  const r = maakRapport({ dagen: d, register, periode: 7, vandaag: VANDAAG, metenSinds: dagPlus(VANDAAG, -10) });

  assert.deepEqual(r.periode, { van: "2026-12-05", tot: VANDAAG, dagen: 7 });
  assert.deepEqual(r.vorige, { van: "2026-11-28", tot: "2026-12-04" });
  assert.deepEqual(r.kpi.actief, { nu: 2, vorige: 1 });
  assert.deepEqual(r.kpi.weergaven, { nu: 3, vorige: 1 });
  assert.deepEqual(r.kpi.acties, { nu: 2, vorige: 0 });
  assert.deepEqual(r.kpi.nieuw, { nu: 1, vorige: 1 });
  assert.equal(r.trend.length, 7);

  const utm = r.tools.find((t) => t.tool === UTM)!;
  assert.equal(utm.weergaven, 2);
  assert.equal(utm.gebruikers, 2);
  assert.equal(utm.nieuw, 1); // bbb
  assert.equal(utm.terugkerend, 1); // aaa
  assert.equal(utm.acties, 2);
  assert.equal(utm.laatstGebruikt, VANDAAG);
  assert.deepEqual(
    utm.events.map((e) => [e.label, e.aantal]),
    [
      ["link gekopieerd", 1],
      ["UTM-link gemaakt", 1],
    ]
  );
  assert.deepEqual(utm.nietGebeurd, []);

  const kennis = r.tools.find((t) => t.tool === KENNIS)!;
  assert.deepEqual(kennis.nietGebeurd, ["vraag beantwoord", "ontbrekende informatie gemeld"]);

  // Elke tool staat erin, ook zonder gebruik; nog geen 90 dagen gemeten, dus geen "90 dagen niet gebruikt".
  for (const t of ALLE_TOOLS) assert.ok(r.tools.some((rij) => rij.tool === t.href), t.href);
  assert.ok(r.tools.every((t) => !t.zonderGebruik90));
});

test("acties: alles wat iemand in een tool deed, met namen in gewone taal; signalen tellen niet mee", () => {
  const COPY = "/dashboard/copy-generator";
  const d = dagen({
    [VANDAAG]: [
      ev("pagina_bekeken", COPY, VANDAAG, "aaa"),
      ev("copy_gegenereerd", COPY, VANDAAG, "aaa", { soort: "mail_nl" }),
      ev("copy_gegenereerd", COPY, VANDAAG, "bbb", { soort: "mail_nl" }),
      ev("copy_gegenereerd", COPY, VANDAAG, "bbb", { soort: "partner_copy" }),
      ev("link_gekopieerd", COPY, VANDAAG, "aaa"), // staat niet bij de tool in het meetplan, telt toch mee
      ev("fout_getoond", COPY, VANDAAG, "aaa"),
    ],
  });
  const r = maakRapport({ dagen: d, register: {}, periode: 7, vandaag: VANDAAG, metenSinds: VANDAAG });
  const copy = r.tools.find((t) => t.tool === COPY)!;
  assert.equal(copy.acties, 4);
  assert.equal(r.kpi.acties.nu, 4);
  assert.deepEqual(
    copy.events.map((e) => e.label),
    ["copy gegenereerd", "link gekopieerd"]
  );
  assert.deepEqual(copy.events[0].eig.soort, [
    { waarde: "mail_nl", naam: "PSV-mailing", aantal: 2 },
    { waarde: "partner_copy", naam: "partnermailing", aantal: 1 },
  ]);
  assert.equal(copy.events[0].gebruikers, 2);
  assert.deepEqual(copy.nietGebeurd, ["copy aangevraagd", "vervolgvraag gesteld"]);
});

test("signalen: geen toegang, fouten, Wat is er nieuw en deellinks", () => {
  const d = dagen({
    [VANDAAG]: [
      ev("toegang_geweigerd", "/dashboard/paid-ads", VANDAAG, "aaa"),
      ev("toegang_geweigerd", "/dashboard/paid-ads", VANDAAG, "bbb"),
      ev("fout_getoond", UTM, VANDAAG, "aaa"),
      ev("nieuw_geklikt", "/dashboard", VANDAAG, "aaa", { melding: "2026-12-dm-accounts-triggers" }),
      ev("deellink_bekeken", "/share/dm", VANDAAG, null),
    ],
  });
  const r = maakRapport({ dagen: d, register: {}, periode: 30, vandaag: VANDAAG, metenSinds: VANDAAG });
  assert.deepEqual(r.signalen.toegangGeweigerd, [{ tool: "/dashboard/paid-ads", naam: "Paid Ads", aantal: 2 }]);
  assert.deepEqual(r.signalen.fouten, [{ tool: UTM, naam: "UTM Builder", aantal: 1 }]);
  assert.equal(r.signalen.nieuwGeklikt[0].aantal, 1);
  assert.match(r.signalen.nieuwGeklikt[0].titel, /DM Performance/);
  assert.deepEqual(r.signalen.deellinks, [{ tool: "/share/dm", naam: "Deellink DM Performance", aantal: 1 }]);
  assert.equal(r.tools.find((t) => t.tool === "/share/dm")?.soort, "deellink");
});

test("90 dagen niet gebruikt: alleen als er al 90 dagen wordt gemeten", () => {
  const oud = dagPlus(VANDAAG, -120);
  const d = dagen({ [oud]: [ev("pagina_bekeken", UTM, oud, "aaa")], [VANDAAG]: [ev("pagina_bekeken", KENNIS, VANDAAG, "aaa")] });
  const r = maakRapport({ dagen: d, register: {}, periode: 30, vandaag: VANDAAG, metenSinds: oud });
  assert.equal(r.tools.find((t) => t.tool === UTM)!.zonderGebruik90, true);
  assert.equal(r.tools.find((t) => t.tool === KENNIS)!.zonderGebruik90, false);
});

test("retentie: wie kwam 1 week na de eerste keer terug", () => {
  const start = dagPlus(VANDAAG, -30);
  const d = dagen({
    [start]: [ev("pagina_bekeken", UTM, start, "aaa"), ev("pagina_bekeken", UTM, start, "bbb")],
    [dagPlus(start, 8)]: [ev("pagina_bekeken", UTM, dagPlus(start, 8), "aaa")],
  });
  const register: GebruikersRegister = {
    aaa: { eerste: start, laatst: dagPlus(start, 8), tools: {} },
    bbb: { eerste: start, laatst: start, tools: {} },
    ccc: { eerste: dagPlus(VANDAAG, -2), laatst: VANDAAG, tools: {} }, // te kort geleden
  };
  const r = maakRapport({ dagen: d, register, periode: 30, vandaag: VANDAAG, metenSinds: start });
  assert.deepEqual(r.retentie.find((x) => x.week === 1), { week: 1, cohort: 2, terug: 1 });
  assert.deepEqual(r.retentie.find((x) => x.week === 12), { week: 12, cohort: 0, terug: 0 });
});

test("het rapport bevat nooit een pseudoniem", () => {
  const d = dagen({ [VANDAAG]: [ev("pagina_bekeken", UTM, VANDAAG, "c0ffee1234567890"), ev("link_gemaakt", UTM, VANDAAG, "c0ffee1234567890")] });
  const register: GebruikersRegister = { c0ffee1234567890: { eerste: VANDAAG, laatst: VANDAAG, tools: { [UTM]: VANDAAG } } };
  const r = maakRapport({ dagen: d, register, periode: 7, vandaag: VANDAAG, metenSinds: VANDAAG });
  assert.ok(!JSON.stringify(r).includes("c0ffee1234567890"));
});
