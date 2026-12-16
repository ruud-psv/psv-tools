import { test } from "node:test";
import assert from "node:assert/strict";

import { leesVoorstel, leesVoorstelInvoer, voorstelSchema, voorstelVraag, type VoorstelInvoer } from "./voorstel";

const INVOER: VoorstelInvoer = {
  omschrijving: "De losse kaartverkoop voor PSV - Ajax start maandag.",
  exploitaties: ["TICKETING", "MKT", "MERCH"],
  optIns: [
    { naam: "Ticketing", omschrijving: "PSV Kaartverkoop" },
    { naam: "FANstore", omschrijving: "" },
  ],
  templates: ["TEMPLATE - Kaartverkoop", "TEMPLATE - FANstore"],
};

test("leesVoorstelInvoer: een omschrijving is nodig, lijsten zonder dubbele en met grenzen", () => {
  assert.deepEqual(leesVoorstelInvoer({ omschrijving: "kort", exploitaties: ["MKT"] }), { fout: "Vertel eerst in een paar zinnen waar de mail over gaat." });
  assert.deepEqual(leesVoorstelInvoer({ omschrijving: INVOER.omschrijving, exploitaties: [] }), { fout: "Er zijn geen exploitaties om uit te kiezen." });
  const invoer = leesVoorstelInvoer({ ...INVOER, exploitaties: ["MKT", " MKT ", 3, "TICKETING"], optIns: [{ naam: "Ticketing" }, { naam: "Ticketing" }, {}] });
  assert.ok(!("fout" in invoer));
  assert.deepEqual(invoer.exploitaties, ["MKT", "TICKETING"]);
  assert.deepEqual(invoer.optIns, [{ naam: "Ticketing", omschrijving: "" }]);
});

test("het schema laat alleen waarden uit de lijsten toe, en leeg als niets past", () => {
  const schema = voorstelSchema(INVOER) as { properties: Record<string, { enum?: string[]; items?: { enum: string[] } }>; additionalProperties: boolean };
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.exploitaties.items?.enum, INVOER.exploitaties);
  assert.deepEqual(schema.properties.optIn.enum, ["Ticketing", "FANstore", ""]);
  assert.deepEqual(schema.properties.template.enum, [...INVOER.templates, ""]);
  // Zonder opt-ins uit Maileon: geen voorstel voor de opt-in.
  const zonder = voorstelSchema({ ...INVOER, optIns: [] }) as { properties: Record<string, { enum?: string[] }> };
  assert.deepEqual(zonder.properties.optIn.enum, [""]);
  assert.match(voorstelVraag(INVOER), /<omschrijving>\nDe losse kaartverkoop/);
  assert.match(voorstelVraag(INVOER), /- Ticketing: PSV Kaartverkoop\n- FANstore\n/);
});

test("leesVoorstel: alleen bekende waarden, hooguit drie exploitaties, geen streep in de naam", () => {
  const v = leesVoorstel(
    { titel: "Kaartverkoop | PSV - Ajax", exploitaties: ["TICKETING", "ONBEKEND", "TICKETING", "MKT", "MERCH"], optIn: "Bestaat niet", template: "TEMPLATE - Kaartverkoop", uitleg: " Het gaat om tickets. " },
    { ...INVOER, exploitaties: [...INVOER.exploitaties, "PSV1"] }
  );
  assert.deepEqual(v, {
    titel: "Kaartverkoop - PSV - Ajax",
    exploitaties: ["TICKETING", "MKT", "MERCH"],
    optIn: "",
    templateNaam: "TEMPLATE - Kaartverkoop",
    uitleg: "Het gaat om tickets.",
  });
  assert.equal(leesVoorstel(null, INVOER), null);
});
