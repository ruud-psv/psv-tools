import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchMetaAangepasteConversies,
  fetchMetaAdSetInstellingen,
  fetchMetaAdSetTotaal,
  fetchMetaCreativeImageUrls,
  fetchMetaKern,
  isMetaId,
  metaAccountPath,
  metaConnector,
} from "./meta";

/** 60 advertentiesets: twee blokken voor de targeting, van 50 en van 10. */
const ADSET_IDS = Array.from({ length: 60 }, (_, i) => String(2001 + i));
/** Vier advertenties, voor de aan/uit-status. */
const AD_IDS = ["1001", "1002", "1003", "1004"];
const WINDOW = { from: "2026-09-14", to: "2026-10-13" };

const realFetch = globalThis.fetch;

beforeEach(() => {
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

test("analyse: een eigen resultaat per campagne telt in plaats van de standaard", async () => {
  const acties = [
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "3" },
    { action_type: "offsite_conversion.custom.555", value: "7" },
  ];
  const tours = { campaign_id: "c1", objective: "OUTCOME_SALES", spend: "70", impressions: "1000", actions: acties };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const level = url.searchParams.get("level");
    if (level === "campaign") return json({ data: [{ ...tours, campaign_name: "PSV | Museum | Conversie | Tours" }] });
    if (level === "adset") return json({ data: [{ ...tours, adset_id: "2001", adset_name: "Tours | Nostalgie" }] });
    return json({ data: [] });
  }) as typeof fetch;

  const standaard = await fetchMetaKern(WINDOW);
  assert.equal(standaard.adSets[0].metrics.results, 3);

  const eigen = await fetchMetaKern(WINDOW, {
    resultaatVoor: (ctx) => (ctx.businessUnit === "Museum & Tours" && ctx.phase === "conversie" ? ["offsite_conversion.custom.555"] : null),
  });
  assert.equal(eigen.context.get("c1")?.businessUnit, "Museum & Tours");
  assert.equal(eigen.adSets[0].metrics.results, 7);

  // Geen eigen resultaat voor deze campagne: de standaard.
  const anders = await fetchMetaKern(WINDOW, { resultaatVoor: () => null });
  assert.equal(anders.adSets[0].metrics.results, 3);

  // Komt het eigen resultaat niet voor, dan is het nul; geen terugval op aankopen.
  const leeg = await fetchMetaKern(WINDOW, { resultaatVoor: () => ["offsite_conversion.custom.999"] });
  assert.equal(leeg.adSets[0].metrics.results, 0);
});

test("analyse: de aangepaste conversies van het account", async () => {
  const calls: URL[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    return json({ data: [{ id: "555", name: "Tours | bestel nu", custom_event_type: "INITIATED_CHECKOUT", is_archived: false }] });
  }) as typeof fetch;

  const lijst = await fetchMetaAangepasteConversies();
  assert.deepEqual(lijst.map((c) => c.name), ["Tours | bestel nu"]);
  assert.match(calls[0].pathname, /\/act_123\/customconversions$/);
  assert.match(calls[0].searchParams.get("fields") ?? "", /name.*is_archived/);
});
