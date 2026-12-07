import { test } from "node:test";
import assert from "node:assert/strict";

import { generateEmailHTML, makeInitialState, type Template } from "./html";

const TEMPLATES: Template[] = [
  "business",
  "enquete",
  "fanstore",
  "fcpsvo12",
  "fcpsvo16",
  "kaartverkoop",
  "partnerships",
  "phoxy",
  "prematch",
  "prematchvrouwen",
  "psvplay",
  "soccerschool",
  "tours",
];

// Het onderwerp van de UCL-mail had een &; met " of < breekt het attribuut helemaal.
const ONDERWERP = 'Extra tickets tegen Atlético Madrid & "VfB" <Stuttgart>';
const VEILIG = 'alt="Extra tickets tegen Atlético Madrid &amp; &quot;VfB&quot; &lt;Stuttgart&gt;"';

for (const template of TEMPLATES) {
  test(`${template}: alt-tekst van de header wordt geëscapet`, () => {
    const basis = makeInitialState(template);
    // Pre-match heeft standaard geen headerbeeld, en zonder beeld geen alt-tekst.
    const state = { ...basis, heroAlt: ONDERWERP, heroPreviewUrl: basis.heroPreviewUrl || "https://psveindhoven.b-cdn.net/header.png" };
    for (const forExport of [false, true]) {
      const html = generateEmailHTML(state, forExport);
      assert.ok(html.includes(VEILIG), `${forExport ? "export" : "voorbeeld"} bevat de veilige alt-tekst`);
      assert.ok(!html.includes('Madrid & "VfB"'), `${forExport ? "export" : "voorbeeld"} bevat geen ruwe alt-tekst`);
    }
  });
}
