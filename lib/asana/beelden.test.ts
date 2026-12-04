import { test } from "node:test";
import assert from "node:assert/strict";

import { HEADER_LINK_PUNT, beeldenSleutel, plekVoorBijlage, zetBeelden } from "./beelden";
import { briefNaarMail, type Punt } from "./brief";
import type { AsanaApi, AsanaBijlage } from "./client";
import { mailUitOpzet } from "./mail";
import { REAL_MADRID } from "./brief.fixtures";
import { TESTTAKEN } from "./testtaken";

test("plekVoorBijlage: naamgeving header / blok-N / video-N", () => {
  assert.deepEqual(plekVoorBijlage("header.jpg"), { soort: "header" });
  assert.deepEqual(plekVoorBijlage("HEADER - Black Friday.PNG"), { soort: "header" });
  assert.deepEqual(plekVoorBijlage("blok-2.jpg"), { soort: "blok", n: 2 });
  assert.deepEqual(plekVoorBijlage("Blok 3 vooruitblik.webp"), { soort: "blok", n: 3 });
  assert.deepEqual(plekVoorBijlage("video_1.gif"), { soort: "video", n: 1 });
  assert.equal(plekVoorBijlage("headerbeeld.jpg"), null);
  assert.equal(plekVoorBijlage("blok-0.jpg"), null);
  assert.equal(plekVoorBijlage("5312 Ticketing UCL - MAILING 01.jpg"), null);
});

test("beeldenSleutel: alleen afbeeldingen, vaste volgorde", () => {
  const a: AsanaBijlage = { gid: "2", naam: "header.jpg", isAfbeelding: true, host: "asana" };
  const b: AsanaBijlage = { gid: "1", naam: "blok-1.jpg", isAfbeelding: true, host: "asana" };
  const pdf: AsanaBijlage = { gid: "3", naam: "doelgroep.xlsx", isAfbeelding: false, host: "asana" };
  assert.equal(beeldenSleutel([a, b, pdf]), beeldenSleutel([b, a]));
  assert.equal(beeldenSleutel([pdf]), "");
});

function nep() {
  const uploads: { pad: string; type: string }[] = [];
  const asana = {
    async downloadBijlage(gid: string) {
      if (gid === "kapot") throw new Error("De bijlage is groter dan 8 MB.");
      return { data: new ArrayBuffer(4), contentType: "image/png" };
    },
  } as unknown as AsanaApi;
  const opslag = {
    async upload(pad: string, _data: ArrayBuffer, type: string) {
      uploads.push({ pad, type });
      return `https://cdn.test/${pad}`;
    },
  };
  return { asana, opslag, uploads };
}

const beeld = (gid: string, naam: string, host = "asana"): AsanaBijlage => ({ gid, naam, isAfbeelding: true, host });
const letOp = (punten: Punt[]) => punten.filter((p) => p.soort === "let-op").map((p) => p.tekst).join("\n");

test("zetBeelden: header en blokken bij Pre-match, op Bunny en in de mail", async () => {
  const taak = TESTTAKEN.find((t) => t.template === "prematch")!;
  const u = briefNaarMail(taak, { test: true });
  const { asana, opslag, uploads } = nep();
  await zetBeelden({
    asana,
    opslag,
    taakGid: "42",
    bijlagen: [beeld("1", "header.jpg"), beeld("2", "blok-1.jpg"), beeld("3", "blok-3.png")],
    opzet: u.opzet,
    punten: u.punten,
  });
  assert.deepEqual(uploads.map((x) => x.pad), ["mail-builder/asana/42/1-header.jpg", "mail-builder/asana/42/2-blok-1.jpg", "mail-builder/asana/42/3-blok-3.png"]);
  assert.equal(u.opzet!.heroPreviewUrl, "https://cdn.test/mail-builder/asana/42/1-header.jpg");
  assert.equal(u.opzet!.prematchBlocks![0].imageUrl, "https://cdn.test/mail-builder/asana/42/2-blok-1.jpg");
  assert.equal(u.opzet!.prematchBlocks![1].imageUrl, "");
  assert.equal(u.opzet!.prematchBlocks![2].imageUrl, "https://cdn.test/mail-builder/asana/42/3-blok-3.png");

  const mail = mailUitOpzet(u.opzet!);
  // De Bunny-links blijven zo in de export voor Maileon staan.
  assert.match(mail.html, /src="https:\/\/cdn\.test\/mail-builder\/asana\/42\/1-header\.jpg"/);
  assert.match(mail.html, /src="https:\/\/cdn\.test\/mail-builder\/asana\/42\/2-blok-1\.jpg"/);
  // Alleen blok 2 mist nog een beeld.
  assert.deepEqual(mail.problemen.filter((p) => /afbeelding ontbreekt/.test(p)), ["Blok 2 (content): afbeelding ontbreekt"]);
});

test("zetBeelden: video-beelden bij PSV Play vervangen die van de items", async () => {
  const taak = TESTTAKEN.find((t) => t.template === "psvplay")!;
  const u = briefNaarMail(taak, { test: true });
  const { asana, opslag } = nep();
  await zetBeelden({ asana, opslag, taakGid: "9", bijlagen: [beeld("5", "video-2.jpg")], opzet: u.opzet, punten: u.punten });
  const mail = mailUitOpzet(u.opzet!);
  assert.equal(mail.state.psvplayItems.length, 3);
  assert.equal(mail.state.psvplayItems[1].imagePreviewUrl, "https://cdn.test/mail-builder/asana/9/5-video-2.jpg");
  assert.notEqual(mail.state.psvplayItems[0].imagePreviewUrl, "");
});

test("zetBeelden: wat niet past of niet lukt, wordt een 'let op'", async () => {
  const taak = TESTTAKEN.find((t) => t.template === "kaartverkoop")!;
  const u = briefNaarMail(taak, { test: true });
  const { asana, opslag, uploads } = nep();
  await zetBeelden({
    asana,
    opslag,
    taakGid: "1",
    bijlagen: [
      beeld("1", "5312 MAILING 01.jpg"),
      beeld("2", "blok-1.jpg"),
      beeld("3", "video-1.jpg"),
      beeld("4", "header.jpg", "gdrive"),
      beeld("kapot", "header.png"),
    ],
    opzet: u.opzet,
    punten: u.punten,
  });
  const tekst = letOp(u.punten);
  assert.match(tekst, /"5312 MAILING 01\.jpg" past niet in de naamgeving/);
  assert.match(tekst, /alleen bij Pre-match/);
  assert.match(tekst, /alleen bij PSV Play/);
  assert.match(tekst, /staat niet in Asana zelf \(maar in gdrive\)/);
  assert.match(tekst, /"header\.png" kon niet worden geplaatst: De bijlage is groter dan 8 MB/);
  assert.match(tekst, /Geen header als bijlage/);
  assert.equal(uploads.length, 0);
  assert.equal(u.opzet!.heroPreviewUrl, undefined);
});

test("zetBeelden: zonder Bunny geen upload, wel een 'let op'", async () => {
  const taak = TESTTAKEN.find((t) => t.template === "kaartverkoop")!;
  const u = briefNaarMail(taak, { test: true });
  const { asana } = nep();
  await zetBeelden({ asana, opslag: null, taakGid: "1", bijlagen: [beeld("1", "header.jpg")], opzet: u.opzet, punten: u.punten });
  assert.match(letOp(u.punten), /Bunny is niet ingesteld/);
});

test("zetBeelden: een header als bijlage haalt de melding over de header-link weg", async () => {
  const u = briefNaarMail(REAL_MADRID, { test: true });
  assert.ok(u.punten.some((p) => p.tekst === HEADER_LINK_PUNT));
  const { asana, opslag } = nep();
  await zetBeelden({ asana, opslag, taakGid: "1", bijlagen: [beeld("1", "header.jpg")], opzet: u.opzet, punten: u.punten });
  assert.ok(!u.punten.some((p) => p.tekst === HEADER_LINK_PUNT));
  assert.doesNotMatch(letOp(u.punten), /Geen header/);
});

test("zetBeelden: zonder mail (geen opzet) geen upload", async () => {
  const { asana, opslag, uploads } = nep();
  const punten: Punt[] = [];
  await zetBeelden({ asana, opslag, taakGid: "1", bijlagen: [beeld("1", "header.jpg")], opzet: null, punten });
  assert.equal(uploads.length, 0);
});
