import { test } from "node:test";
import assert from "node:assert/strict";

import { analyseer } from "./analyse";
import { laadAnalyseInvoer } from "./laden";
import { enqueteMaileon } from "./maileon";
import { draaiRun, isVerlopen, legeJob, startJob, voortgang, wisRuweData, type JobStaat, type MailingsBestand } from "./ophalen";
import { PADEN, geheugenOpslag } from "./opslag";
import { leesTrackingCsv } from "./tracking";
import { STANDAARD_INSTELLINGEN, type EnqueteMailing } from "./types";

/**
 * De ophaaljob tegen een nep-Maileon: meerdere pagina's per rapport, een 429
 * halverwege, en een tijdsbudget dat te kort is om alles in één run te doen.
 */

interface NepMailing {
  ontvangers: number[];
  klikkers: number[];
  afmelders: number[];
}

const NEP: Record<number, NepMailing> = {
  11: {
    ontvangers: Array.from({ length: 2500 }, (_, i) => 1000 + i),
    klikkers: Array.from({ length: 300 }, (_, i) => 1000 + i * 7),
    afmelders: [1003, 1004],
  },
  12: {
    ontvangers: Array.from({ length: 1200 }, (_, i) => 1500 + i),
    klikkers: Array.from({ length: 100 }, (_, i) => 1500 + i * 3),
    afmelders: [2600],
  },
};
const ALLE_AFMELDERS = [1003, 1004, 2600, 9999];

function nepMaileon(opties: { klok: { tijd: number }; fout404?: boolean }) {
  const aanroepen: string[] = [];
  let eerste429 = true;
  const doeFetch = (async (url: URL) => {
    opties.klok.tijd += 1000;
    const p = url.searchParams;
    const pad = url.pathname.replace("/1.0", "");
    aanroepen.push(`${pad}?${p.toString()}`);
    const mailing = NEP[Number(p.get("mailing_id"))];
    const pagina = Number(p.get("page_index") ?? 1);
    const grootte = Number(p.get("page_size") ?? 1000);
    const lijst = (ids: number[], tag: string, regel: (id: number) => string) => {
      const deel = ids.slice((pagina - 1) * grootte, pagina * grootte);
      return new Response(`<?xml version="1.0"?><${tag}s>${deel.map(regel).join("")}</${tag}s>`, {
        status: 200,
        headers: { "X-Pages": String(Math.max(1, Math.ceil(ids.length / grootte))), "X-Items": String(ids.length) },
      });
    };
    if (opties.fout404 && pad === "/reports/clicks/unique") return new Response("<error><message>Not found</message></error>", { status: 404 });
    if (pad === "/reports/recipients" && p.get("mailing_id") === "11" && pagina === 2 && eerste429) {
      eerste429 = false;
      return new Response("", { status: 429, headers: { "Retry-After": "1" } });
    }
    switch (pad) {
      case "/reports/recipients":
        // Eén regel zonder ID (anoniem) en één dubbele, zoals Maileon dat kan geven.
        return lijst([...mailing.ontvangers, -1, mailing.ontvangers[0]], "recipient", (id) =>
          id < 0
            ? `<recipient><timestamp>2025-02-01 10:00:00.0</timestamp><contact anonymous="true"><email>x@example.com</email></contact></recipient>`
            : `<recipient><timestamp>2025-02-01 10:00:${String(id % 60).padStart(2, "0")}.0</timestamp><contact><id>${id}</id><email>p${id}@example.com</email></contact><mailing_id>${p.get("mailing_id")}</mailing_id></recipient>`
        );
      case "/reports/clicks/unique":
        assert.equal(p.get("exclude_anonymous_clicks"), "true");
        return lijst(mailing.klikkers, "unique_click", (id) => `<unique_click><contact><id>${id}</id></contact><count>1</count></unique_click>`);
      case "/reports/unsubscriptions":
        if (p.has("from_date")) {
          assert.equal(p.get("from_date"), String(Date.UTC(2024, 6, 1)));
          return lijst(ALLE_AFMELDERS, "unsubscription", (id) => `<unsubscription><timestamp>2025-02-02 10:00:00</timestamp><contact><id>${id}</id></contact></unsubscription>`);
        }
        return lijst(mailing.afmelders, "unsubscription", (id) => `<unsubscription><contact><id>${id}</id></contact></unsubscription>`);
      case "/reports/recipients/count":
        return new Response(`<count>${mailing.ontvangers.length + 1}</count>`);
      case "/reports/clicks/unique/count":
        assert.equal(p.get("exclude_anonymous_clicks"), "false");
        return new Response(`<count>${mailing.klikkers.length + 5}</count>`);
      default:
        throw new Error(`onverwacht ${pad}`);
    }
  }) as unknown as typeof fetch;
  return { aanroepen, doeFetch };
}

function mailing(id: number, include = true): EnqueteMailing {
  return {
    mailingId: id,
    scheduleTime: "2025-02-01 10:00:00",
    datumOnbekend: false,
    type: "regular",
    state: "done",
    name: `Enquête ${id}`,
    subject: "Doe mee",
    matchName: true,
    matchSubject: false,
    recipients: null,
    include,
  };
}

const bestand = (mailings: EnqueteMailing[]): MailingsBestand => ({
  zoek: { startDatum: "2024-07-01", eindDatum: null, trefwoorden: ["enquete"] },
  gezochtOp: "2025-03-01T00:00:00.000Z",
  verstuurd: 10,
  meldingen: [],
  mailings,
});

async function draaiTotKlaar(opslag: ReturnType<typeof geheugenOpslag>, klok: { tijd: number }, maileon = nepMaileon({ klok })) {
  let runs = 0;
  for (; runs < 50; runs++) {
    const api = enqueteMaileon("k", { doeFetch: maileon.doeFetch, nu: () => klok.tijd, slaap: async (ms) => void (klok.tijd += ms) });
    const uit = await draaiRun({ api, opslag, runId: `run-${runs}`, budgetMs: 12_000, nu: () => klok.tijd, gelijktijdig: 2, paginasPerDeel: 2 });
    if (!uit.meerWerk) return { runs: runs + 1, uit, maileon };
  }
  throw new Error("job werd niet klaar");
}

test("job: hervatbaar over meerdere runs, met 429-backoff, en daarna te analyseren", async () => {
  const opslag = geheugenOpslag();
  const klok = { tijd: Date.UTC(2025, 2, 1) };
  const b = bestand([mailing(11), mailing(12), mailing(13, false)]);
  await opslag.schrijfJson(PADEN.job, startJob(legeJob(), b, new Date(klok.tijd)));

  const { runs, uit, maileon } = await draaiTotKlaar(opslag, klok);
  assert.equal(uit.status, "klaar");
  assert.ok(runs > 1, `verwacht meerdere runs, kreeg ${runs}`);

  const staat = (await opslag.leesJson<JobStaat>(PADEN.job))!;
  assert.equal(staat.status, "klaar");
  assert.equal(staat.lease, null);
  assert.deepEqual(Object.keys(staat.klaar).sort(), ["11", "12"]);
  assert.equal(staat.teVeel, 1);
  assert.equal(staat.afmeldingenTotaal?.aantal, 4);
  assert.deepEqual(staat.klaar["11"], {
    ...staat.klaar["11"],
    recipientsApiCount: 2501,
    uniqueClickersAll: 305,
    recipientsWithId: 2500,
    recipientsAnonymousFlag: 1,
    recipientsWithoutId: 1,
    clickersWithId: 300,
    clickersWithoutId: 0,
    unsubsWithId: 2,
  });
  // Delen opgeruimd, alleen de samengevoegde bestanden blijven; geen e-mailadressen in de opslag.
  const paden = [...opslag.bestanden.keys()].sort();
  assert.deepEqual(paden, [PADEN.afmeldingenTotaal, PADEN.job, PADEN.mailing(11), PADEN.mailing(12)].sort());
  assert.ok(![...opslag.bestanden.values()].some((v) => v.includes("@")));
  // Elke ontvangerspagina is maar één keer gelukt opgehaald.
  const pagina2 = maileon.aanroepen.filter((a) => a.startsWith("/reports/recipients?mailing_id=11&page_index=2"));
  assert.equal(pagina2.length, 2);

  const invoer = await laadAnalyseInvoer(opslag, b, staat);
  assert.equal(invoer.data.length, 2);
  assert.deepEqual(Array.from(invoer.data[0].contacts), NEP[11].ontvangers);
  assert.deepEqual(Array.from(invoer.data[1].clicks), NEP[12].klikkers);
  assert.deepEqual(Array.from(invoer.unsubsAll), ALLE_AFMELDERS);
  assert.equal(invoer.mailings.length, 2);

  const r = analyseer(invoer, STANDAARD_INSTELLINGEN);
  assert.equal(r.populatie.mailingsMetData, 2);
  assert.equal(r.populatie.afmeldersUitgesloten, 3);
  assert.ok(r.dekking.ratio! > 0.9);
  assert.ok(!JSON.stringify(r).includes("1003"));

  // Opnieuw starten slaat de afgeronde mailings over.
  const opnieuw = startJob(staat, b, new Date(klok.tijd));
  assert.equal(opnieuw.status, "klaar");
});

test("job: een nieuw aangevinkte mailing wordt erbij opgehaald, de rest niet opnieuw", async () => {
  const opslag = geheugenOpslag();
  const klok = { tijd: Date.UTC(2025, 2, 1) };
  await opslag.schrijfJson(PADEN.job, startJob(legeJob(), bestand([mailing(12)]), new Date(klok.tijd)));
  await draaiTotKlaar(opslag, klok);
  const eerst = (await opslag.leesJson<JobStaat>(PADEN.job))!;
  await opslag.schrijfJson(PADEN.job, startJob(eerst, bestand([mailing(11), mailing(12)]), new Date(klok.tijd)));
  const { maileon } = await draaiTotKlaar(opslag, klok);
  assert.ok(maileon.aanroepen.every((a) => !a.includes("mailing_id=12")));
  assert.ok(maileon.aanroepen.every((a) => !a.includes("from_date")));
  const staat = (await opslag.leesJson<JobStaat>(PADEN.job))!;
  assert.deepEqual(Object.keys(staat.klaar).sort(), ["11", "12"]);
});

test("job: stop, bezet en fout", async () => {
  const opslag = geheugenOpslag();
  const klok = { tijd: Date.UTC(2025, 2, 1) };
  const b = bestand([mailing(11)]);
  const api = () => enqueteMaileon("k", { doeFetch: nepMaileon({ klok }).doeFetch, nu: () => klok.tijd, slaap: async () => {} });

  await opslag.schrijfJson(PADEN.job, { ...startJob(legeJob(), b, new Date(klok.tijd)), lease: { id: "ander", tot: klok.tijd + 60_000 } });
  assert.equal((await draaiRun({ api: api(), opslag, runId: "ik", budgetMs: 30_000, nu: () => klok.tijd })).status, "bezet");

  await opslag.schrijfJson(PADEN.job, startJob(legeJob(), b, new Date(klok.tijd)));
  await opslag.schrijfJson(PADEN.stop, { gestopt: true });
  const gestopt = await draaiRun({ api: api(), opslag, runId: "ik", budgetMs: 30_000, nu: () => klok.tijd, stopElkeMs: 0 });
  assert.deepEqual(gestopt, { status: "gestopt", meerWerk: false });

  await opslag.schrijfJson(PADEN.stop, { gestopt: false });
  await opslag.schrijfJson(PADEN.job, startJob(legeJob(), b, new Date(klok.tijd)));
  const fout = await draaiRun({
    api: enqueteMaileon("k", { doeFetch: nepMaileon({ klok, fout404: true }).doeFetch, nu: () => klok.tijd, slaap: async () => {} }),
    opslag,
    runId: "ik",
    budgetMs: 300_000,
    nu: () => klok.tijd,
  });
  assert.equal(fout.status, "fout");
  const staat = (await opslag.leesJson<JobStaat>(PADEN.job))!;
  assert.match(staat.fout!, /404/);
  assert.equal(staat.lease, null);
  // De ontvangers waren al binnen; hervatten begint bij de klikken.
  assert.equal(staat.cursor?.fase, "klikken");
});

test("voortgang: mailing x van y, pagina p van P, en vastgelopen zonder teken van leven", () => {
  const staat: JobStaat = {
    ...legeJob(),
    status: "bezig",
    wachtrij: [1, 2, 3],
    klaar: { "1": {} as never },
    cursor: { doel: 2, fase: "ontvangers", pagina: 8, paginas: 40, telling: { regels: 0, metId: 0, zonderId: 0, anoniem: 0, delen: 0 }, klaar: {} },
    bijgewerkt: new Date(Date.UTC(2025, 0, 1, 12, 0)).toISOString(),
  };
  const v = voortgang(staat, Date.UTC(2025, 0, 1, 12, 1));
  assert.deepEqual(v.huidig, { nummer: 2, doel: 2, fase: "ontvangers", pagina: 7, paginas: 40 });
  assert.equal(v.mailingsKlaar, 1);
  assert.equal(v.vastgelopen, false);
  assert.equal(voortgang(staat, Date.UTC(2025, 0, 1, 12, 30)).vastgelopen, true);
});

test("ruwe data: wissen en bewaartermijn van 30 dagen", async () => {
  const opslag = geheugenOpslag();
  await opslag.schrijfGz(PADEN.mailing(1), { v: 1 });
  await opslag.schrijfGz(PADEN.deel(2, "ontvangers", 0), { ids: [] });
  await opslag.schrijfJson(PADEN.resultaat, { headline: "blijft" });
  const staat = { ...legeJob(), klaar: { "1": {} as never }, ruwVanaf: "2025-01-01T00:00:00.000Z", wachtrij: [1] };
  assert.equal(isVerlopen(staat, Date.UTC(2025, 0, 30)), false);
  assert.equal(isVerlopen(staat, Date.UTC(2025, 1, 1)), true);
  const { staat: nieuw, bestanden } = await wisRuweData(opslag, staat);
  assert.equal(bestanden, 2);
  assert.deepEqual(nieuw.klaar, {});
  assert.equal(nieuw.ruwVanaf, null);
  assert.ok(opslag.bestanden.has(PADEN.resultaat));
  assert.ok(![...opslag.bestanden.keys()].some((p) => p.includes("/ruw/")));
});

test("tracking-CSV: kolom contact_id, puntkomma of komma, met of zonder kop", () => {
  assert.deepEqual(leesTrackingCsv("﻿email;contact_id\nx@y.nl;12\nz@y.nl;7\n;\n"), { ids: [7, 12], overgeslagen: 1, kolom: "contact_id" });
  assert.deepEqual(leesTrackingCsv("contact_id\n5\n5\n6"), { ids: [5, 6], overgeslagen: 0, kolom: "contact_id" });
  assert.deepEqual(leesTrackingCsv("3\n1\n2"), { ids: [1, 2, 3], overgeslagen: 0, kolom: "eerste kolom" });
  assert.deepEqual(leesTrackingCsv('"Contact ID","naam"\n"44","a"'), { ids: [44], overgeslagen: 0, kolom: "Contact ID" });
});
