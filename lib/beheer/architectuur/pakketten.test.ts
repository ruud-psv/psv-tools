import { test } from "node:test";
import assert from "node:assert/strict";

import {
  controleerPakketten,
  geinstalleerd,
  groepeerLekken,
  hoofdversiesAchter,
  nieuwerDan,
  opgelostIn,
  vergelijkVersies,
  versieInBereik,
  viaDirect,
  type Lockfile,
} from "./pakketten";

const LOCK: Lockfile = {
  packages: {
    "": {},
    "node_modules/app": { version: "1.0.0", resolved: "https://registry.npmjs.org/app/-/app-1.0.0.tgz", dependencies: { diep: "^2.0.0" } },
    "node_modules/diep": { version: "2.1.0", resolved: "https://registry.npmjs.org/diep/-/diep-2.1.0.tgz" },
    "node_modules/bouw": { version: "3.0.0", dev: true, resolved: "https://registry.npmjs.org/bouw/-/bouw-3.0.0.tgz", dependencies: { diep: "^1.0.0" } },
    "node_modules/bouw/node_modules/diep": { version: "1.0.0", dev: true, resolved: "https://registry.npmjs.org/diep/-/diep-1.0.0.tgz" },
    "node_modules/@psv/branding": { link: true },
    "packages/psv-branding": { version: "1.0.0" },
  },
};
const PKG = { dependencies: { app: "^1.0.0", "@psv/branding": "file:./packages/psv-branding" }, devDependencies: { bouw: "^3.0.0" } };

test("versies vergelijken, ook met een prerelease", () => {
  assert.ok(vergelijkVersies("1.10.0", "1.9.9") > 0);
  assert.ok(vergelijkVersies("1.0.0-rc.1", "1.0.0") < 0);
  assert.equal(vergelijkVersies("2.0.0", "2.0.0"), 0);
});

test("versieInBereik leest de bereiken uit npm-adviezen", () => {
  assert.equal(versieInBereik("15.1.0", ">=13.0.0 <15.5.16"), true);
  assert.equal(versieInBereik("15.5.16", ">=13.0.0 <15.5.16"), false);
  assert.equal(versieInBereik("2.0.3", "<=1.1.20 || 2.0.0 - 2.1.6 || 3.0.0 - 5.0.11"), true);
  assert.equal(versieInBereik("2.2.0", "<=1.1.20 || 2.0.0 - 2.1.6 || 3.0.0 - 5.0.11"), false);
  assert.equal(versieInBereik("1.5.6", "1.5.6 || 2.1.3 - 2.1.6 || 3.1.0"), true);
  assert.equal(versieInBereik("9.9.9", "*"), true);
});

test("opgelostIn geeft de hoogste bovengrens, en niets bij <=", () => {
  assert.equal(opgelostIn(">=13.0.0 <15.5.16"), "15.5.16");
  assert.equal(opgelostIn("<4.6.6"), "4.6.6");
  assert.equal(opgelostIn("<=5.0.1"), undefined);
});

test("de lockfile: lokale pakketten tellen niet mee, en via welk direct pakket iets binnenkomt", () => {
  const alles = geinstalleerd(LOCK);
  assert.deepEqual(
    alles.map((p) => `${p.naam}@${p.versie}:${p.productie ? "live" : "bouwen"}`).sort(),
    ["app@1.0.0:live", "bouw@3.0.0:bouwen", "diep@1.0.0:bouwen", "diep@2.1.0:live"]
  );
  const via = viaDirect(LOCK, ["app", "bouw"]);
  assert.deepEqual([...via.get("node_modules/diep")!], ["app"]);
  assert.deepEqual([...via.get("node_modules/bouw/node_modules/diep")!], ["bouw"]);
});

test("controleerPakketten koppelt adviezen aan de juiste versie en vraagt de nieuwste versies", async () => {
  const gevraagd: string[] = [];
  const nep = (async (url: string, init?: RequestInit) => {
    gevraagd.push(url);
    if (url.endsWith("/advisories/bulk")) {
      const body = JSON.parse(String(init?.body)) as Record<string, string[]>;
      assert.deepEqual(body.diep.sort(), ["1.0.0", "2.1.0"]);
      assert.deepEqual(body["@bunny.net/edgescript-sdk"], ["0.13.0"]);
      return Response.json({
        diep: [
          { id: 1, url: "https://example.org/1", title: "Oud lek", severity: "high", vulnerable_versions: "<1.5.0" },
          { id: 2, url: "https://example.org/2", title: "Nieuw lek", severity: "critical", vulnerable_versions: ">=2.0.0 <2.1.1" },
        ],
      });
    }
    if (url.includes("/app/latest")) return Response.json({ version: "3.2.0" });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  const r = await controleerPakketten(PKG, LOCK, { fetch: nep, nu: () => new Date("2026-12-15T02:47:00Z") });
  assert.deepEqual(r.totaal, { geinstalleerd: 4, productie: 2 });
  assert.deepEqual(
    r.lekken.map((l) => [l.id, l.naam, l.versie, l.ernst, l.productie, l.via.join(","), l.opgelostIn]),
    [
      [2, "diep", "2.1.0", "kritiek", true, "app", "2.1.1"],
      [1, "diep", "1.0.0", "hoog", false, "bouw", "1.5.0"],
    ]
  );
  const app = r.direct.find((d) => d.naam === "app")!;
  assert.equal(app.nieuwste, "3.2.0");
  assert.equal(hoofdversiesAchter(app.geinstalleerd, app.nieuwste), 2);
  assert.equal(r.direct.find((d) => d.naam === "@psv/branding")!.lokaal, true);
  assert.ok(!gevraagd.some((u) => u.includes("psv")), "een lokaal pakket gaat niet naar npm");
  assert.deepEqual(r.fouten, []);
});

test("als de adviesdatabase niet antwoordt, staat dat in de fouten", async () => {
  const nep = (async () => new Response("kapot", { status: 503 })) as typeof fetch;
  const r = await controleerPakketten(PKG, LOCK, { fetch: nep });
  assert.equal(r.lekken.length, 0);
  assert.match(r.fouten.join(" "), /HTTP 503/);
});

test("groepeerLekken: één rij per pakket en versie, met het advies dat alle lekken oplost", () => {
  const basis = { naam: "next", versie: "15.5.14", titel: "", url: "", productie: true, direct: true, via: [] };
  const groepen = groepeerLekken([
    { ...basis, id: 1, ernst: "hoog", bereik: "<15.5.16", opgelostIn: "15.5.16" },
    { ...basis, id: 2, ernst: "kritiek", bereik: "<15.5.24", opgelostIn: "15.5.24" },
    { ...basis, naam: "zod", versie: "4.1.11", id: 3, ernst: "hoog", bereik: "<4.6.6", opgelostIn: "4.6.6" },
  ]);
  assert.deepEqual(
    groepen.map((g) => [g.naam, g.ernst, g.lekken.length, g.advies]),
    [
      ["next", "kritiek", 2, "Bijwerken naar 15.5.24 of nieuwer"],
      ["zod", "hoog", 1, "Bijwerken naar 4.6.6 of nieuwer"],
    ]
  );
  const [g] = groepeerLekken([{ ...basis, id: 4, ernst: "hoog", bereik: "<=15.6.0", nieuwerDan: "15.6.0" }, { ...basis, id: 5, ernst: "hoog", bereik: "<15.5.16", opgelostIn: "15.5.16" }]);
  assert.equal(g.advies, "Bijwerken naar een versie nieuwer dan 15.6.0");
  assert.equal(nieuwerDan("<=5.0.1"), "5.0.1");
});
