import { gunzipSync, gzipSync } from "node:zlib";

import { del, list, put } from "@vercel/blob";

import { readPrivateBlob } from "../blob/read";
import type { Opslag } from "./opslag";

/** De opslag van de enquêtemoeheid-analyse in Vercel Blob, privé. Zie `opslag.ts`. */
export function blobOpslag(): Opslag {
  const schrijf = (pad: string, body: Buffer | string, contentType: string) =>
    put(pad, body, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType }).then(() => undefined);
  return {
    async leesJson<T>(pad: string) {
      const bytes = await readPrivateBlob(pad);
      return bytes ? (JSON.parse(bytes.toString("utf8")) as T) : null;
    },
    schrijfJson: (pad, data) => schrijf(pad, JSON.stringify(data), "application/json"),
    async leesGz<T>(pad: string) {
      const bytes = await readPrivateBlob(pad);
      return bytes ? (JSON.parse(gunzipSync(bytes).toString("utf8")) as T) : null;
    },
    schrijfGz: (pad, data) => schrijf(pad, gzipSync(JSON.stringify(data)), "application/gzip"),
    async lijst(prefix) {
      const paden: string[] = [];
      let cursor: string | undefined;
      do {
        const pagina = await list({ prefix, cursor });
        paden.push(...pagina.blobs.map((b) => b.pathname));
        cursor = pagina.hasMore ? pagina.cursor : undefined;
      } while (cursor);
      return paden;
    },
    async verwijder(paden) {
      for (let i = 0; i < paden.length; i += 100) await del(paden.slice(i, i + 100));
    },
  };
}
