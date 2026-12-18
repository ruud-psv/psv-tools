import { test } from "node:test";
import assert from "node:assert/strict";
import type { BlueconicApi, BlueconicConfig, RuwProfiel } from "./blueconic";
import {
  MIN_PROFIELEN,
  isPersoonlijk,
  isRelevant,
  leesEigenschappen,
  leesEventSoorten,
  leesSegment,
  vatSamen,
  verkenBlueconic,
} from "./blueconic-verkenning";

function profiel(waarden: Record<string, string[]>): RuwProfiel {
  return { id: null, eigenschappen: new Map(Object.entries(waarden)) };
}

test("relevant: woorden over inloggen en de platformen, ook in ID's met underscores", () => {
  assert.ok(isRelevant("[Persoon] SSO Ingelogd Datum (meest recent)"));
  assert.ok(isRelevant("_persoon_sso_ingelogd_datum_meest_recent_"));
  assert.ok(isRelevant("[Fan Identificatie] Heeft SSO ID"));
  assert.ok(isRelevant("Laatst bezocht: PSV App"));
  assert.ok(isRelevant("FANstore klant"));
  assert.ok(isRelevant("PSV Play kijker"));
  assert.ok(isRelevant("Playable deelnemer"));
  assert.ok(!isRelevant("Seizoenkaarthouder 26/27"));
  assert.ok(!isRelevant("Assortiment interesse"), "sso midden in een woord telt niet");
  assert.ok(!isRelevant(null, undefined, ""));
});

test("persoonlijk: naam, e-mail en adres worden niet opgevraagd", () => {
  assert.ok(isPersoonlijk("E-mailadres"));
  assert.ok(isPersoonlijk("first_name"));
  assert.ok(isPersoonlijk("[Persoon] Achternaam"));
  assert.ok(!isPersoonlijk("SSO Ingelogd Platform"));
});

test("segmenten en eigenschappen: alleen id, naam, aantal en de meta die BlueConic geeft", () => {
  assert.deepEqual(leesSegment({ id: "s1", name: "Ingelogd PSV App", profileCount: 1200, description: "x", rules: [] }), {
    id: "s1",
    naam: "Ingelogd PSV App",
    profielen: 1200,
    omschrijving: "x",
  });
  assert.equal(leesSegment({ name: "zonder id" }), null);

  const { eigenschappen, velden } = leesEigenschappen({
    profileProperties: [{ id: "login_app", name: "SSO Ingelogd App", type: "DATETIME", pii: false, values: ["mag niet mee"] }],
  });
  assert.deepEqual(eigenschappen, [{ id: "login_app", naam: "SSO Ingelogd App", meer: { type: "DATETIME", pii: false } }]);
  assert.deepEqual(velden, ["id", "name", "pii", "type", "values"]);
});

test("timeline-events: soorten met hun eigenschappen, relevant op naam", () => {
  const { soorten } = leesEventSoorten({
    timelineEventTypes: [
      { id: "sso_login", name: "SSO Login", properties: [{ id: "client", name: "Client" }] },
      { id: "order", name: "Order", properties: [{ id: "bedrag", name: "Bedrag" }] },
    ],
  });
  assert.deepEqual(
    soorten.map((s) => [s.id, s.relevant, s.eigenschappen.map((p) => p.id)]),
    [
      ["sso_login", true, ["client"]],
      ["order", false, ["bedrag"]],
    ]
  );
});

test("steekproef: waarden alleen als ze vaak genoeg voorkomen, de rest als overig", () => {
  const profielen = [
    ...Array.from({ length: 8 }, () => profiel({ p: ["psv-app"] })),
    ...Array.from({ length: MIN_PROFIELEN }, () => profiel({ p: ["fanstore", "psv-app"] })),
    profiel({ p: ["zeldzaam"] }),
    profiel({}),
  ];
  const v = vatSamen("p", "SSO Platform", profielen, "2026-07-01");
  assert.equal(v.soort, "tekst");
  assert.equal(v.van, 15);
  assert.equal(v.gevuld, 14);
  assert.equal(v.meerdere, MIN_PROFIELEN);
  assert.deepEqual(v.waarden, [
    { waarde: "psv-app", profielen: 8 + MIN_PROFIELEN },
    { waarde: "fanstore", profielen: MIN_PROFIELEN },
  ]);
  assert.equal(v.overig, 1);
});

test("steekproef: geen waarden bij veel verschillende, bij e-mailadressen of bij ID's", () => {
  const veel = Array.from({ length: 40 }, (_, i) => profiel({ p: [`waarde-${i}`] }));
  assert.match(vatSamen("p", "x", veel, "2026-07-01").verborgen ?? "", /verschillende/);
  assert.equal(vatSamen("p", "x", veel, "2026-07-01").waarden, undefined);

  const mail = Array.from({ length: 6 }, () => profiel({ p: ["iemand@psv.nl"] }));
  assert.equal(vatSamen("p", "x", mail, "2026-07-01").verborgen, "lijkt op e-mailadressen");

  const id = Array.from({ length: 6 }, () => profiel({ p: ["3f2a9c1e-77aa-4b1c-9d0e-123456789abc"] }));
  assert.deepEqual(vatSamen("p", "x", id, "2026-07-01").waarden, []);
  assert.equal(vatSamen("p", "x", id, "2026-07-01").overig, 6);
});

test("steekproef: datums per maand, met de laatste datum per profiel en hoeveel sinds het seizoen", () => {
  const ms = (iso: string) => String(Date.parse(iso));
  const v = vatSamen(
    "login_app",
    "SSO Ingelogd App",
    [
      profiel({ login_app: [ms("2026-06-20T10:00:00Z")] }),
      profiel({ login_app: [ms("2026-06-20T10:00:00Z"), ms("2026-11-02T10:00:00Z")] }),
      profiel({ login_app: ["2026-12-01T09:00:00.000Z"] }),
      profiel({}),
    ],
    "2026-07-01"
  );
  assert.equal(v.soort, "datum");
  assert.deepEqual(v.perMaand, { "2026-06": 1, "2026-11": 1, "2026-12": 1 });
  assert.equal(v.sindsSeizoen, 2);
  assert.equal(v.waarden, undefined, "van datums nooit de waarden zelf");
});

const CONFIG: BlueconicConfig = {
  host: "psv.blueconic.com",
  clientId: "id",
  clientSecret: "geheim",
  segmentId: "seg",
  eigenschapSso: "sso_id",
  eigenschapLogin: "login",
  scopes: "",
};

test("verkenning: zoekt segmenten, eigenschappen en events, en vraagt het SSO-id en persoonsgegevens niet op", async () => {
  const gevraagd: [string, [string, string][]][] = [];
  const api: BlueconicApi = {
    tokenInfo: async () => ({ metScopes: false, scope: null, geldigSeconden: 600 }),
    async get(pad, params = []) {
      gevraagd.push([pad, params]);
      if (pad === "/segments") {
        return { segments: [{ id: "a", name: "Ingelogd PSV App", profileCount: 10 }, { id: "b", name: "Seizoenkaart", profileCount: 99 }] };
      }
      if (pad === "/profileProperties") {
        return {
          profileProperties: [
            { id: "sso_id", name: "SSO ID" },
            { id: "login", name: "[Persoon] SSO Ingelogd Datum (meest recent)" },
            { id: "login_play", name: "SSO Ingelogd PSV Play" },
            { id: "email_login", name: "E-mail login" },
            { id: "kleur", name: "Favoriete kleur" },
          ],
        };
      }
      if (pad === "/timelineEventTypes") throw new Error("BlueConic gaf 403 op /timelineEventTypes.");
      if (pad === "/segments/seg/profiles") {
        const props = params.filter(([k]) => k === "profileProperty").map(([, v]) => v);
        return { profiles: Array.from({ length: 6 }, () => ({ properties: props.map((id) => ({ id, values: ["2026-11-02T10:00:00Z"] })) })) };
      }
      throw new Error(`onverwacht: ${pad}`);
    },
  };

  const v = await verkenBlueconic(api, CONFIG, { seizoenStart: "2026-07-01", aantal: 6 });
  assert.ok(!("fout" in v.segmenten));
  if (!("fout" in v.segmenten)) {
    assert.deepEqual(v.segmenten.relevant.map((s) => s.id), ["a"]);
    assert.deepEqual(v.segmenten.alleNamen, ["Ingelogd PSV App", "Seizoenkaart"]);
  }
  assert.deepEqual(v.timeline, { fout: "BlueConic gaf 403 op /timelineEventTypes." });
  assert.ok(!("fout" in v.steekproef));
  if (!("fout" in v.steekproef)) {
    assert.deepEqual(
      v.steekproef.overgeslagen.map((o) => [o.id, o.reden]),
      [
        ["sso_id", "SSO-id"],
        ["email_login", "persoonsgegeven"],
      ]
    );
    assert.deepEqual(v.steekproef.eigenschappen.map((e) => e.id), ["login", "login_play"]);
  }
  const opgevraagd = gevraagd.filter(([p]) => p === "/segments/seg/profiles").flatMap(([, params]) => params.filter(([k]) => k === "profileProperty").map(([, w]) => w));
  assert.deepEqual(opgevraagd, ["login", "login_play"]);
});
