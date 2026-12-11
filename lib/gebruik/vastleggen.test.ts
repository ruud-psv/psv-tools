import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { schrijfInstellingen, wisInstellingenCache } from "./instellingen";
import { gebruikSleutel, pseudoniem } from "./pseudoniem";
import { gebruikMap, memoryGebruikStore } from "./store";
import type { RuwBatch } from "./types";
import { registreer, type Omgeving } from "./vastleggen";

const SLEUTEL = "test-sleutel-van-minstens-32-tekens-lang";
const NU = new Date("2026-12-11T09:15:00Z"); // 10.15 uur in Eindhoven

beforeEach(() => wisInstellingenCache());

async function omgeving({ aan = true, adminsMeetellen = false, admins = ["admin@psv.nl"] } = {}) {
  const store = memoryGebruikStore(() => NU);
  await schrijfInstellingen(store, { aan, adminsMeetellen });
  const omg: Omgeving = { store, nu: NU, sleutel: SLEUTEL, isAdmin: async (e) => admins.includes(e) };
  const ruw = async () =>
    (await store.lijst("ruw/")).length === 0
      ? []
      : (await Promise.all((await store.lijst("ruw/")).map((b) => store.lees<RuwBatch>(b.pathname)))).flatMap((b) => b?.events ?? []);
  return { store, omg, ruw };
}

test("staat meten uit, dan wordt niets bewaard", async () => {
  const { omg, ruw } = await omgeving({ aan: false });
  const n = await registreer(omg, { email: "jan@psv.nl", bron: "browser" }, [{ naam: "pagina_bekeken", pad: "/dashboard/utm-builder" }]);
  assert.equal(n, 0);
  assert.deepEqual(await ruw(), []);
});

test("bewaart een pseudoniem, nooit het e-mailadres, in het uur van Nederlandse tijd", async () => {
  const { store, omg, ruw } = await omgeving();
  await registreer(omg, { email: "Jan@PSV.nl", bron: "browser" }, [
    { naam: "pagina_bekeken", pad: "/dashboard/utm-builder?x=1" },
    { naam: "copy_gegenereerd", pad: "/dashboard/copy-generator", eig: { soort: "mail_nl", tekst: "Beste Jan" } },
  ]);
  const [bestand] = await store.lijst("ruw/");
  assert.match(bestand.pathname, /^ruw\/2026-12-11\/10\/\d+-[0-9a-f]{8}\.json$/);
  const events = await ruw();
  assert.equal(events.length, 2);
  assert.equal(events[0].gebruiker, pseudoniem("jan@psv.nl", SLEUTEL));
  assert.equal(events[0].tool, "/dashboard/utm-builder");
  assert.equal(events[0].pad, "/dashboard/utm-builder");
  assert.deepEqual(events[1].eig, { soort: "mail_nl" });
  const opgeslagen = [...store.bestanden.values()].map((b) => b.data).join("\n");
  assert.ok(!/jan@psv\.nl/i.test(opgeslagen), "e-mailadres in de opslag");
  assert.ok(!opgeslagen.includes("Beste Jan"), "vrije tekst in de opslag");
});

test("admins tellen alleen mee als dat aan staat", async () => {
  const uit = await omgeving();
  assert.equal(await registreer(uit.omg, { email: "admin@psv.nl", bron: "browser" }, [{ naam: "pagina_bekeken", pad: "/dashboard" }]), 0);
  wisInstellingenCache();
  const aan = await omgeving({ adminsMeetellen: true });
  assert.equal(await registreer(aan.omg, { email: "admin@psv.nl", bron: "browser" }, [{ naam: "pagina_bekeken", pad: "/dashboard" }]), 1);
});

test("de browser kan alleen dashboardpagina's en bekende events melden", async () => {
  const { omg, ruw } = await omgeving();
  const n = await registreer(omg, { email: "jan@psv.nl", bron: "browser" }, [
    { naam: "pagina_bekeken", pad: "/share/dm/abc" },
    { naam: "pagina_bekeken", pad: "https://elders.nl/dashboard" },
    { naam: "verzonnen_event", pad: "/dashboard" },
    { naam: "pagina_bekeken", pad: 12 },
    { naam: "link_gekopieerd", pad: "/dashboard/utm-builder" },
  ]);
  assert.equal(n, 1);
  assert.equal((await ruw())[0].naam, "link_gekopieerd");
});

test("een deellink telt zonder gebruiker; de server mag de tool zelf opgeven", async () => {
  const { omg, ruw } = await omgeving();
  await registreer(omg, { email: null, bron: "server" }, [{ naam: "deellink_bekeken", pad: "/share/dm/eyJhYmMiOjEyMzQ1fQ" }]);
  await registreer(omg, { email: "jan@psv.nl", bron: "server" }, [
    { naam: "export_gedownload", pad: "/api/ticketing-stadion/export", tool: "/dashboard/ticketing-stadion" },
  ]);
  const events = await ruw();
  const deellink = events.find((e) => e.naam === "deellink_bekeken")!;
  const exp = events.find((e) => e.naam === "export_gedownload")!;
  assert.equal(deellink.gebruiker, null);
  assert.equal(deellink.tool, "/share/dm");
  assert.equal(exp.tool, "/dashboard/ticketing-stadion");
});

test("pseudoniem: stabiel per collega, verschilt per sleutel, zonder geheim afgeleid van de sessiesleutel", () => {
  assert.equal(pseudoniem("jan@psv.nl", SLEUTEL), pseudoniem(" JAN@psv.nl ", SLEUTEL));
  assert.notEqual(pseudoniem("jan@psv.nl", SLEUTEL), pseudoniem("piet@psv.nl", SLEUTEL));
  assert.notEqual(pseudoniem("jan@psv.nl", SLEUTEL), pseudoniem("jan@psv.nl", "andere-sleutel"));
  assert.match(pseudoniem("jan@psv.nl", SLEUTEL), /^[0-9a-f]{16}$/);
  assert.equal(gebruikSleutel({ GEBRUIK_SECRET: "eigen" }), "eigen");
  const afgeleid = gebruikSleutel({ SESSION_SECRET: "sessie-geheim" });
  assert.ok(afgeleid && afgeleid !== "sessie-geheim");
  assert.equal(gebruikSleutel({}), null);
});

test("previews en lokaal schrijven in een eigen map", () => {
  assert.equal(gebruikMap({ VERCEL_ENV: "production" }), "gebruik/");
  assert.equal(gebruikMap({ VERCEL_ENV: "preview" }), "gebruik-test/");
  assert.equal(gebruikMap({}), "gebruik-test/");
});
