import { sleutelVoor } from "@/lib/maileon/accounts";
import { maileonConceptApi } from "@/lib/maileon/concept";
import { leesVoorbeeldToken } from "@/lib/maileon/voorbeeld-link";
import { voorbeeldHtml, voorbeeldMelding as melding } from "@/lib/maileon/voorbeeld-pagina";

/**
 * Het voorbeeld van een mailing in Maileon, live opgehaald, voor de knop in de
 * melding in Teams. Zonder login (de middleware laat /share/ door); het token
 * is ondertekend en verloopt na twee maanden. Er staan geen persoonsgegevens
 * in: Maileon vult een algemeen contact in.
 */

export const dynamic = "force-dynamic";

// Kort onthouden, zodat een kanaal vol klikken Maileon niet tientallen keren vraagt.
const CACHE_MS = 2 * 60_000;
const cache = new Map<string, { html: string; tot: number }>();

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const uitkomst = leesVoorbeeldToken(token);
  if (!uitkomst.ok) {
    return uitkomst.reden === "verlopen"
      ? melding(410, "Voorbeeld verlopen", "Deze link is ouder dan twee maanden. Bekijk de mailing in Maileon.")
      : melding(404, "Voorbeeld niet gevonden", "Deze link klopt niet.");
  }

  const { account, mailingId } = uitkomst.doel;
  const cacheSleutel = `${account}:${mailingId}`;
  const bewaard = cache.get(cacheSleutel);
  if (bewaard && bewaard.tot > Date.now()) return voorbeeldHtml(bewaard.html);

  const apiKey = sleutelVoor(account);
  if (!apiKey) return melding(503, "Voorbeeld niet beschikbaar", "PSV Tools kan dit Maileon-account nu niet bereiken.");

  try {
    const html = await maileonConceptApi({ apiKey }).leesVoorbeeld(mailingId);
    if (!html) return melding(404, "Geen voorbeeld", "Maileon heeft voor deze mailing geen voorbeeld. Misschien is de inhoud nog leeg.");
    cache.set(cacheSleutel, { html, tot: Date.now() + CACHE_MS });
    if (cache.size > 100) cache.delete(cache.keys().next().value!);
    return voorbeeldHtml(html);
  } catch (err) {
    console.error("[share/maileon] voorbeeld ophalen mislukt:", err instanceof Error ? err.message : err);
    return melding(502, "Voorbeeld niet beschikbaar", "Maileon gaf geen voorbeeld terug. Probeer het later opnieuw of bekijk de mailing in Maileon.");
  }
}
