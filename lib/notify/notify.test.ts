import { test } from "node:test";
import assert from "node:assert/strict";

import { dispatch, routeVoorBron, runSources } from "./dispatch";
import { afbeeldingenBasis, renderCard } from "./render/adaptive-card";
import { destinationsFor, topicMatches } from "./router";
import { destinationSchema, parseInbound } from "./schema";
import { memoryNotifyStore } from "./store";
import { botTransport } from "./transports/bot";
import { webhookPayload, workflowWebhook } from "./transports/workflow-webhook";
import type { AdaptiveCard, Destination, Notification, NotificationSource, Route, SendResult, Transport } from "./types";

const DM: Destination = { id: "dm", naam: "Digital Marketing", type: "workflow_webhook", config: { urlEnv: "TEAMS_WEBHOOK_DM" } };
const ALLES: Destination = { id: "alles", naam: "Alles", type: "workflow_webhook", config: { urlEnv: "TEAMS_WEBHOOK_ALLES" } };

function melding(extra: Partial<Notification> = {}): Notification {
  return {
    topic: "maileon.mailing.scheduled",
    source: "maileon",
    severity: "info",
    dedupeKey: "maileon:psv:1",
    version: "2026-12-08T20:00:00.000Z",
    title: "Mailing ingepland: Kerst",
    summary: "Deze mailing gaat uit op dinsdag 8 december, 21.00 uur.",
    changed: { title: "Mailing verplaatst: Kerst" },
    facts: [{ label: "Account", value: "PSV" }],
    actions: [{ label: "Bekijk voorbeeld", url: "https://tools.psv.nl/share/mail/abc" }],
    ...extra,
  };
}

/** Een transport dat bijhoudt wat het kreeg, en faalt zolang `faal` waar is. */
function nepTransport(faal = () => false) {
  const verstuurd: { dest: string; card: AdaptiveCard }[] = [];
  const t: Transport = {
    async send(dest, card): Promise<SendResult> {
      if (faal()) return { ok: false, status: 500, tries: 2, error: "Teams gaf 500" };
      verstuurd.push({ dest: dest.id, card });
      return { ok: true, status: 202, tries: 1 };
    },
  };
  return { verstuurd, transportFor: () => t };
}

type Kop = { items: { columns: { items: { text?: string; url?: string }[] }[] }[]; backgroundImage: { url: string } };
const kopTeksten = (c: AdaptiveCard) => (c.body as Kop[])[0].items[0].columns[1].items.map((i) => i.text);
const titel = (c: AdaptiveCard) => kopTeksten(c)[1];

/* ---------- Router ---------- */

test("topicMatches: exact, * per deel, * aan het eind ook dieper", () => {
  assert.ok(topicMatches("maileon.mailing.scheduled", "maileon.mailing.scheduled"));
  assert.ok(topicMatches("maileon.*", "maileon.mailing.scheduled"));
  assert.ok(topicMatches("maileon.*", "maileon.mailing"));
  assert.ok(!topicMatches("maileon.*", "maileon"));
  assert.ok(topicMatches("*", "n8n.flow.failed"));
  assert.ok(topicMatches("*.mailing.scheduled", "maileon.mailing.scheduled"));
  assert.ok(!topicMatches("*.mailing.scheduled", "maileon.mailing.sent"));
  assert.ok(!topicMatches("playable.*", "maileon.mailing.scheduled"));
  assert.ok(!topicMatches("maileon.mailing", "maileon.mailing.scheduled"));
});

test("destinationsFor: elke bestemming één keer, onbekende overgeslagen", () => {
  const routes: Route[] = [
    { id: "a", topicPattern: "maileon.*", destinationId: "dm" },
    { id: "b", topicPattern: "*", destinationId: "dm" },
    { id: "c", topicPattern: "*", destinationId: "weg" },
  ];
  assert.deepEqual(destinationsFor("maileon.mailing.scheduled", routes, [DM]).map((d) => d.id), ["dm"]);
});

test("routeVoorBron: * of de bron als eerste deel", () => {
  assert.ok(routeVoorBron({ id: "r", topicPattern: "*", destinationId: "dm" }, "maileon"));
  assert.ok(routeVoorBron({ id: "r", topicPattern: "maileon.mailing.*", destinationId: "dm" }, "maileon"));
  assert.ok(!routeVoorBron({ id: "r", topicPattern: "n8n.*", destinationId: "dm" }, "maileon"));
});

/* ---------- Schema ---------- */

test("parseInbound: één, lijst of {notifications}; standaardwaarden; fouten met pad", () => {
  const kaal = { topic: "n8n.flow.failed", title: "Flow mislukt", dedupeKey: "n8n:1", source: "n8n" };
  const een = parseInbound(kaal);
  assert.ok(een.ok);
  assert.deepEqual(een.notifications[0].facts, []);
  assert.equal(een.notifications[0].severity, "info");
  assert.ok(parseInbound([kaal, kaal]).ok);
  assert.ok(parseInbound({ notifications: [kaal] }).ok);

  const fout = parseInbound({ ...kaal, actions: [{ label: "x", url: "javascript:alert(1)" }] });
  assert.ok(!fout.ok && fout.error.startsWith("actions.0.url"));
  assert.ok(!parseInbound({ ...kaal, topic: "Maileon Mailing" }).ok);
  assert.ok(!parseInbound([]).ok);
});

test("destinationSchema: alleen TEAMS_WEBHOOK_* als env var", () => {
  assert.ok(destinationSchema.safeParse(DM).success);
  assert.ok(!destinationSchema.safeParse({ ...DM, config: { urlEnv: "SESSION_SECRET" } }).success);
  assert.ok(!destinationSchema.safeParse({ ...DM, config: { urlEnv: "https://x.logic.azure.com" } }).success);
});

/* ---------- Renderer ---------- */

test("renderCard: Adaptive Card 1.5 met rode kop, embleem, bron, titel, feiten en knoppen", () => {
  const card = renderCard(melding(), { basisUrl: "https://tools.psv.nl" });
  assert.equal(card.type, "AdaptiveCard");
  assert.equal(card.version, "1.5");
  const body = card.body as Record<string, unknown>[];
  const kop = body[0] as unknown as Kop;
  assert.equal(kop.backgroundImage.url, "https://tools.psv.nl/images/teams/psv-rood.png");
  assert.equal(kop.items[0].columns[0].items[0].url, "https://tools.psv.nl/images/teams/psv-embleem-160.png");
  assert.deepEqual(kopTeksten(card), ["Maileon", "Mailing ingepland: Kerst"]);
  assert.equal(body[1].text, "Deze mailing gaat uit op dinsdag 8 december, 21.00 uur.");
  assert.equal(body[2].type, "FactSet");
  assert.deepEqual(card.actions, [{ type: "Action.OpenUrl", title: "Bekijk voorbeeld", url: "https://tools.psv.nl/share/mail/abc", style: "positive" }]);
  assert.ok(!("actions" in renderCard(melding({ actions: [] }))));
  assert.ok(!JSON.stringify(card).includes("—"));
});

test("renderCard: ernst als gekleurd woord boven de tekst; info zonder", () => {
  const fout = renderCard(melding({ severity: "error" })).body as Record<string, unknown>[];
  assert.deepEqual([fout[1].text, fout[1].color], ["Fout", "Attention"]);
  const info = renderCard(melding()).body as Record<string, unknown>[];
  assert.notEqual(info[1].color, "Attention");
});

test("afbeeldingenBasis: PSV_TOOLS_URL of het productiedomein", () => {
  assert.equal(afbeeldingenBasis({}), "https://tools.psv.nl");
  assert.equal(afbeeldingenBasis({ PSV_TOOLS_URL: "https://x.psv.nl/" }), "https://x.psv.nl");
});

/* ---------- Transports ---------- */

test("workflowWebhook: POST met de kaart als attachment, URL uit de env var", async () => {
  const verzoeken: { url: string; body: unknown }[] = [];
  const t = workflowWebhook({
    env: { TEAMS_WEBHOOK_DM: "https://flow.example/hook" },
    fetch: (async (url: string, init: RequestInit) => {
      verzoeken.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 202 });
    }) as typeof fetch,
  });
  const card = renderCard(melding());
  const res = await t.send(DM, card);
  assert.deepEqual(res, { ok: true, status: 202, tries: 1 });
  assert.equal(verzoeken[0].url, "https://flow.example/hook");
  assert.deepEqual(verzoeken[0].body, webhookPayload(card));
});

test("workflowWebhook: één directe retry bij 429/5xx, niet bij 4xx; zonder env var niets", async () => {
  let n = 0;
  const wachten: number[] = [];
  const met = (statussen: number[]) =>
    workflowWebhook({
      env: { TEAMS_WEBHOOK_DM: "https://flow.example/hook" },
      fetch: (async () => new Response("nee", { status: statussen[n++] ?? 200, headers: { "retry-after": "2" } })) as unknown as typeof fetch,
      wacht: async (ms) => void wachten.push(ms),
    });

  n = 0;
  assert.deepEqual(await met([429, 202]).send(DM, renderCard(melding())), { ok: true, status: 202, tries: 2 });
  assert.deepEqual(wachten, [2000]);

  n = 0;
  const tweeKeer = await met([503, 503, 202]).send(DM, renderCard(melding()));
  assert.equal(tweeKeer.ok, false);
  assert.equal(tweeKeer.tries, 2);

  n = 0;
  const vier = await met([400, 202]).send(DM, renderCard(melding()));
  assert.equal(vier.ok, false);
  assert.equal(vier.tries, 1);
  assert.match(vier.error!, /Teams gaf 400/);

  const zonder = await workflowWebhook({ env: {} }).send(DM, renderCard(melding()));
  assert.deepEqual(zonder, { ok: false, tries: 0, error: "TEAMS_WEBHOOK_DM is niet gezet." });
});

test("botTransport: nog niet gebouwd, faalt netjes", async () => {
  const res = await botTransport().send({ id: "bot", naam: "Bot", type: "bot_conversation", config: { conversationKey: "x" } }, renderCard(melding()));
  assert.equal(res.ok, false);
});

/* ---------- Dispatch ---------- */

const routes: Route[] = [{ id: "r1", topicPattern: "maileon.*", destinationId: "dm" }];

test("dispatch: één keer versturen; zelfde version niet opnieuw; andere version als 'verplaatst'", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes });
  const { verstuurd, transportFor } = nepTransport();
  const deps = { store, transportFor };

  assert.deepEqual((await dispatch(deps, [melding()])).map((r) => r.outcome), ["sent"]);
  assert.deepEqual((await dispatch(deps, [melding()])).map((r) => r.outcome), ["skipped"]);
  assert.equal(verstuurd.length, 1);

  const verzet = await dispatch(deps, [melding({ version: "2026-12-09T20:00:00.000Z" })]);
  assert.deepEqual(verzet.map((r) => r.outcome), ["sent"]);
  assert.equal(titel(verstuurd[1].card), "Mailing verplaatst: Kerst");
  assert.equal((await store.getLog("maileon:psv:1", "dm"))?.version, "2026-12-09T20:00:00.000Z");
});

test("dispatch: zonder route niets; dry-run geeft kaarten en bewaart niets", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes: [] });
  const { transportFor } = nepTransport();
  assert.deepEqual(await dispatch({ store, transportFor }, [melding()]), []);

  await store.saveConfig({ destinations: [DM, ALLES], routes: [...routes, { id: "r2", topicPattern: "*", destinationId: "alles" }] });
  const droog = await dispatch({ store, transportFor }, [melding()], { dryRun: true });
  assert.deepEqual(droog.map((r) => [r.destination, r.outcome]), [["dm", "dry-run"], ["alles", "dry-run"]]);
  assert.equal(droog[0].card?.type, "AdaptiveCard");
  assert.equal(store.log.size, 0);
});

test("dispatch: mislukt wordt de volgende keer opnieuw geprobeerd, tot drie pogingen", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes });
  let stuk = true;
  const { verstuurd, transportFor } = nepTransport(() => stuk);
  const deps = { store, transportFor };

  for (let i = 1; i <= 3; i++) {
    const [r] = await dispatch(deps, [melding()]);
    assert.equal(r.outcome, "failed");
    assert.equal(r.attempts, i);
  }
  stuk = false;
  assert.deepEqual((await dispatch(deps, [melding()])).map((r) => r.outcome), ["skipped"]);
  assert.equal(verstuurd.length, 0);
  assert.deepEqual(await store.listRetries(), []);

  // Een nieuwe version begint opnieuw bij één poging, en zonder "verplaatst": er was nog niets bezorgd.
  const [nieuw] = await dispatch(deps, [melding({ version: "2026-12-10T20:00:00.000Z" })]);
  assert.equal(nieuw.outcome, "sent");
  assert.equal(titel(verstuurd[0].card), "Mailing ingepland: Kerst");
});

test("runSources: nieuwe route legt eerst vast; daarna alleen nieuw en verplaatst; retry van n8n", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes });
  let stuk = false;
  const { verstuurd, transportFor } = nepTransport(() => stuk);
  const deps = { store, transportFor };

  let huidige = [melding()];
  const bron: NotificationSource = { id: "maileon", detect: async () => huidige };
  const kapot: NotificationSource = { id: "kapot", detect: async () => Promise.reject(new Error("weg")) };

  const eerste = await runSources(deps, [bron, kapot]);
  assert.deepEqual(eerste.sources[0].results.map((r) => r.outcome), ["seeded"]);
  assert.deepEqual(eerste.sources[0].seededRoutes, ["r1"]);
  assert.equal(eerste.sources[1].error, "weg");
  assert.equal(verstuurd.length, 0);

  huidige = [melding(), melding({ dedupeKey: "maileon:psv:2", title: "Mailing ingepland: Nieuwjaar" })];
  const tweede = await runSources(deps, [bron]);
  assert.deepEqual(tweede.sources[0].results.map((r) => r.outcome), ["skipped", "sent"]);
  assert.deepEqual(tweede.sources[0].seededRoutes, []);

  // Wat bij de eerste run vastgelegd is en daarna verzet wordt, is "verplaatst".
  huidige = [melding({ version: "2026-12-08T21:00:00.000Z" })];
  await runSources(deps, [bron]);
  assert.equal(titel(verstuurd.at(-1)!.card), "Mailing verplaatst: Kerst");

  // Een melding van buiten die mislukt, probeert de volgende run opnieuw.
  stuk = true;
  const n8n = melding({ topic: "maileon.export.failed", dedupeKey: "n8n:7", source: "n8n", version: undefined, changed: undefined });
  assert.equal((await dispatch(deps, [n8n]))[0].outcome, "failed");
  stuk = false;
  huidige = [];
  const derde = await runSources(deps, [bron]);
  assert.deepEqual(derde.retries.map((r) => [r.dedupeKey, r.outcome, r.attempts]), [["n8n:7", "sent", 2]]);
});

test("runSources: een mislukte mailing die niet meer langskomt, gaat niet alsnog uit", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes });
  let stuk = false;
  const { verstuurd, transportFor } = nepTransport(() => stuk);
  let huidige: Notification[] = [];
  const bron: NotificationSource = { id: "maileon", detect: async () => huidige };
  await runSources({ store, transportFor }, [bron]);

  stuk = true;
  huidige = [melding()];
  await runSources({ store, transportFor }, [bron]);
  stuk = false;
  huidige = [];
  const run = await runSources({ store, transportFor }, [bron]);
  assert.deepEqual(run.retries, []);
  assert.equal(verstuurd.length, 0);
});

test("runSources: een route die later bijkomt, legt ook eerst vast", async () => {
  const store = memoryNotifyStore({ destinations: [DM, ALLES], routes });
  const { verstuurd, transportFor } = nepTransport();
  const bron: NotificationSource = { id: "maileon", detect: async () => [melding()] };
  await runSources({ store, transportFor }, [bron]);
  await store.saveConfig({ destinations: [DM, ALLES], routes: [...routes, { id: "r2", topicPattern: "*", destinationId: "alles" }] });
  const run = await runSources({ store, transportFor }, [bron]);
  assert.deepEqual(run.sources[0].results.map((r) => [r.destination, r.outcome]), [["dm", "skipped"], ["alles", "seeded"]]);
  assert.equal(verstuurd.length, 0);
});

test("runSources: een dry-run legt niets vast", async () => {
  const store = memoryNotifyStore({ destinations: [DM], routes });
  const { transportFor } = nepTransport();
  const bron: NotificationSource = { id: "maileon", detect: async () => [melding()] };
  const droog = await runSources({ store, transportFor }, [bron], { dryRun: true });
  assert.deepEqual(droog.sources[0].results.map((r) => r.outcome), ["seeded"]);
  assert.equal(droog.sources[0].preview?.[0].card.type, "AdaptiveCard");
  assert.equal(store.log.size, 0);
  assert.equal(await store.getSourceState("seeded-maileon"), null);
});
