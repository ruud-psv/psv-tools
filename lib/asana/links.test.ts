import { test } from "node:test";
import assert from "node:assert/strict";

import { briefNaarMail, type Punt } from "./brief";
import { FANCLUB_MM, LOSSE_STOELTJES_BORD } from "./brief.fixtures";
import { doelVan, vervangKliktellers } from "./links";
import { mailUitOpzet } from "./mail";

const KLIKTELLER = "https://newsletter.psv.nl/i/-0d2roVE2QANeB4XYocQbtLeokOFMqXd";

/** Maileon nagebootst: per adres een antwoord, of een storing. */
function nepMaileon(antwoorden: Record<string, { status: number; location?: string } | "storing">) {
  const gevraagd: string[] = [];
  const doeFetch = (async (url: string | URL | Request) => {
    const adres = String(url);
    gevraagd.push(adres);
    const a = antwoorden[adres];
    if (!a || a === "storing") throw new Error("fetch failed");
    return new Response(null, { status: a.status, headers: a.location ? { location: a.location } : {} });
  }) as typeof fetch;
  return { doeFetch, gevraagd };
}

const kaartverkoop = <T extends { notes: string }>(taak: T): T => ({ ...taak, notes: `Template: PSV Kaartverkoop\n${taak.notes}` });
const letOp = (punten: Punt[]) => punten.filter((p) => p.soort === "let-op").map((p) => p.tekst).join("\n");

test("doelVan: klikteller, voorbeeld of onbekend; de UTM van de oude mail gaat eraf", async () => {
  const { doeFetch } = nepMaileon({
    [KLIKTELLER]: { status: 301, location: "https://ticketshop.psv.nl/nl-NL/categories/PSV-1?utm_source=maileon&utm_campaign=oud&taal=nl" },
    "https://newsletter.psv.nl/i/voorbeeld": { status: 200 },
    "https://newsletter.psv.nl/i/kapot": "storing",
  });
  assert.deepEqual(await doelVan(KLIKTELLER, doeFetch), { soort: "adres", url: "https://ticketshop.psv.nl/nl-NL/categories/PSV-1?taal=nl" });
  assert.deepEqual(await doelVan("https://newsletter.psv.nl/i/voorbeeld", doeFetch), { soort: "voorbeeld" });
  assert.deepEqual(await doelVan("https://newsletter.psv.nl/i/kapot", doeFetch), { soort: "onbekend" });
});

test("vervangKliktellers: de knop krijgt het echte adres, met een 'let op'", async () => {
  const u = briefNaarMail(kaartverkoop(LOSSE_STOELTJES_BORD), { test: true });
  const { doeFetch, gevraagd } = nepMaileon({ [KLIKTELLER]: { status: 301, location: "https://ticketshop.psv.nl/nl-NL/categories/PSV-1" } });
  await vervangKliktellers({ opzet: u.opzet, punten: u.punten, ctaLink: u.ctaLink, doeFetch });
  assert.deepEqual(gevraagd, [KLIKTELLER]);
  assert.equal(u.opzet!.blocks[0].ctaUrl, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.match(letOp(u.punten), /Link uit een eerdere Maileon-mail vervangen door het adres waar hij heen gaat/);
  assert.doesNotMatch(mailUitOpzet(u.opzet!).html, /newsletter\.psv\.nl\/i\//);
});

test("vervangKliktellers: Maileon onbereikbaar, dan de link achter Link / URL CTA", async () => {
  const u = briefNaarMail(kaartverkoop(LOSSE_STOELTJES_BORD), { test: true });
  const { doeFetch } = nepMaileon({ [KLIKTELLER]: "storing" });
  await vervangKliktellers({ opzet: u.opzet, punten: u.punten, ctaLink: u.ctaLink, doeFetch });
  assert.equal(u.opzet!.blocks[0].ctaUrl, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.match(letOp(u.punten), /niet na te gaan, dus de link achter "Link \/ URL CTA" staat erin/);
});

test("vervangKliktellers: ook in een link in de tekst; zonder kliktellers geen verzoek", async () => {
  const u = briefNaarMail(kaartverkoop(FANCLUB_MM), { test: true });
  u.opzet!.blocks[0].content += ` Zie <a href="${KLIKTELLER}">de voorwaarden</a>.`;
  const { doeFetch } = nepMaileon({ [KLIKTELLER]: { status: 302, location: "https://www.psv.nl/voorwaarden" } });
  await vervangKliktellers({ opzet: u.opzet, punten: u.punten, ctaLink: u.ctaLink, doeFetch });
  assert.match(u.opzet!.blocks[0].content, /<a href="https:\/\/www\.psv\.nl\/voorwaarden">de voorwaarden<\/a>/);

  const schoon = briefNaarMail(kaartverkoop(FANCLUB_MM), { test: true });
  const leeg = nepMaileon({});
  await vervangKliktellers({ opzet: schoon.opzet, punten: schoon.punten, ctaLink: schoon.ctaLink, doeFetch: leeg.doeFetch });
  assert.deepEqual(leeg.gevraagd, []);
});
