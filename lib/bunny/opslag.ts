/**
 * Beelden op Bunny zetten, in dezelfde opslag als de upload in de Mail
 * Builder (`app/api/bunny-upload/route.ts`): `BUNNY_STORAGE_ZONE`,
 * `BUNNY_STORAGE_API_KEY`, `BUNNY_CDN_URL` en eventueel `BUNNY_STORAGE_HOST`.
 * Wat hier staat, is openbaar via de CDN-link.
 */

export interface BunnyConfig {
  zone: string;
  sleutel: string;
  cdnUrl: string;
  host: string;
}

/** De instellingen, of `null` als Bunny niet is ingesteld. */
export function bunnyConfig(env: Record<string, string | undefined> = process.env): BunnyConfig | null {
  const zone = env.BUNNY_STORAGE_ZONE?.trim();
  const sleutel = env.BUNNY_STORAGE_API_KEY?.trim();
  const cdnUrl = env.BUNNY_CDN_URL?.trim().replace(/\/+$/, "");
  if (!zone || !sleutel || !cdnUrl) return null;
  return { zone, sleutel, cdnUrl, host: env.BUNNY_STORAGE_HOST?.trim() || "storage.bunnycdn.com" };
}

export interface BeeldOpslag {
  /** Zet het bestand op `pad` (binnen de opslag) en geeft de openbare link terug. */
  upload(pad: string, data: ArrayBuffer, contentType: string): Promise<string>;
}

/** Alleen letters, cijfers, punt, streep en underscore; mappen met "/", nooit een map omhoog. */
export function veiligPad(pad: string): string {
  return pad
    .split("/")
    .map((deel) => deel.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, ""))
    .filter((deel) => deel && !/^\.+$/.test(deel))
    .join("/");
}

export function bunnyOpslag(config: BunnyConfig, doeFetch: typeof fetch = fetch): BeeldOpslag {
  return {
    async upload(pad, data, contentType) {
      const schoon = veiligPad(pad);
      const res = await doeFetch(`https://${config.host}/${config.zone}/${schoon}`, {
        method: "PUT",
        headers: { AccessKey: config.sleutel, "Content-Type": contentType || "application/octet-stream" },
        body: data,
      });
      if (!res.ok) throw new Error(`Upload naar Bunny mislukt (HTTP ${res.status}).`);
      return `${config.cdnUrl}/${schoon}`;
    },
  };
}
