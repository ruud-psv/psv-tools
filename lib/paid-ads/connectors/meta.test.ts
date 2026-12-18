import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchMetaAdPlanning,
  fetchMetaAdSetInstellingen,
  fetchMetaAdSetPlanning,
  fetchMetaAdsOpId,
  fetchMetaAdSetTotaal,
  fetchMetaCreativeImageUrls,
  fetchMetaKern,
  isMetaId,
  metaAccountPath,
  metaConnector,
  vergeetAangepasteConversies,
} from "./meta";

/** 60 advertentiesets: twee blokken voor de targeting, van 50 en van 10. */
const ADSET_IDS = Array.from({ length: 60 }, (_, i) => String(2001 + i));
/** Vier advertenties, voor de aan/uit-status. */
const AD_IDS = ["1001", "1002", "1003", "1004"];
const WINDOW = { from: "2026-09-14", to: "2026-10-13" };

const realFetch = globalThis.fetch;

beforeEach(() => {
  vergeetAangepasteConversies();
  process.env.META_ADS_ACCESS_TOKEN = "test-token";
  process.env.META_ADS_ACCOUNT_ID = "123";
  // De koppeling logt elke mislukte laag; in de testuitvoer is dat ruis.
  mock.method(console, "error", () => {});
  mock.method(console, "warn", () => {});
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function graphError(message: string, status = 400): Response {
  return json({ error: { message, type: "OAuthException", code: 100 } }, status);
}

const row = { campaign_id: "c1", objective: "OUTCOME_TRAFFIC", spend: "10", impressions: "100" };

/**
 * Een nagebootste Graph API: vaste Insights-rijen, en voor de lijst
 * advertentiesets van het account wat `adsets` ervan maakt. Houdt elke
 * aanvraag buiten Insights bij.
 */
function mockGraph(
  adsets: (ids: string[], url: URL) => Response,
  ads: (ids: string[]) => Response = (ids) =>
    json({ data: ids.map((id) => ({ id, status: "ACTIVE", effective_status: "ACTIVE" })) })
) {
  const calls: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/insights")) {
      const level = url.searchParams.get("level");
      if (url.searchParams.has("breakdowns") || url.searchParams.has("time_increment")) {
        return json({ data: [] });
      }
      if (level === "campaign") return json({ data: [{ ...row, campaign_name: "Campagne" }] });
      if (level === "adset") {
        return json({ data: ADSET_IDS.map((id) => ({ ...row, adset_id: id, adset_name: `Set ${id}` })) });
      }
      return json({
        data: AD_IDS.map((id) => ({ ...row, adset_id: ADSET_IDS[0], ad_id: id, ad_name: `Ad ${id}` })),
      });
    }
    // De aan/uit-status van advertenties telt hier niet mee als aanvraag.
    if (url.pathname.endsWith("/act_123/ads")) {
      const filtering = JSON.parse(url.searchParams.get("filtering")!) as { value: string[] }[];
      return ads(filtering[0].value);
    }
    calls.push(url);
    if (url.searchParams.has("ids")) return graphError("The ids query parameter is deprecated in v26.0+.", 500);
    if (url.pathname.endsWith("/act_123/adsets")) {
      const filtering = JSON.parse(url.searchParams.get("filtering")!) as { value: string[] }[];
      return adsets(filtering[0].value, url);
    }
    return graphError(`Onverwachte aanvraag: ${url.pathname}`, 404);
  }) as typeof fetch;
  return calls;
}

/** Een geslaagd antwoord: targeting voor elke gevraagde set. */
function found(ids: string[]): Response {
  return json({ data: ids.map((id) => ({ id, targeting: { age_min: 18, age_max: 65 } })) });
}

test("targeting komt uit de lijst van het account, niet via ?ids=", async () => {
  const calls = mockGraph(found);

  const result = await metaConnector.fetchAll(WINDOW);

  assert.equal(result.adSets.length, 60);
  assert.ok(result.adSets.every((s) => s.targeting !== null));
  assert.deepEqual(result.warnings, []);
  assert.ok(calls.every((c) => !c.searchParams.has("ids")));
  assert.deepEqual(
    calls.map((c) => JSON.parse(c.searchParams.get("filtering")!)[0].value.length),
    [50, 10]
  );
});

test("een verwijderde set ontbreekt zonder de rest mee te nemen", async () => {
  mockGraph((ids) => found(ids.filter((id) => id !== "2007")));

  const result = await metaConnector.fetchAll(WINDOW);

  const missing = result.adSets.filter((s) => s.targeting === null).map((s) => s.id);
  assert.deepEqual(missing, ["2007"]);
  assert.deepEqual(result.warnings, []);
});

test("een mislukt blok laat de andere targeting staan en meldt wat ontbreekt", async () => {
  mockGraph((ids) =>
    ids.includes("2060") ? graphError("(#2) Service temporarily unavailable", 503) : found(ids)
  );

  const result = await metaConnector.fetchAll(WINDOW);

  assert.equal(result.adSets.filter((s) => s.targeting).length, 50);
  assert.equal(result.warnings?.length, 1);
  assert.equal(result.warnings?.[0].part, "targeting");
  assert.match(result.warnings![0].message, /^10 van 60 niet opgehaald — .*Service temporarily unavailable/);
});

test("volgt de pagina's van de lijst", async () => {
  mockGraph((ids, url) =>
    url.searchParams.has("after")
      ? found(ids.slice(25))
      : json({
          data: ids.slice(0, 25).map((id) => ({ id, targeting: { age_min: 18 } })),
          paging: { next: `${url.toString()}&after=x` },
        })
  );

  const result = await metaConnector.fetchAll(WINDOW);

  assert.ok(result.adSets.every((s) => s.targeting !== null));
});

test("het token komt niet in de waarschuwing terecht", async () => {
  mockGraph(() => graphError("Invalid OAuth access token test-token", 401));

  const result = await metaConnector.fetchAll(WINDOW);

  assert.equal(result.warnings?.length, 1);
  assert.ok(!result.warnings![0].message.includes("test-token"));
});

test("afbeeldingen lopen via de eigen route, zonder bulkaanvraag", async () => {
  const calls = mockGraph(found);

  const result = await metaConnector.fetchAll(WINDOW);

  assert.equal(result.ads[0].thumbnailUrl, "/api/paid-ads/meta/1001/image");
  assert.ok(calls.every((c) => !c.searchParams.get("fields")?.includes("creative")));
});

test("de afbeelding van één advertentie, met terugval op de standaardthumbnail", async () => {
  const fields: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    assert.ok(url.pathname.endsWith("/1001"));
    const f = url.searchParams.get("fields")!;
    fields.push(f);
    if (f.includes("thumbnail_width")) return graphError("(#100) Unknown modifier");
    return json({ creative: { thumbnail_url: "https://scontent.xx.fbcdn.net/t.jpg", image_url: "http://insecure" } });
  }) as typeof fetch;

  const urls = await fetchMetaCreativeImageUrls("1001");

  assert.deepEqual(urls, ["https://scontent.xx.fbcdn.net/t.jpg"]);
  assert.equal(fields.length, 2);
});

test("alleen numerieke advertentie-ID's", () => {
  assert.ok(isMetaId("120210000000000001"));
  assert.ok(!isMetaId("../me"));
  assert.ok(!isMetaId("1001?fields=x"));
});

test("een 500 op Insights halveert de periode en probeert het opnieuw", async () => {
  const ranges: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (!url.pathname.endsWith("/insights")) return json({ data: [] });
    if (url.searchParams.get("level") !== "campaign" || url.searchParams.has("time_increment")) {
      return json({ data: [] });
    }
    const { since, until } = JSON.parse(url.searchParams.get("time_range")!);
    ranges.push(`${since}/${until}`);
    // Het volle blok van dertig dagen is Meta te zwaar; de helften gaan goed.
    if (since === WINDOW.from && until === WINDOW.to) {
      return graphError("An unknown error occurred", 500);
    }
    return json({ data: [{ ...row, campaign_name: "Campagne", spend: "5" }] });
  }) as typeof fetch;

  const campaigns = await metaConnector.fetchCampaigns(WINDOW);

  assert.deepEqual(ranges.slice(0, 3), [
    "2026-09-14/2026-10-13",
    "2026-09-14/2026-09-28",
    "2026-09-29/2026-10-13",
  ]);
  assert.equal(campaigns.length, 1);
  assert.equal(campaigns[0].metrics.spend, 10);
});

test("een 400 op Insights wordt niet opnieuw geprobeerd", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return graphError("(#100) Invalid parameter", 400);
  }) as typeof fetch;

  await assert.rejects(metaConnector.fetchCampaigns(WINDOW), /Invalid parameter/);
  assert.equal(calls, 1);
});

test("aan/uit-status per advertentie: zelf uit, via set uit, gearchiveerd", async () => {
  mockGraph(found, () =>
    json({
      data: [
        { id: "1001", status: "ACTIVE", effective_status: "ACTIVE" },
        { id: "1002", status: "PAUSED", effective_status: "PAUSED" },
        { id: "1003", status: "ACTIVE", effective_status: "ADSET_PAUSED" },
        // 1004 ontbreekt: gearchiveerd of verwijderd.
      ],
    })
  );

  const result = await metaConnector.fetchAll(WINDOW);

  const active = Object.fromEntries(result.ads.map((a) => [a.id, a.active]));
  assert.deepEqual(active, { "1001": true, "1002": false, "1003": false, "1004": false });
  assert.deepEqual(result.warnings, []);
});

test("lukt de status niet, dan is hij onbekend en komt de reden mee", async () => {
  mockGraph(found, () => graphError("(#2) Service temporarily unavailable", 503));

  const result = await metaConnector.fetchAll(WINDOW);

  assert.ok(result.ads.every((a) => a.active === null));
  assert.equal(result.warnings?.length, 1);
  assert.equal(result.warnings?.[0].part, "status");
});

test("analyse: kerncijfers zonder de extra's van het dashboard, met de aan/uit-status", async () => {
  const calls = mockGraph(found);
  const result = await fetchMetaKern(WINDOW, { ads: true });
  assert.equal(result.context.get("c1")?.name, "Campagne");
  assert.equal(result.adSets.length, ADSET_IDS.length);
  assert.equal(result.ads.length, AD_IDS.length);
  assert.ok(result.ads.every((a) => a.active === true));
  // Geen targeting, demografie of dagreeks.
  assert.equal(calls.length, 0);
  assert.equal(metaAccountPath(), "act_123");

  const zonderAds = await fetchMetaKern(WINDOW);
  assert.equal(zonderAds.ads.length, 0);
});

test("analyse: instellingen en totale besteding per advertentieset uit de lijst van het account", async () => {
  const calls = mockGraph((ids, url) => {
    const fields = url.searchParams.get("fields") ?? "";
    if (fields.includes("insights.date_preset(maximum)")) {
      return json({ data: ids.map((id) => ({ id, insights: { data: [{ spend: "1234.56" }] } })) });
    }
    return json({ data: ids.map((id) => ({ id, effective_status: "ACTIVE", daily_budget: "5000", campaign: { id: "c1" } })) });
  });
  const instellingen = await fetchMetaAdSetInstellingen(["2001", "2002"]);
  assert.deepEqual(instellingen.get("2001"), { id: "2001", effective_status: "ACTIVE", daily_budget: "5000", campaign: { id: "c1" } });
  assert.match(calls[0].searchParams.get("fields") ?? "", /start_time.*daily_budget.*bid_strategy.*campaign\{id,daily_budget/);

  const totaal = await fetchMetaAdSetTotaal(["2001"]);
  assert.equal(totaal.get("2001"), 1234.56);

  // Mislukt de totale besteding, dan ontbreekt alleen dat getal.
  mockGraph(() => graphError("kapot", 400));
  assert.equal((await fetchMetaAdSetTotaal(["2001"])).size, 0);
  assert.equal((await fetchMetaAdSetInstellingen([])).size, 0);
});

/* ---------------------------------------------------- eigen resultaten -- */

/** Een rij met een aankoop, een "Tours | bestel nu" (ID 555) en de InitiateCheckouts van de pixel. */
const ACTIES = [
  { action_type: "offsite_conversion.fb_pixel_purchase", value: "3" },
  { action_type: "offsite_conversion.custom.555", value: "7" },
  { action_type: "offsite_conversion.fb_pixel_initiate_checkout", value: "20" },
];

/**
 * Een account met een conversiecampagne van Museum & Tours (c1) en een van
 * FANclub (c2). `conversies` is het antwoord op de lijst aangepaste conversies.
 */
function mockTours(conversies: () => Response) {
  const aanvragen = { conversies: 0 };
  const basis = (campaignId: string) => ({ campaign_id: campaignId, objective: "OUTCOME_SALES", spend: "70", impressions: "1000", actions: ACTIES });
  const namen: Record<string, string> = { c1: "PSV | Museum | Conversie | Tours", c2: "PSV | FANclub | Conversie | Lid" };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/customconversions")) {
      aanvragen.conversies += 1;
      return conversies();
    }
    if (url.pathname.endsWith("/insights")) {
      const level = url.searchParams.get("level");
      const rijen = ["c1", "c2"].map((id) => ({ ...basis(id), campaign_name: namen[id] }));
      if (url.searchParams.has("breakdowns")) {
        return json({ data: rijen.map((r) => ({ ...r, adset_id: `s-${r.campaign_id}`, age: "25-34", gender: "female" })) });
      }
      if (url.searchParams.has("time_increment")) return json({ data: rijen.map((r) => ({ ...r, date_start: "2026-10-01" })) });
      if (level === "campaign") return json({ data: rijen });
      if (level === "adset") return json({ data: rijen.map((r) => ({ ...r, adset_id: `s-${r.campaign_id}`, adset_name: `Set ${r.campaign_id}` })) });
      return json({ data: rijen.map((r) => ({ ...r, adset_id: `s-${r.campaign_id}`, ad_id: `a-${r.campaign_id}`, ad_name: `Ad ${r.campaign_id}` })) });
    }
    if (url.pathname.endsWith("/act_123/ads") || url.pathname.endsWith("/act_123/adsets")) {
      const filtering = JSON.parse(url.searchParams.get("filtering")!) as { value: string[] }[];
      return json({ data: filtering[0].value.map((id) => ({ id, status: "ACTIVE", effective_status: "ACTIVE" })) });
    }
    return graphError(`Onverwachte aanvraag: ${url.pathname}`, 404);
  }) as typeof fetch;
  return aanvragen;
}

/** Aangemaakt ruim vóór `WINDOW` (14 september t/m 13 oktober). */
const TOURS = {
  id: "555",
  name: "Tours | bestel nu",
  custom_event_type: "INITIATED_CHECKOUT",
  is_archived: false,
  creation_time: "2026-08-01T10:15:00+0200",
};

/** Resultaten per onderdeel van het dashboard, voor campagne c1 (Tours) en c2 (FANclub). */
async function resultatenPerOnderdeel() {
  const result = await metaConnector.fetchAll(WINDOW);
  const per = <T extends { metrics: { results: number } }>(lijst: T[], id: (x: T) => string) =>
    Object.fromEntries(lijst.map((x) => [id(x), x.metrics.results]));
  return {
    result,
    campagnes: per(result.campaigns, (c) => c.id),
    sets: per(result.adSets, (s) => s.campaignId),
    ads: per(result.ads, (a) => a.campaignId),
    dagen: per(result.daily, (d) => d.campaignId),
    demografie: per(result.demographics ?? [], (d) => d.campaignId),
  };
}

test("eigen resultaat: Museum & Tours telt Tours | bestel nu, overal in het dashboard", async () => {
  const aanvragen = mockTours(() => json({ data: [{ id: "1", name: "Iets anders" }, TOURS] }));

  const { result, campagnes, sets, ads, dagen, demografie } = await resultatenPerOnderdeel();
  const verwacht = { c1: 7, c2: 3 };
  assert.deepEqual(campagnes, verwacht);
  assert.deepEqual(sets, verwacht);
  assert.deepEqual(ads, verwacht);
  assert.deepEqual(dagen, verwacht);
  assert.deepEqual(demografie, verwacht);
  assert.deepEqual(result.warnings, []);
  // De doelstelling blijft die van Meta.
  assert.equal(result.campaigns.find((c) => c.id === "c1")?.objective, "Aankopen");
  assert.equal(result.campaigns.find((c) => c.id === "c1")?.businessUnit, "Museum & Tours");

  // De vergelijkingsperiode telt hetzelfde, en de analyse ook.
  const vorige = await metaConnector.fetchCampaigns(WINDOW);
  assert.deepEqual(Object.fromEntries(vorige.map((c) => [c.id, c.metrics.results])), verwacht);
  const kern = await fetchMetaKern(WINDOW, { ads: true });
  assert.deepEqual(Object.fromEntries(kern.adSets.map((s) => [s.campaignId, s.metrics.results])), verwacht);
  assert.deepEqual([...kern.status], [["Tours | bestel nu", { precies: true, sinds: "2026-08-01" }]]);

  // De lijst aangepaste conversies is één keer opgehaald.
  assert.equal(aanvragen.conversies, 1);
});

test("eigen resultaat: niet gevonden, dan elke InitiateCheckout, met een waarschuwing", async () => {
  mockTours(() => json({ data: [{ ...TOURS, is_archived: true }] }));

  const { result, campagnes, sets } = await resultatenPerOnderdeel();
  assert.deepEqual(campagnes, { c1: 20, c2: 3 });
  assert.deepEqual(sets, { c1: 20, c2: 3 });
  assert.equal(result.warnings?.length, 1);
  assert.equal(result.warnings?.[0].part, "resultaat");
  assert.match(result.warnings![0].message, /"Tours \| bestel nu" staat niet in het account\. Bij conversiecampagnes van Museum & Tours telt nu elke InitiateCheckout/);
  const kern = await fetchMetaKern(WINDOW);
  assert.deepEqual([...kern.status], [["Tours | bestel nu", { precies: false, sinds: null }]]);
});

test("eigen resultaat: een periode die begint op of vóór het aanmaken telt elke InitiateCheckout", async () => {
  // Aangemaakt binnen de periode: Meta telt hem pas vanaf dan.
  mockTours(() => json({ data: [{ ...TOURS, creation_time: "2026-10-01T09:00:00+0200" }] }));
  const { result, campagnes, sets } = await resultatenPerOnderdeel();
  assert.deepEqual(campagnes, { c1: 20, c2: 3 });
  assert.deepEqual(sets, { c1: 20, c2: 3 });
  assert.equal(result.warnings?.[0].part, "resultaat");
  assert.match(
    result.warnings![0].message,
    /^"Tours \| bestel nu" bestaat pas sinds 1 oktober 2026\. Voor een periode die dan of eerder begint, telt bij conversiecampagnes van Museum & Tours elke InitiateCheckout/
  );
  const kern = await fetchMetaKern(WINDOW);
  assert.deepEqual([...kern.status], [["Tours | bestel nu", { precies: false, sinds: "2026-10-01" }]]);

  // Aangemaakt op de eerste dag van de periode: die dag telt hij maar deels, dus ook breder.
  vergeetAangepasteConversies();
  mockTours(() => json({ data: [{ ...TOURS, creation_time: "2026-09-14T09:00:00+0200" }] }));
  assert.deepEqual((await resultatenPerOnderdeel()).campagnes, { c1: 20, c2: 3 });

  // Een dag eerder aangemaakt: de hele periode precies.
  vergeetAangepasteConversies();
  mockTours(() => json({ data: [{ ...TOURS, creation_time: "2026-09-13T09:00:00+0200" }] }));
  const precies = await resultatenPerOnderdeel();
  assert.deepEqual(precies.campagnes, { c1: 7, c2: 3 });
  assert.deepEqual(precies.result.warnings, []);

  // Zonder aanmaakdatum van Meta: precies.
  vergeetAangepasteConversies();
  mockTours(() => json({ data: [{ ...TOURS, creation_time: undefined }] }));
  assert.deepEqual((await resultatenPerOnderdeel()).campagnes, { c1: 7, c2: 3 });
});

test("eigen resultaat: lukt de lijst niet, dan elke InitiateCheckout, en later opnieuw proberen", async () => {
  let kapot = true;
  const aanvragen = mockTours(() => (kapot ? graphError("(#2) Service temporarily unavailable", 503) : json({ data: [TOURS] })));

  const { result, campagnes } = await resultatenPerOnderdeel();
  assert.deepEqual(campagnes, { c1: 20, c2: 3 });
  assert.match(result.warnings?.[0].message ?? "", /^de lijst kwam niet binnen \(.*Service temporarily unavailable/);
  assert.equal(aanvragen.conversies, 1);

  // Een mislukte poging wordt maar kort onthouden.
  kapot = false;
  vergeetAangepasteConversies();
  assert.deepEqual((await resultatenPerOnderdeel()).campagnes, { c1: 7, c2: 3 });
});

test("eigen resultaat: zonder campagne van Museum & Tours geen extra aanvraag", async () => {
  const calls = mockGraph(found);
  await metaConnector.fetchAll(WINDOW);
  await fetchMetaKern(WINDOW);
  assert.ok(calls.every((c) => !c.pathname.endsWith("/customconversions")));
});

test("planning: de advertentiesets die aan staan, met einddatum en budget, alle pagina's", async () => {
  const urls: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    urls.push(url);
    if (url.searchParams.get("after") === "p2") {
      return json({ data: [{ id: "2002", name: "Kerst", end_time: "2026-12-26T23:59:00+0100", campaign: { id: "c1", name: "Campagne" } }] });
    }
    return json({
      data: [{ id: "2001", name: "Altijd", daily_budget: "5000", campaign: { id: "c1", name: "Campagne" } }],
      paging: { next: `https://graph.facebook.com/v21.0/act_123/adsets?after=p2` },
    });
  }) as typeof fetch;

  const lijst = await fetchMetaAdSetPlanning();
  assert.deepEqual(lijst.map((s) => s.id), ["2001", "2002"]);
  assert.equal(lijst[1].end_time, "2026-12-26T23:59:00+0100");
  assert.match(urls[0].pathname, /\/act_123\/adsets$/);
  assert.deepEqual(JSON.parse(urls[0].searchParams.get("filtering")!), [
    { field: "effective_status", operator: "IN", value: ["ACTIVE"] },
  ]);
  assert.match(urls[0].searchParams.get("fields") ?? "", /name.*start_time,end_time.*campaign\{id,name/);
});

test("planning: de advertenties die aan staan, en losse advertenties op id", async () => {
  const urls: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    urls.push(url);
    const filter = JSON.parse(url.searchParams.get("filtering")!) as { field: string; value: string[] }[];
    if (filter[0].field === "id") {
      return json({ data: filter[0].value.filter((id) => id !== "9").map((id) => ({ id, name: `Ad ${id}`, status: "PAUSED", adset_id: "s1" })) });
    }
    return json({ data: [{ id: "1", name: "Video", status: "ACTIVE", effective_status: "ACTIVE", adset_id: "s1", campaign_id: "c1" }] });
  }) as typeof fetch;

  const aan = await fetchMetaAdPlanning();
  assert.deepEqual(aan.map((a) => [a.id, a.adset_id]), [["1", "s1"]]);
  assert.match(urls[0].pathname, /\/act_123\/ads$/);
  assert.deepEqual(JSON.parse(urls[0].searchParams.get("filtering")!), [
    { field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED"] },
  ]);
  assert.match(urls[0].searchParams.get("fields") ?? "", /name,status,effective_status,adset_id,campaign_id/);

  const opId = await fetchMetaAdsOpId(["1", "9"]);
  assert.equal(opId.get("1")?.status, "PAUSED");
  assert.equal(opId.has("9"), false);
  assert.equal((await fetchMetaAdsOpId([])).size, 0);
});
