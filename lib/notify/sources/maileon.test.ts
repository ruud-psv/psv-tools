import { test } from "node:test";
import assert from "node:assert/strict";

import type { MaileonGet } from "../../maileon/dm-performance";
import { leesPlanning, maileonSource, verkenMaileon, type MaileonBronState } from "./maileon";

const mailing = (id: number, naam: string, state: string, tijd: string, type = "regular") =>
  `<mailing><id>${id}</id><fields><field><name>name</name><value>${naam}</value></field><field><name>state</name><value>${state}</value></field><field><name>type</name><value>${type}</value></field><field><name>scheduleTime</name><value>${tijd}</value></field></fields></mailing>`;

function nepMaileon(lijst: string[], gevraagd: string[] = [], perStatus: Record<string, string[]> = {}): MaileonGet {
  return async (pad, params) => {
    gevraagd.push(pad);
    if (pad === "/mailings/filter/states") return `<mailings>${(perStatus[params.find(([k]) => k === "states")![1]] ?? []).join("")}</mailings>`;
    if (pad === "/mailings/7/schedule") return "<schedule><date>2026-12-10</date><hours>9</hours><minutes>5</minutes></schedule>";
    if (pad === "/mailings/filter/scheduletime") {
      assert.equal(params.find(([k]) => k === "beforeSchedulingTime")?.[1], "false");
      return `<mailings>${lijst.join("")}</mailings>`;
    }
    const id = pad.match(/\/mailings\/(\d+)\//)?.[1];
    if (pad.endsWith("/contents/subject")) return `<subject><![CDATA[Onderwerp ${id} & meer]]></subject>`;
    if (pad.endsWith("/targetgroupid")) return `<targetgroupid>77</targetgroupid>`;
    if (pad === "/targetgroups/targetgroup/77") return `<targetgroup><id>77</id><name>Seizoenkaarthouders</name></targetgroup>`;
    throw new Error(`onverwacht: ${pad}`);
  };
}

function maak(lijst: string[], opties: { gevraagd?: string[]; state?: { v: MaileonBronState | null }; fout?: boolean } = {}) {
  const state = opties.state ?? { v: null };
  return maileonSource({
    accounts: [
      { id: "psv", naam: "PSV", get: nepMaileon(lijst, opties.gevraagd) },
      ...(opties.fout ? [{ id: "business" as const, naam: "PSV Business", get: (async () => Promise.reject(new Error("401"))) as MaileonGet }] : []),
    ],
    voorbeeldIdVoor: async (_a, id) => (id === 1 ? "a".repeat(32) : null),
    basisUrl: "https://tools.psv.nl",
    leesState: async () => state.v,
    bewaarState: async (s) => void (state.v = s),
    now: () => new Date("2026-12-08T09:00:00Z"),
  });
}

test("maileon: alleen ingeplande reguliere mailings in de toekomst, met feiten en voorbeeldlink", async () => {
  const bron = maak([
    mailing(1, "2026.12.08 PSV - Kerst - DMID26-1", "scheduled", "2026-12-08 21:00:00"),
    mailing(2, "Concept", "draft", "2026-12-09 10:00:00"),
    mailing(3, "Al weg", "done", "2026-12-08 08:00:00"),
    mailing(4, "Trigger", "scheduled", "2026-12-09 10:00:00", "trigger"),
    mailing(5, "Morgen", "scheduled", "2026-12-09 10:00:00"),
  ]);
  const meldingen = await bron.detect();
  assert.deepEqual(meldingen.map((m) => m.dedupeKey), ["maileon:psv:1", "maileon:psv:5"]);

  const [m] = meldingen;
  assert.equal(m.topic, "maileon.mailing.scheduled");
  assert.equal(m.version, "2026-12-08T20:00:00.000Z");
  assert.equal(m.title, "Mailing ingepland: 2026.12.08 PSV - Kerst - DMID26-1");
  assert.equal(m.summary, "Deze mailing gaat uit op dinsdag 8 december, 21.00 uur.");
  assert.deepEqual(m.facts, [
    { label: "Verzendmoment", value: "dinsdag 8 december, 21.00 uur" },
    { label: "Onderwerp", value: "Onderwerp 1 & meer" },
    { label: "Doelgroep", value: "Seizoenkaarthouders" },
    { label: "Account", value: "PSV" },
    { label: "Mailing-ID", value: "1" },
  ]);
  assert.deepEqual(m.actions, [{ label: "Bekijk voorbeeld", url: `https://tools.psv.nl/share/mail/${"a".repeat(32)}` }]);
  assert.deepEqual(meldingen[1].actions, []);

  const diagnose = bron.diagnostics?.() as { mailings: { id: number; status: string; ingepland: boolean }[] }[];
  assert.deepEqual(diagnose[0].mailings.map((x) => [x.id, x.status, x.ingepland]), [
    [1, "scheduled", true],
    [2, "draft", false],
    [3, "done", false],
    [4, "scheduled", false],
    [5, "scheduled", true],
  ]);
});

test("maileon: details uit het geheugen; verzetten noemt het oude moment; dry-run bewaart niets", async () => {
  const gevraagd: string[] = [];
  const state = { v: null as MaileonBronState | null };
  await maak([mailing(1, "Kerst", "scheduled", "2026-12-08 21:00:00")], { gevraagd, state }).detect();
  const eerst = gevraagd.length;

  await maak([mailing(1, "Kerst", "scheduled", "2026-12-08 21:00:00")], { gevraagd, state }).detect();
  assert.equal(gevraagd.length - eerst, 3, "alleen de lijsten, geen details opnieuw");

  const droog = await maak([mailing(1, "Kerst", "scheduled", "2026-12-09 20:30:00")], { state }).detect({ dryRun: true });
  assert.equal(droog[0].changed?.summary, "Deze mailing gaat nu uit op woensdag 9 december, 20.30 uur, in plaats van dinsdag 8 december, 21.00 uur.");
  assert.equal(state.v?.details["psv:1"].version, "2026-12-08T20:00:00.000Z");

  await maak([mailing(1, "Kerst", "scheduled", "2026-12-09 20:30:00")], { state }).detect();
  assert.equal(state.v?.details["psv:1"].version, "2026-12-09T19:30:00.000Z");
});

test("maileon: één account stuk houdt de rest niet tegen", async () => {
  const meldingen = await maak([mailing(1, "Kerst", "scheduled", "2026-12-08 21:00:00")], { fout: true }).detect();
  assert.equal(meldingen.length, 1);
});

test("verkenMaileon: per status, en van de eerste de ruwe planning, onderwerp en doelgroep", async () => {
  const gevraagd: string[] = [];
  const get: MaileonGet = async (pad, params) => {
    gevraagd.push(pad);
    if (pad === "/mailings/filter/states") {
      const status = params.find(([k]) => k === "states")?.[1];
      if (status === "released") throw new Error("invalid state");
      return status === "scheduled" ? `<mailings>${mailing(9, "Kerst", "scheduled", "")}</mailings>` : "<mailings></mailings>";
    }
    if (pad === "/mailings/9/schedule") return "<schedule>\n  <date>2026-12-24</date><hours>9</hours><minutes>0</minutes>\n</schedule>";
    if (pad === "/mailings/9/targetgroupid") throw new Error("404");
    return "<subject>Fijne feestdagen</subject>";
  };
  const v = await verkenMaileon(get);
  assert.equal(v.perStatus.scheduled.aantal, 1);
  assert.equal(v.perStatus.queued.aantal, 0);
  assert.equal(v.perStatus.released.fout, "invalid state");
  assert.equal(v.voorbeeld?.id, 9);
  assert.equal(v.voorbeeld?.schedule, "<schedule> <date>2026-12-24</date><hours>9</hours><minutes>0</minutes> </schedule>");
  assert.equal(v.voorbeeld?.subject, "<subject>Fijne feestdagen</subject>");
  assert.deepEqual(v.voorbeeld?.fouten, ["/mailings/9/targetgroupid: 404"]);
  assert.ok(gevraagd.every((p) => !p.includes("contacts")));
});

test("maileon: ook op status, met het moment uit de planning", async () => {
  const bron = maileonSource({
    accounts: [
      {
        id: "psv",
        naam: "PSV",
        get: nepMaileon([mailing(1, "Kerst", "scheduled", "2026-12-08 21:00:00")], [], {
          scheduled: [mailing(1, "Kerst", "scheduled", "2026-12-08 21:00:00"), mailing(7, "Zonder tijd", "scheduled", ""), mailing(8, "Trigger", "scheduled", "", "trigger")],
        }),
      },
    ],
    voorbeeldIdVoor: async () => null,
    basisUrl: "https://tools.psv.nl",
    leesState: async () => null,
    bewaarState: async () => undefined,
    now: () => new Date("2026-12-08T09:00:00Z"),
  });
  const meldingen = await bron.detect();
  assert.deepEqual(meldingen.map((m) => [m.dedupeKey, m.version]), [
    ["maileon:psv:1", "2026-12-08T20:00:00.000Z"],
    ["maileon:psv:7", "2026-12-10T08:05:00.000Z"],
  ]);
});

test("leesPlanning: dag met uren en minuten, of een datum met tijd", () => {
  assert.equal(leesPlanning("<schedule><date>2026-12-10</date><hours>9</hours><minutes>5</minutes></schedule>"), "2026-12-10 09:05:00");
  assert.equal(leesPlanning("<schedule><datetime>2026-12-10 21:30:00</datetime></schedule>"), "2026-12-10 21:30:00");
  assert.equal(leesPlanning("<schedule/>"), null);
});
