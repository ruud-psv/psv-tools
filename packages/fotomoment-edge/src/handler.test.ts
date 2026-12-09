import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { bunnyPaden, codeSleutel, type EventConfig, type Logboek } from "../../../lib/fotomoment/code.ts";
import { maakTicketSleutel } from "../../groepsfoto-edge/src/ticket.ts";
import { geheugenPogingen, leegCache, MAX_FOUT, verwerk, type Omgeving } from "./handler.ts";
import type { Opslag } from "./opslag.ts";

const ORIGIN = "https://club.psv.nl";
const EVENT = "kerst-2026";
const CODE = "AAAABBBB";
const NU = Date.parse("2026-12-21T12:00:00Z");
const SLEUTEL = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));

let bestanden: Map<string, string | Uint8Array>;
let nu: number;
let omg: Omgeving;

function config(extra: Partial<EventConfig> = {}): EventConfig {
  return {
    schema: 1,
    event: EVENT,
    actief: true,
    einde: "2027-01-31",
    origins: [ORIGIN],
    tekstversie: "kerst-2026-v1",
    gepubliceerdOp: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}

function geheugenOpslag(): Opslag {
  return {
    async leesTekst(pad) {
      const v = bestanden.get(pad);
      return v === undefined ? null : typeof v === "string" ? v : new TextDecoder().decode(v);
    },
    async leesBytes(pad) {
      const v = bestanden.get(pad);
      return v === undefined ? null : typeof v === "string" ? new TextEncoder().encode(v) : v;
    },
    async schrijf(pad, inhoud) {
      bestanden.set(pad, inhoud);
    },
    async verwijder(pad) {
      bestanden.delete(pad);
    },
  };
}

async function sleutel(code = CODE) {
  return codeSleutel(EVENT, code);
}

beforeEach(async () => {
  leegCache();
  nu = NU;
  bestanden = new Map();
  const s = await sleutel();
  bestanden.set(bunnyPaden.config(EVENT), JSON.stringify(config()));
  bestanden.set(bunnyPaden.geldig(EVENT), JSON.stringify([s, await sleutel("CCCCDDDD")]));
  bestanden.set(
    bunnyPaden.code(EVENT, s),
    JSON.stringify({ fotos: [{ id: "foto1abc", breedte: 3, hoogte: 2 }], gekoppeldOp: "2026-12-20T20:00:00Z" })
  );
  bestanden.set(bunnyPaden.foto(EVENT, s, "foto1abc"), new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]));
  omg = {
    opslag: geheugenOpslag(),
    sessieSleutel: await maakTicketSleutel(SLEUTEL),
    ipHeader: "x-real-ip",
    nu: () => nu,
    pogingen: geheugenPogingen(),
  };
});

function vraag(pad: string, init: { method?: string; body?: unknown; origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { "x-real-ip": init.ip ?? "1.2.3.4" };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return verwerk(
    new Request(`https://fotomoment.b-cdn.net/fotomoment/${EVENT}/${pad}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    omg
  );
}

async function logboek(code = CODE): Promise<Logboek | null> {
  const ruw = bestanden.get(bunnyPaden.toestemming(EVENT, await sleutel(code)));
  return typeof ruw === "string" ? (JSON.parse(ruw) as Logboek) : null;
}

async function open(code = "aaaa-bbbb") {
  const res = await vraag("open", { body: { code, akkoord: true } });
  return { res, body: (await res.json()) as Record<string, any> };
}

test("openen zonder akkoord kan niet, en schrijft niets", async () => {
  const res = await vraag("open", { body: { code: CODE, akkoord: false } });
  assert.equal(res.status, 400);
  assert.equal(((await res.json()) as { code: string }).code, "akkoord");
  assert.equal(await logboek(), null);
});

test("openen legt het akkoord vast met tijd en tekstversie, en geeft de foto's", async () => {
  const { res, body } = await open();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(body.code, "AAAA-BBBB");
  assert.deepEqual(body.fotos, [{ id: "foto1abc", breedte: 3, hoogte: 2 }]);
  assert.equal(body.promotie, false);
  assert.deepEqual((await logboek())?.gebeurtenissen, [
    { soort: "bekijken", tijd: new Date(NU).toISOString(), tekst: "kerst-2026-v1" },
  ]);
  assert.ok(!JSON.stringify(body).includes(await sleutel()), "de opslagsleutel gaat niet naar de browser");
});

test("de foto alleen met een geldige sessie, en alleen een foto van die code", async () => {
  const { body } = await open();
  const goed = await vraag(`foto/${body.sessie}/foto1abc`);
  assert.equal(goed.status, 200);
  assert.equal(goed.headers.get("content-type"), "image/jpeg");
  assert.equal(goed.headers.get("cache-control"), "private, no-store");
  assert.equal((await vraag(`foto/${body.sessie}/andere1`)).status, 404);
  assert.equal((await vraag(`foto/nep-sessie-123456789012345678901234567890/foto1abc`)).status, 401);
  nu += 3 * 60 * 60 * 1000;
  assert.equal((await vraag(`foto/${body.sessie}/foto1abc`)).status, 401, "sessie verloopt");
});

test("onbekende code, nog geen foto's en verwijderd geven elk een eigen melding", async () => {
  assert.equal((await open("ZZZZ-ZZZZ")).body.code, "code");
  assert.equal((await open("ab")).body.code, "code", "te kort");
  assert.equal((await open("CCCC-DDDD")).body.code, "nogNiet");
  bestanden.set(
    bunnyPaden.code(EVENT, await sleutel()),
    JSON.stringify({ fotos: [], gekoppeldOp: "x", verwijderdOp: "y" })
  );
  assert.equal((await open()).body.code, "verwijderd");
});

test("na te veel foute codes vanaf één IP even niet, een ander IP wel", async () => {
  for (let i = 0; i < MAX_FOUT; i++) await open("ZZZZ-ZZZZ");
  assert.equal((await open()).res.status, 429);
  const anderIp = await vraag("open", { body: { code: CODE, akkoord: true }, ip: "5.6.7.8" });
  assert.equal(anderIp.status, 200);
  nu += 16 * 60 * 1000;
  assert.equal((await open()).res.status, 200, "na een kwartier weer");
});

test("na de einddatum: een nieuwe code niet, een al geopende code wel", async () => {
  await open();
  nu = Date.parse("2027-02-02T12:00:00Z");
  assert.equal((await open()).res.status, 200);
  bestanden.delete(bunnyPaden.toestemming(EVENT, await sleutel()));
  assert.equal((await open()).body.code, "verlopen");
});

test("promotie: aanzetten alleen met bevestiging, intrekken altijd, elke wissel in het logboek", async () => {
  const { body } = await open();
  const zonder = await vraag("promotie", { body: { sessie: body.sessie, aan: true } });
  assert.equal(zonder.status, 400);
  assert.equal(((await zonder.json()) as { code: string }).code, "bevestig");

  const aan = await vraag("promotie", { body: { sessie: body.sessie, aan: true, bevestig: true } });
  assert.deepEqual(await aan.json(), { promotie: true });
  // Nog eens aan: geen dubbele regel.
  await vraag("promotie", { body: { sessie: body.sessie, aan: true, bevestig: true } });
  const uit = await vraag("promotie", { body: { sessie: body.sessie, aan: false } });
  assert.deepEqual(await uit.json(), { promotie: false });

  assert.deepEqual((await logboek())?.gebeurtenissen.map((g) => g.soort), ["bekijken", "promotie-aan", "promotie-uit"]);
  assert.equal((await open()).body.promotie, false);
});

test("verwijderen: foto weg, code dicht, promotie ingetrokken, logboek blijft", async () => {
  const { body } = await open();
  await vraag("promotie", { body: { sessie: body.sessie, aan: true, bevestig: true } });
  assert.equal((await vraag("verwijder", { body: { sessie: body.sessie } })).status, 400, "alleen met bevestiging");

  const res = await vraag("verwijder", { body: { sessie: body.sessie, bevestig: true } });
  assert.deepEqual(await res.json(), { verwijderd: true });
  const s = await sleutel();
  assert.equal(bestanden.has(bunnyPaden.foto(EVENT, s, "foto1abc")), false);
  assert.equal((await vraag(`foto/${body.sessie}/foto1abc`)).status, 404);
  assert.equal((await open()).body.code, "verwijderd");
  assert.deepEqual((await logboek())?.gebeurtenissen.map((g) => g.soort), [
    "bekijken",
    "promotie-aan",
    "promotie-uit",
    "verwijderd",
  ]);
});

test("herkomst, uitgezet en onbekende routes", async () => {
  assert.equal((await vraag("open", { body: { code: CODE, akkoord: true }, origin: "https://evil.example" })).status, 403);
  assert.equal((await vraag("open", { body: { code: CODE, akkoord: true }, origin: null })).status, 403);
  const kaal = await verwerk(new Request("https://x.b-cdn.net/iets"), omg);
  assert.equal(kaal.status, 404);
  assert.equal(await kaal.text(), "Not found");

  const { body } = await open();
  bestanden.set(bunnyPaden.config(EVENT), JSON.stringify(config({ actief: false })));
  leegCache();
  assert.equal((await open()).body.code, "gesloten");
  assert.equal((await vraag(`foto/${body.sessie}/foto1abc`)).status, 503);
  // Verwijderen blijft werken als het bekijken uit staat.
  assert.equal((await vraag("verwijder", { body: { sessie: body.sessie, bevestig: true } })).status, 200);
});

test("preflight krijgt CORS-headers", async () => {
  const res = await vraag("open", { method: "OPTIONS" });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
});
