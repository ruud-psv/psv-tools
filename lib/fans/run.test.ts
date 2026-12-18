import { test } from "node:test";
import assert from "node:assert/strict";
import { fansRun, type MijnpsvBron } from "./run";
import type { MaileonKlikken } from "./maileon";
import { geheugenOpslag, leesHistorie, leesSet, paden, schrijfHistorie } from "./store";
import { maakOverzicht } from "./bereken";
import { legeHistorie, type SegmentVoortgang } from "./types";
import type { SeizoenDoelen } from "./doelen";
import { DOELEN } from "./doelen";

// Een kort seizoen, zodat de eerste vulling een handvol dagen is.
const KORT: SeizoenDoelen[] = [{ ...DOELEN[0], start: "2026-10-30" }];

/** 30 okt tot en met 2 nov: steeds wat nieuwe en terugkerende klikkers. */
const KLIKKEN: Record<string, string[]> = {
  "2026-10-30": ["a", "b"],
  "2026-10-31": ["b", "c"],
  "2026-11-01": ["c", "d"],
  "2026-11-02": ["D", "e "],
};

function nepMaileon(gelezen: string[] = []): MaileonKlikken {
  return {
    async klikkersOpDag(dag) {
      gelezen.push(dag);
      return (KLIKKEN[dag] ?? []).map((x) => x.trim().toLowerCase());
    },
    async klikkenOpDag(dag) {
      return (await this.klikkersOpDag(dag)).map((sso) => ({ sso, mailing: 1, moment: null }));
    },
    endpoint: () => "/reports/clicks/unique",
  };
}

/**
 * BlueConic in het klein: het segment in pagina's van `perPagina`, en per run
 * hoogstens `paginasPerRun` pagina's, zoals een run die tegen zijn deadline loopt.
 */
function nepMijnpsv(
  profielen: { sso: string; laatsteLogin: string }[],
  vragen: string[] = [],
  opties: { perPagina?: number; paginasPerRun?: number } = {}
): MijnpsvBron {
  const perPagina = opties.perPagina ?? 100;
  const paginasPerRun = opties.paginasPerRun ?? Infinity;
  return {
    async lees(sinds, vanaf) {
      vragen.push(sinds);
      const v: SegmentVoortgang = { ...(vanaf ?? { cursor: "*", gelezen: 0, metSso: 0, metLogin: 0, totaal: null, paginas: 0, paginaMs: 0 }) };
      v.totaal = profielen.length;
      const uit: typeof profielen = [];
      for (let i = 0; i < paginasPerRun && v.gelezen < profielen.length; i++) {
        const pagina = profielen.slice(v.gelezen, v.gelezen + perPagina);
        v.gelezen += pagina.length;
        v.paginas++;
        v.cursor = `c${v.gelezen}`;
        uit.push(...pagina.filter((p) => p.laatsteLogin >= sinds));
      }
      return { profielen: uit, voortgang: v, klaar: v.gelezen >= profielen.length };
    },
  };
}

// 2 november, 22.30 uur in Nederland.
const NU = new Date("2026-11-02T21:30:00Z");

test("eerste run: Maileon vanaf het begin, MijnPSV erbij, en een ontdubbelde stand", async () => {
  const opslag = geheugenOpslag();
  const gelezen: string[] = [];
  const vragen: string[] = [];
  const mijnpsv = nepMijnpsv(
    [
      { sso: "E", laatsteLogin: "2026-11-02" },
      { sso: "f", laatsteLogin: "2026-11-01" },
      { sso: "g", laatsteLogin: "2026-10-31" },
    ],
    vragen
  );
  const v = await fansRun({ opslag, maileon: nepMaileon(gelezen), mijnpsv, nu: NU, budgetMs: 60_000, doelen: KORT });

  assert.deepEqual(gelezen, ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  assert.equal(v.maileon.tot, "2026-11-01", "vandaag blijft open");
  assert.deepEqual(vragen, ["2026-10-30"]);
  // November: Maileon c, d, e; MijnPSV e, f; overlap e.
  assert.deepEqual(v.stand?.engaged, { maand: "2026-11", maileon: 3, mijnpsv: 2, overlap: 1, totaal: 4 });
  // Seizoen: Maileon a–e; MijnPSV e, f, g; overlap e.
  assert.deepEqual(v.stand?.active, { maileon: 5, mijnpsv: 3, overlap: 1, totaal: 7 });

  const h = await leesHistorie(opslag, "2026-27");
  assert.deepEqual(h?.mijnpsv, { maanden: ["2026-11"], laatste: "2026-11-02" });
  assert.deepEqual(h?.maileonMaanden, { "2026-10": 3, "2026-11": 3 });
  assert.equal(h?.dagen.length, 1);
  assert.equal((await leesSet(opslag, "2026-27", "maileon", "2026-10")).count, 3);
  // Er staat geen SSO-id in de opslag, alleen hashes en aantallen.
  for (const [pad, bytes] of opslag.inhoud) assert.ok(!/"[a-g]"/.test(bytes.toString("latin1")), `${pad} bevat een SSO-id`);
});

test("volgende run: alleen vandaag opnieuw, MijnPSV vanaf de vorige keer, één stand per dag", async () => {
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: null, nu: NU, budgetMs: 60_000, doelen: KORT });

  const gelezen: string[] = [];
  const v = await fansRun({ opslag, maileon: nepMaileon(gelezen), mijnpsv: null, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(gelezen, ["2026-11-02"]);
  assert.deepEqual(v.stand?.engaged, { maand: "2026-11", maileon: 3, mijnpsv: null, overlap: null, totaal: null });
  assert.equal((await leesHistorie(opslag, "2026-27"))?.dagen.length, 1);
});

test("op budget stoppen: geen stand, wel de voortgang, en de volgende run gaat verder", async () => {
  const opslag = geheugenOpslag();
  const v = await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: nepMijnpsv([]), nu: NU, budgetMs: -1, doelen: KORT });
  assert.equal(v.maileon.klaar, false);
  assert.equal(v.stand, null);
  assert.equal(v.mijnpsv, null, "MijnPSV wacht tot Maileon bij is");

  const gelezen: string[] = [];
  const v2 = await fansRun({ opslag, maileon: nepMaileon(gelezen), mijnpsv: null, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.equal(gelezen[0], "2026-10-30");
  assert.equal(v2.maileon.klaar, true);
});

test("een fout bij MijnPSV laat Maileon en de stand van de vorige keer staan", async () => {
  const opslag = geheugenOpslag();
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: nepMijnpsv([{ sso: "x", laatsteLogin: "2026-11-01" }]), nu: NU, budgetMs: 60_000, doelen: KORT });
  const kapot: MijnpsvBron = { lees: async () => Promise.reject(new Error("BlueConic onbereikbaar")) };
  const v = await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: kapot, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(v.mijnpsv, { fout: "BlueConic onbereikbaar" });
  assert.equal(v.stand?.engaged.mijnpsv, 1);
  assert.ok(opslag.inhoud.has(paden.historie("2026-27")));
});

test("een segment dat niet in één run past: de volgende run gaat verder, en pas dan is de lezing klaar", async () => {
  const opslag = geheugenOpslag();
  const segment = [
    { sso: "E", laatsteLogin: "2026-11-02" },
    { sso: "f", laatsteLogin: "2026-11-01" },
    { sso: "g", laatsteLogin: "2026-10-31" },
    { sso: "h", laatsteLogin: "2026-11-02" },
    { sso: "i", laatsteLogin: "2026-10-30" },
  ];
  const vragen: string[] = [];
  const mijnpsv = nepMijnpsv(segment, vragen, { perPagina: 2, paginasPerRun: 2 });

  const v1 = await fansRun({ opslag, maileon: nepMaileon(), mijnpsv, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(v1.mijnpsv, { sinds: "2026-10-30", fans: 4, dezeRun: 4, gelezen: 4, totaal: 5, klaar: false });
  let h = await leesHistorie(opslag, "2026-27");
  assert.equal(h?.mijnpsv.laatste, null, "nog niet klaar");
  assert.deepEqual(h?.mijnpsv.maanden, []);
  assert.deepEqual([h?.mijnpsv.bezig?.cursor, h?.mijnpsv.bezig?.gelezen, h?.mijnpsv.bezig?.sinds, h?.mijnpsv.bezig?.begonnen], ["c4", 4, "2026-10-30", "2026-11-02"]);
  // Wat al gelezen is, staat al in de sets.
  assert.equal((await leesSet(opslag, "2026-27", "mijnpsv", "seizoen")).count, 4);
  assert.equal(v1.stand?.active.mijnpsv, null, "geen MijnPSV-stand voor de eerste lezing klaar is");

  // De volgende run, een paar minuten later: verder vanaf de cursor, met dezelfde `sinds`.
  const v2 = await fansRun({ opslag, maileon: nepMaileon(), mijnpsv, nu: new Date("2026-11-02T21:36:00Z"), budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(v2.mijnpsv, { sinds: "2026-10-30", fans: 1, dezeRun: 1, gelezen: 5, totaal: 5, klaar: true });
  assert.deepEqual(vragen, ["2026-10-30", "2026-10-30"]);
  h = await leesHistorie(opslag, "2026-27");
  assert.deepEqual(h?.mijnpsv, { maanden: ["2026-11"], laatste: "2026-11-02" });
  // November: Maileon c, d, e; MijnPSV e, f, h; overlap e. Seizoen: MijnPSV e–i.
  assert.deepEqual(v2.stand?.engaged, { maand: "2026-11", maileon: 3, mijnpsv: 3, overlap: 1, totaal: 5 });
  assert.equal(v2.stand?.active.mijnpsv, 5);
  for (const [pad, bytes] of opslag.inhoud) assert.ok(!/"[e-i]"/i.test(bytes.toString("latin1")), `${pad} bevat een SSO-id`);
});

test("een lezing die over middernacht loopt, telt vanaf de dag waarop hij begon", async () => {
  const opslag = geheugenOpslag();
  const mijnpsv = nepMijnpsv(
    [
      { sso: "x", laatsteLogin: "2026-11-30" },
      { sso: "y", laatsteLogin: "2026-12-01" },
    ],
    [],
    { perPagina: 1, paginasPerRun: 1 }
  );
  const lang: SeizoenDoelen[] = [{ ...DOELEN[0], start: "2026-11-30" }];
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv, nu: new Date("2026-11-30T22:55:00Z"), budgetMs: 60_000, doelen: lang });
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv, nu: new Date("2026-11-30T23:05:00Z"), budgetMs: 60_000, doelen: lang });
  const h = await leesHistorie(opslag, "2026-27");
  assert.equal(h?.mijnpsv.laatste, "2026-11-30");
  assert.deepEqual(h?.mijnpsv.maanden, ["2026-11", "2026-12"]);
});

test("een fout midden in een lezing: de volgende lezing begint weer bij het begin", async () => {
  const opslag = geheugenOpslag();
  const segment = [
    { sso: "x", laatsteLogin: "2026-11-01" },
    { sso: "y", laatsteLogin: "2026-11-02" },
  ];
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: nepMijnpsv(segment, [], { perPagina: 1, paginasPerRun: 1 }), nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.ok((await leesHistorie(opslag, "2026-27"))?.mijnpsv.bezig);

  const vanaf: (SegmentVoortgang | null)[] = [];
  const kapot: MijnpsvBron = {
    lees: async (_sinds, v) => {
      vanaf.push(v);
      throw new Error("BlueConic gaf 400 op /segments/x/profiles: cursor verlopen.");
    },
  };
  const v = await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: kapot, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.equal(vanaf[0]?.cursor, "c1", "eerst wordt de lezing voortgezet");
  assert.deepEqual(v.mijnpsv, { fout: "BlueConic gaf 400 op /segments/x/profiles: cursor verlopen." });
  assert.equal((await leesHistorie(opslag, "2026-27"))?.mijnpsv.bezig, undefined);

  const opnieuw: (SegmentVoortgang | null)[] = [];
  const goed = nepMijnpsv(segment);
  await fansRun({ opslag, maileon: nepMaileon(), mijnpsv: { lees: (s, v2) => (opnieuw.push(v2), goed.lees(s, v2)) }, nu: NU, budgetMs: 60_000, doelen: KORT });
  assert.deepEqual(opnieuw, [null]);
  assert.equal((await leesHistorie(opslag, "2026-27"))?.mijnpsv.laatste, "2026-11-02");
});

test("herstel: een stand met 0 MijnPSV-fans wordt weer onbekend, en MijnPSV begint opnieuw", async () => {
  const opslag = geheugenOpslag();
  // Zoals op 26 november: BlueConic gaf een lege lijst en dat telde als 0.
  const kapot = {
    ...legeHistorie("2026-27"),
    maileon: { tot: "2026-11-01", endpoint: "/reports/clicks/unique" },
    mijnpsv: { maanden: ["2026-11"], laatste: "2026-11-02" },
    dagen: [
      {
        datum: "2026-11-02",
        engaged: { maand: "2026-11", maileon: 3, mijnpsv: 0, overlap: 0, totaal: 3 },
        active: { maileon: 5, mijnpsv: 0, overlap: 0, totaal: 5 },
      },
    ],
  };
  await schrijfHistorie(opslag, kapot);
  const vragen: string[] = [];
  const v = await fansRun({
    opslag,
    maileon: nepMaileon(),
    mijnpsv: nepMijnpsv([{ sso: "x", laatsteLogin: "2026-11-01" }], vragen),
    nu: NU,
    budgetMs: 60_000,
    doelen: KORT,
  });
  assert.deepEqual(vragen, ["2026-10-30"], "opnieuw vanaf het begin van het seizoen");
  assert.equal(v.stand?.active.mijnpsv, 1);
  assert.equal(maakOverzicht({ seizoen: KORT[0], handmatig: { engaged: [], active: [] }, historie: kapot, vandaag: "2026-11-02", mijnpsvGekoppeld: true }).punten.length, 0);
});

test("buiten een seizoen met doelen stopt de run met uitleg", async () => {
  await assert.rejects(
    fansRun({ opslag: geheugenOpslag(), maileon: nepMaileon(), mijnpsv: null, nu: new Date("2027-07-02T10:00:00Z"), budgetMs: 1, doelen: KORT }),
    /geen doelen/
  );
});
