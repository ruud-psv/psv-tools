import { test } from "node:test";
import assert from "node:assert/strict";

import { TEMPLATES, briefNaarMail, kiesTemplate } from "./brief";
import { builderPunten, mailUitOpzet } from "./mail";
import { TESTTAKEN } from "./testtaken";

test("er is een testtaak voor elk template", () => {
  assert.deepEqual(TESTTAKEN.map((t) => t.template).sort(), Object.keys(TEMPLATES).sort());
});

for (const taak of TESTTAKEN) {
  test(`testtaak ${taak.template}: concept zonder punten onder "nodig"`, () => {
    const uitkomst = briefNaarMail(taak, { test: true, vandaag: "2026-12-03", uniek: "12345" });
    assert.ok(uitkomst.opzet, "geen opzet");
    assert.equal(uitkomst.opzet.template, taak.template);

    const mail = mailUitOpzet(uitkomst.opzet);
    const punten = [...uitkomst.punten, ...builderPunten(mail.problemen)];
    const nodig = punten.filter((p) => p.soort === "nodig").map((p) => p.tekst);
    assert.deepEqual(nodig, [], nodig.join(" | "));

    // De naam: TEST, het unieke stuk en het template, binnen 64 tekens.
    assert.ok(uitkomst.opzet.mailNaam.startsWith(`TEST 12345 ${TEMPLATES[taak.template].label} - `), uitkomst.opzet.mailNaam);
    assert.ok(uitkomst.opzet.mailNaam.length <= 64, uitkomst.opzet.mailNaam);

    // De copy en de link staan in de HTML voor Maileon.
    const copyRegel = taak.notes.split("\nCopy\n")[1].split("\n").map((r) => r.trim()).find((r) => r.length > 40 && !/^button/i.test(r))!;
    assert.ok(mail.html.includes(copyRegel.slice(0, 30)), `copy ontbreekt: ${copyRegel.slice(0, 30)}`);
    assert.match(mail.html, /\[\[LINK\|https:\/\/[^\]]+\]\]/);
  });
}

test("kiesTemplate: uit de taaknaam en de exploitatie, zonder regel Template:", () => {
  const kies = (naam: string, exploitatie = "MKT") => kiesTemplate({ naam, notes: `Exploitatie: ${exploitatie}` })?.template;
  assert.equal(kies("MKT | Pre-match | PSV - AZ"), "prematch");
  assert.equal(kies("MKT | Pre-match | PSV Vrouwen - Ajax"), "prematchvrouwen");
  assert.equal(kies("MKT | Pre-match | Ajax uit", "MKT, VROUWEN"), "prematchvrouwen");
  assert.equal(kies("MKT | Enquête wedstrijdbeleving"), "enquete");
  assert.equal(kies("FANCLUB | Phoxy Stadionrondleiding | E-mail"), "phoxy");
  assert.equal(kies("FANCLUB | FC PSV O12 | Winactie"), "fcpsvo12");
  assert.equal(kies("FANCLUB | FC PSV O16 | Winactie"), "fcpsvo16");
  assert.equal(kies("MKT | Nieuw op PSV Play"), "psvplay");
  assert.equal(kies("MKT | Real Madrid - PSV", "MKT, TICKETING"), "kaartverkoop");
  assert.equal(kies("MKT | Coen Dillen | Black Friday '26 | E-mail", "MKT, MERCH"), "fanstore");
  assert.equal(kies("Netwerkavond", "N.BUSINESS"), "business");
  assert.equal(kies("Partnerupdate", "PARTNER"), "partnerships");
  assert.equal(kies("Voorjaarsvakantie", "SOCCERSCHOOL"), "soccerschool");
  assert.equal(kies("Kidstour carnaval", "MKT"), "tours");
  assert.equal(kies("Iets anders", "MKT"), undefined);
});

test("kiesTemplate: een regel Template: gaat voor alles", () => {
  const keuze = kiesTemplate({ naam: "MKT | Pre-match | PSV - AZ", notes: "Exploitatie: MKT, TICKETING | Template: FANstore" });
  assert.equal(keuze?.template, "fanstore");
  assert.equal(kiesTemplate({ naam: "x", notes: "Template: onzin" }), null);
});
