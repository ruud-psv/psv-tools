import { getVoorbeeld, isVoorbeeldId, voorbeeldVerlopen } from "@/lib/maileon/concept-opslag";
import { voorbeeldHtml, voorbeeldMelding as melding } from "@/lib/maileon/voorbeeld-pagina";

/**
 * Het voorbeeld van een concept-mail, zonder login (de middleware laat
 * /share/ door). De HTML komt van Maileon of uit de Mail Builder; hij draait
 * in een sandbox zonder scripts, en zoekmachines slaan hem over. Er staan geen
 * persoonsgegevens in: Maileon vult een algemeen contact in.
 */

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVoorbeeldId(id)) return melding(404, "Voorbeeld niet gevonden", "Deze link klopt niet.");

  const record = await getVoorbeeld(id).catch((err) => {
    console.error("[share/mail] lezen mislukt:", err instanceof Error ? err.message : err);
    return null;
  });
  if (!record) return melding(404, "Voorbeeld niet gevonden", "Deze link klopt niet of is weggehaald.");
  if (voorbeeldVerlopen(record)) {
    return melding(410, "Voorbeeld verlopen", "Dit voorbeeld is ouder dan twee maanden. Vraag Digital Marketing om een nieuwe link.");
  }

  return voorbeeldHtml(record.html);
}
