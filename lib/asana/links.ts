import type { MailOpzet, Punt } from "./brief";

/**
 * Een klikteller van Maileon: een link uit een eerder verstuurde mail
 * (`https://newsletter.psv.nl/i/…`), die doorstuurt naar het echte adres.
 * Aanvragers nemen zo'n link over uit het voorbeeld van een oude mail. In
 * een nieuwe mail tellen de kliks dan voor die oude mail, en de UTM van de
 * oude campagne gaat mee. Daarom vervangt PSV Tools hem door het adres
 * waar hij heen gaat.
 */
export const KLIKTELLER = /^https?:\/\/newsletter\.psv\.nl\/i\//i;

/** Hoe lang PSV Tools op Maileon wacht voor één doorverwijzing. */
const WACHTTIJD = 5000;

/**
 * Waar een link van Maileon heen gaat: een klikteller stuurt door naar het
 * echte adres (zonder de UTM van de oude mail); een voorbeeldlink toont de
 * mail zelf; `onbekend` als Maileon niet (op tijd) antwoordt.
 */
export type MaileonDoel = { soort: "adres"; url: string } | { soort: "voorbeeld" } | { soort: "onbekend" };

export async function doelVan(url: string, doeFetch: typeof fetch = fetch): Promise<MaileonDoel> {
  let huidig = url;
  try {
    for (let stap = 0; stap < 3; stap++) {
      const res = await doeFetch(huidig, { redirect: "manual", signal: AbortSignal.timeout(WACHTTIJD) });
      const locatie = res.headers.get("location");
      if (res.status >= 200 && res.status < 300) return { soort: "voorbeeld" };
      if (res.status < 300 || res.status >= 400 || !locatie) return { soort: "onbekend" };
      const volgende = new URL(locatie, huidig);
      if (!KLIKTELLER.test(volgende.toString())) {
        for (const sleutel of [...volgende.searchParams.keys()]) {
          if (/^utm_/i.test(sleutel)) volgende.searchParams.delete(sleutel);
        }
        return { soort: "adres", url: volgende.toString() };
      }
      huidig = volgende.toString();
    }
  } catch {
    // Geen verbinding of te traag: dan niet.
  }
  return { soort: "onbekend" };
}

function escapeHtml(tekst: string): string {
  return tekst.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Alle plekken in de opzet waar een link staat: velden met een adres, en HTML met links erin. */
function plekken(opzet: MailOpzet): { adres: { lees(): string | undefined; zet(v: string): void }[]; html: { lees(): string | undefined; zet(v: string): void }[] } {
  const adres: { lees(): string | undefined; zet(v: string): void }[] = [];
  const html: { lees(): string | undefined; zet(v: string): void }[] = [];
  const veld = <T extends object, K extends keyof T>(lijst: typeof adres, obj: T, sleutel: K) =>
    lijst.push({ lees: () => obj[sleutel] as string | undefined, zet: (v) => ((obj[sleutel] as unknown) = v) });

  for (const blok of opzet.blocks) {
    veld(adres, blok, "ctaUrl");
    veld(html, blok, "content");
  }
  for (const blok of opzet.prematchBlocks ?? []) {
    veld(adres, blok, "ctaUrl");
    veld(adres, blok, "imageLink");
    veld(html, blok, "tekst");
  }
  for (const sleutel of ["heroLink", "prematchCtaUrl", "psvplayCta1Url", "psvplayCta2Url", "enqueteCtaUrl", "phoxyCtaUrl"] as const) {
    veld(adres, opzet, sleutel);
  }
  veld(html, opzet, "psvplayIntroText");
  veld(html, opzet, "afsluitRegel");
  return { adres, html };
}

/**
 * Vervangt kliktellers in de opzet door het adres waar ze heen gaan. Lukt
 * dat niet, dan de link achter "Link / URL CTA"; is die er ook niet, dan
 * blijft de klikteller staan, met een "let op".
 */
export async function vervangKliktellers(o: {
  opzet: MailOpzet | null;
  punten: Punt[];
  ctaLink: string;
  doeFetch?: typeof fetch;
}): Promise<void> {
  if (!o.opzet) return;
  const { adres, html } = plekken(o.opzet);
  const gevonden = new Set<string>();
  for (const p of adres) {
    const v = p.lees();
    if (v && KLIKTELLER.test(v)) gevonden.add(v);
  }
  for (const p of html) {
    for (const m of (p.lees() ?? "").matchAll(/href="([^"]+)"/g)) {
      const url = m[1].replace(/&amp;/g, "&");
      if (KLIKTELLER.test(url)) gevonden.add(url);
    }
  }

  const letOp = (tekst: string) => o.punten.push({ soort: "let-op", tekst });
  for (const url of gevonden) {
    const uit = await doelVan(url, o.doeFetch);
    let doel: string;
    if (uit.soort === "adres") {
      doel = uit.url;
      letOp(`Link uit een eerdere Maileon-mail vervangen door het adres waar hij heen gaat: ${doel}`);
    } else if (uit.soort === "voorbeeld") {
      letOp(`In de brief staat een link naar het voorbeeld van een Maileon-mail (${url}). Hoort daar een ander adres, zet dat dan in de brief.`);
      continue;
    } else if (o.ctaLink && !KLIKTELLER.test(o.ctaLink)) {
      doel = o.ctaLink;
      letOp(`Link uit een eerdere Maileon-mail (${url}): het adres erachter was niet na te gaan, dus de link achter "Link / URL CTA" staat erin.`);
    } else {
      letOp(`Link uit een eerdere Maileon-mail: ${url}. De kliks tellen dan voor die oude mail; vervang hem door het echte adres.`);
      continue;
    }
    for (const p of adres) if (p.lees() === url) p.zet(doel);
    for (const p of html) {
      const v = p.lees();
      if (v) p.zet(v.split(`href="${escapeHtml(url)}"`).join(`href="${escapeHtml(doel)}"`));
    }
  }
}
