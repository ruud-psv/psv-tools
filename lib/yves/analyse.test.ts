import { test } from "node:test";
import assert from "node:assert/strict";

import {
  adviesTekst,
  adviezenPerCampagne,
  controleerToolArgumenten,
  leesAnalyse,
  leesToolArgumenten,
  maakVoorstel,
  nieuweStatus,
  type Aanbeveling,
} from "./analyse";
import { invoerTekst, isWijziging, omschrijving, tijdSleutel } from "./logboek";

const META = { id: "a1", gemaakt: "2026-12-09T10:00:00.000Z", door: "yves@psv.nl", focus: "" };
let teller = 0;
const id = () => `id${++teller}`;

test("leesToolArgumenten: een object met een numeriek entity_id, binnen de grenzen van Doorvoeren", () => {
  assert.deepEqual(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"name":"Museum | test"}}'), {
    entity_id: "120200000000001",
    fields: { name: "Museum | test" },
  });
  assert.ok(leesToolArgumenten('{"entity_id":120200000000001,"fields":{"end_time":"2026-12-31"}}'));
  // Geen JSON, geen object, geen of een ongeldig ID.
  assert.equal(leesToolArgumenten(""), null);
  assert.equal(leesToolArgumenten("[1,2]"), null);
  assert.equal(leesToolArgumenten('{"fields":{"name":"x"}}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"Museum adset","fields":{"name":"x"}}'), null);
  // Pauzeren en budget mogen.
  assert.ok(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"status":"PAUSED"}}'));
  assert.ok(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"daily_budget":5000}}'));
  assert.ok(leesToolArgumenten('{"entity_id":"120200000000001","fields":"{\\"lifetime_budget\\":150000}"}'));
  // Nooit aanzetten, archiveren of verwijderen, ook niet genest, als JSON-tekst of onder een andere sleutel.
  for (const status of ["ACTIVE", "active", "ARCHIVED", "DELETED"]) {
    assert.equal(leesToolArgumenten(`{"entity_id":"120200000000001","fields":{"status":"${status}"}}`), null, status);
  }
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":"{\\"configured_status\\":\\"ACTIVE\\"}"}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"state":"ACTIVE"}}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"status":{"value":"PAUSED"}}}'), null);
  // Doelgroep, creative, publiceren en activeren niet.
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":"{\\"targeting\\":{}}"}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"creative":{"creative_id":"1"}}}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"name":"x"},"publish_as_active":true}'), null);
  assert.equal(leesToolArgumenten('{"entity_id":"120200000000001","fields":{"promoted_object":{"custom_audience_id":"1"}}}'), null);
});

test("leesAnalyse: doorvoeren alleen met bruikbare argumenten, anders zelf; lege items vallen weg", () => {
  const analyse = leesAnalyse(
    {
      samenvatting: " Het gaat goed. ",
      aanbevelingen: [
        {
          campagne: "Museum",
          advertentieset: "Museum | Nostalgie",
          advertentieset_id: "120200000000001",
          dagen_online: 14.4,
          titel: "Verleng de einddatum",
          onderbouwing: "CPA € 4,10 over 14 dagen.",
          wijziging: "Einddatum van 15 naar 31 december",
          uitvoering: "doorvoeren",
          tool_argumenten: '{"entity_id":"120200000000001","fields":{"end_time":"2026-12-31T23:59:00+0100"}}',
          item_id: "120200000000001",
        },
        {
          campagne: "Museum",
          advertentieset: "Museum | Trots",
          advertentieset_id: "geen-id",
          dagen_online: 20,
          titel: "Smal de doelgroep in",
          onderbouwing: "",
          wijziging: "Leeftijd naar 25-45",
          uitvoering: "doorvoeren",
          tool_argumenten: '{"entity_id":"120200000000002","fields":{"targeting":{"age_min":25}}}',
        },
        {
          campagne: "FANclub",
          advertentieset: "FANclub | Moe",
          advertentieset_id: "120200000000004",
          dagen_online: 30,
          titel: "Pauzeer deze advertentieset",
          onderbouwing: "",
          wijziging: "Status naar gepauzeerd",
          uitvoering: "doorvoeren",
          tool_argumenten: '{"entity_id":"120200000000004","fields":{"status":"PAUSED"}}',
        },
        { titel: "" },
      ],
      adviezen: [
        { campagne: "Museum", onderwerp: "copy", advies: "Test een kortere kop.", onderbouwing: "CTR daalt.", voorstellen: ["Beleef 113 jaar PSV", ""] },
        { campagne: "", onderwerp: "onzin", advies: "Meer budget.", onderbouwing: "", voorstellen: "geen lijst" },
        { advies: "" },
      ],
    },
    META,
    id
  );
  assert.equal(analyse.samenvatting, "Het gaat goed.");
  assert.equal(analyse.aanbevelingen.length, 3);
  const [verleng, doelgroep, pauzeer] = analyse.aanbevelingen;
  assert.equal(verleng.uitvoering, "doorvoeren");
  assert.equal(verleng.dagenOnline, 14);
  assert.equal(verleng.status, "open");
  assert.equal(verleng.itemId, "120200000000001");
  assert.equal(doelgroep.itemId, undefined);
  assert.deepEqual(verleng.argumenten, { entity_id: "120200000000001", fields: { end_time: "2026-12-31T23:59:00+0100" } });
  // Doelgroep mag niet via Doorvoeren: zelf doen, zonder argumenten. Een ongeldig ID wordt leeg.
  assert.equal(doelgroep.uitvoering, "zelf");
  assert.equal(doelgroep.argumenten, undefined);
  assert.equal(doelgroep.advertentiesetId, "");
  // Pauzeren mag wel.
  assert.equal(pauzeer.uitvoering, "doorvoeren");
  assert.deepEqual(pauzeer.argumenten, { entity_id: "120200000000004", fields: { status: "PAUSED" } });

  assert.equal(analyse.adviezen.length, 2);
  assert.deepEqual(analyse.adviezen[0].voorstellen, ["Beleef 113 jaar PSV"]);
  assert.equal(analyse.adviezen[1].onderwerp, "overig");
  assert.equal(analyse.adviezen[1].campagne, "Algemeen");
  assert.deepEqual(analyse.adviezen[1].voorstellen, []);
});

test("leesAnalyse: onbruikbare invoer geeft een lege analyse", () => {
  const analyse = leesAnalyse(null, META, id);
  assert.deepEqual([analyse.samenvatting, analyse.aanbevelingen, analyse.adviezen], ["", [], []]);
});

test("nieuweStatus: doorvoeren alleen bij doorvoerbaar; een besluit maar één keer, behalve na mislukt", () => {
  const basis: Aanbeveling = {
    id: "x",
    campagne: "",
    advertentieset: "",
    advertentiesetId: "",
    dagenOnline: 12,
    titel: "t",
    onderbouwing: "",
    wijziging: "",
    uitvoering: "doorvoeren",
    argumenten: { entity_id: "120200000000001" },
    status: "open",
  };
  assert.equal(nieuweStatus(basis, "doorvoeren"), "doorgevoerd");
  assert.equal(nieuweStatus(basis, "afwijzen"), "afgewezen");
  assert.equal(nieuweStatus(basis, "gedaan"), "zelf_gedaan");
  assert.equal(nieuweStatus({ ...basis, uitvoering: "zelf", argumenten: undefined }, "doorvoeren"), null);
  assert.equal(nieuweStatus({ ...basis, status: "mislukt" }, "doorvoeren"), "doorgevoerd");
  for (const status of ["doorgevoerd", "zelf_gedaan", "afgewezen"] as const) {
    assert.equal(nieuweStatus({ ...basis, status }, "doorvoeren"), null, status);
    assert.equal(nieuweStatus({ ...basis, status }, "afwijzen"), null, status);
  }
});

test("adviesTekst: per campagne, klaar om door te sturen", () => {
  const adviezen = [
    { campagne: "Museum", onderwerp: "creatives" as const, advies: "Lever twee nieuwe video's aan.", onderbouwing: "De frequentie is 4,2.", voorstellen: ["Rondleiding in 15 seconden"] },
    { campagne: "FANclub", onderwerp: "budget" as const, advies: "Verhoog het budget.", onderbouwing: "", voorstellen: [] },
    { campagne: "Museum", onderwerp: "copy" as const, advies: "Probeer een kortere kop.", onderbouwing: "", voorstellen: [] },
  ];
  const per = adviezenPerCampagne(adviezen);
  assert.deepEqual(per.map(([c, a]) => [c, a.length]), [["Museum", 2], ["FANclub", 1]]);
  assert.equal(
    adviesTekst("Museum", per[0][1], "9 december 2026"),
    [
      "Advies voor Museum (9 december 2026)",
      "",
      "Creatives: Lever twee nieuwe video's aan.",
      "Waarom: De frequentie is 4,2.",
      "- Rondleiding in 15 seconden",
      "",
      "Copy: Probeer een kortere kop.",
    ].join("\n")
  );
});

test("logboek: alleen aanmaken en aanpassen, met een leesbare omschrijving", () => {
  assert.ok(isWijziging("ads_create_campaign"));
  assert.ok(isWijziging("ads_update_entity"));
  assert.ok(!isWijziging("ads_get_ad_entities"));
  assert.equal(omschrijving("ads_create_campaign", { name: "Museum december" }), "Conceptcampagne aanmaken: Museum december");
  assert.equal(omschrijving("ads_update_entity", { entity_id: "120200000000001" }), "Aanpassen: item 120200000000001");
  assert.equal(omschrijving("ads_create_ad", null), "Conceptadvertentie aanmaken");
  assert.ok(invoerTekst({ x: "a".repeat(5000) }).endsWith("…"));
  assert.equal(tijdSleutel("2026-12-09T10:15:30.123Z"), "2026-12-09T10-15-30-123Z");
});

test("controleerToolArgumenten: de reden gaat terug naar het model", () => {
  const reden = (raw: string) => {
    const uit = controleerToolArgumenten(raw);
    return uit.ok ? "" : uit.reden;
  };
  assert.match(reden("geen json"), /geen JSON-object/);
  assert.match(reden('{"entity_id":"Museum"}'), /numerieke ID/);
  assert.match(reden('{"entity_id":"120200000000001","fields":{"status":"ACTIVE"}}'), /alleen naar PAUSED/);
  assert.match(reden('{"entity_id":"120200000000001","fields":{"state":"active"}}'), /ACTIVE/);
  assert.match(reden('{"entity_id":"120200000000001","fields":{"targeting":{}}}'), /doelgroep, creative/);
  assert.equal(reden('{"entity_id":"120200000000001","fields":{"daily_budget":7500}}'), "");
});

test("maakVoorstel: een voorstel uit de chat, of de reden waarom niet", () => {
  const meta = { id: "abcdef0123456789", gemaakt: "2026-12-09T12:00:00.000Z", door: "yves@psv.nl" };
  const uit = maakVoorstel(
    {
      naam: "Museum | Nostalgie",
      titel: "Verhoog het dagbudget naar € 75",
      wijziging: "Dagbudget van € 50 naar € 75",
      reden: "Kosten per aankoop € 4,10, onder het doel.",
      argumenten: { entity_id: "120200000000001", fields: { daily_budget: 7500 } },
    },
    meta
  );
  assert.ok(uit.ok);
  if (uit.ok) {
    assert.equal(uit.voorstel.itemId, "120200000000001");
    assert.equal(uit.voorstel.id, meta.id);
    assert.equal(uit.voorstel.door, "yves@psv.nl");
    assert.equal(uit.voorstel.advertentieset, "Museum | Nostalgie");
    assert.equal(uit.voorstel.advertentiesetId, "120200000000001");
    assert.equal(uit.voorstel.uitvoering, "doorvoeren");
    assert.equal(uit.voorstel.status, "open");
    assert.deepEqual(uit.voorstel.argumenten, { entity_id: "120200000000001", fields: { daily_budget: 7500 } });
  }
  // Een advertentie, met de campagne en advertentieset erboven, voor de link naar Ads Manager.
  const advertentie = maakVoorstel(
    {
      titel: "Pauzeer de advertentie",
      wijziging: "Status naar gepauzeerd",
      niveau: "advertentie",
      campagne_id: "120200000000009",
      advertentieset_id: "120200000000001",
      argumenten: { entity_id: "120200000000777", fields: { status: "PAUSED" } },
    },
    meta
  );
  assert.ok(advertentie.ok);
  if (advertentie.ok) {
    assert.equal(advertentie.voorstel.niveau, "advertentie");
    assert.equal(advertentie.voorstel.itemId, "120200000000777");
    assert.equal(advertentie.voorstel.campagneId, "120200000000009");
    assert.equal(advertentie.voorstel.advertentiesetId, "120200000000001");
  }
  // Een campagne zonder advertentieset: geen ID van een advertentieset.
  const campagne = maakVoorstel({ titel: "t", wijziging: "w", niveau: "campagne", argumenten: { entity_id: "120200000000009", fields: { name: "x" } } }, meta);
  assert.ok(campagne.ok && campagne.voorstel.advertentiesetId === "");
  // Argumenten als JSON-tekst mogen ook.
  assert.ok(maakVoorstel({ titel: "t", wijziging: "w", argumenten: '{"entity_id":"120200000000001","fields":{"name":"x"}}' }, meta).ok);
  // Zonder titel of wijziging, of buiten de grenzen: niet.
  const zonder = maakVoorstel({ argumenten: { entity_id: "120200000000001" } }, meta);
  assert.ok(!zonder.ok && /verplicht/.test(zonder.reden));
  const aanzetten = maakVoorstel({ titel: "Zet aan", wijziging: "Status naar actief", argumenten: { entity_id: "120200000000001", fields: { status: "ACTIVE" } } }, meta);
  assert.ok(!aanzetten.ok && /PAUSED/.test(aanzetten.reden));
});
