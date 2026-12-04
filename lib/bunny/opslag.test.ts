import { test } from "node:test";
import assert from "node:assert/strict";

import { bunnyConfig, bunnyOpslag, veiligPad } from "./opslag";

test("bunnyConfig: null zonder instellingen, standaardhost", () => {
  assert.equal(bunnyConfig({}), null);
  assert.deepEqual(bunnyConfig({ BUNNY_STORAGE_ZONE: "zone", BUNNY_STORAGE_API_KEY: "k", BUNNY_CDN_URL: "https://cdn.test/" }), {
    zone: "zone",
    sleutel: "k",
    cdnUrl: "https://cdn.test",
    host: "storage.bunnycdn.com",
  });
});

test("veiligPad: geen rare tekens, geen lege stukken", () => {
  assert.equal(veiligPad("mail-builder/asana/12/34-Header - Black Friday.JPG"), "mail-builder/asana/12/34-header-black-friday.jpg");
  assert.equal(veiligPad("/a//../b/./c"), "a/b/c");
});

test("upload: PUT naar de opslag met de sleutel, link via de CDN", async () => {
  const verzoeken: { url: string; init?: RequestInit }[] = [];
  const doeFetch = (async (url: string, init?: RequestInit) => {
    verzoeken.push({ url: String(url), init });
    return new Response(null, { status: 201 });
  }) as unknown as typeof fetch;
  const opslag = bunnyOpslag({ zone: "zone", sleutel: "geheim", cdnUrl: "https://cdn.test", host: "storage.bunnycdn.com" }, doeFetch);
  const url = await opslag.upload("mail-builder/asana/1/2-Header.jpg", new ArrayBuffer(3), "image/jpeg");
  assert.equal(url, "https://cdn.test/mail-builder/asana/1/2-header.jpg");
  assert.equal(verzoeken[0].url, "https://storage.bunnycdn.com/zone/mail-builder/asana/1/2-header.jpg");
  assert.equal(verzoeken[0].init?.method, "PUT");
  assert.equal((verzoeken[0].init?.headers as Record<string, string>).AccessKey, "geheim");
});

test("upload: een fout van Bunny wordt een fout", async () => {
  const doeFetch = (async () => new Response("nee", { status: 401 })) as unknown as typeof fetch;
  const opslag = bunnyOpslag({ zone: "z", sleutel: "k", cdnUrl: "https://cdn.test", host: "h" }, doeFetch);
  await assert.rejects(opslag.upload("a.jpg", new ArrayBuffer(1), "image/jpeg"), /HTTP 401/);
});
