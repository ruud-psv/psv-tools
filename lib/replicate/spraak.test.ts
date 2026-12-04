import { test } from "node:test";
import assert from "node:assert/strict";

import { transcriptie } from "./spraak";

test("transcriptie: string, gestreamde stukjes of een object met tekst", () => {
  assert.equal(transcriptie("  Hoeveel stoelen?\n"), "Hoeveel stoelen?");
  assert.equal(transcriptie(["Hoeveel ", "stoelen", "?"]), "Hoeveel stoelen?");
  assert.equal(transcriptie({ text: "Hallo" }), "Hallo");
  assert.equal(transcriptie({ transcription: "Hallo" }), "Hallo");
  assert.equal(transcriptie(null), "");
  assert.equal(transcriptie([1, 2]), "");
});
