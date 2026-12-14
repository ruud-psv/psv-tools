import type { PlekId } from "./config";
import { maakPrompt, type ApiAntwoord } from "./gebruik";
import { modelStore, registreerPrompt } from "./gebruik-opslag";

/**
 * Het modelgebruik meten, voor Beheer > Gebruik > Modelgebruik. Na elk
 * antwoord van Claude:
 *
 * ```ts
 * const message = await client.messages.create({ ... });
 * telModelgebruik("dm-vraag", message);
 * ```
 *
 * Doet een plek meer aanroepen voor één prompt (tool-rondes, een nieuwe
 * poging), tel ze dan samen als één prompt:
 *
 * ```ts
 * const meter = meetModelgebruik("assistent");
 * try {
 *   for (...) meter.tel(await stream.finalMessage());
 * } finally {
 *   meter.klaar();
 * }
 * ```
 *
 * Telt altijd, ook als meten bij Tools uit staat: er wordt geen collega
 * bewaard, alleen de plek, het model en de tokens. Het wegschrijven begint
 * meteen en loopt door na het antwoord (`after()`); het wacht nergens op en
 * gooit nooit een fout. Zonder Blob (lokaal, in de tests) gebeurt er niets.
 */

export interface ModelMeter {
  /** Telt een antwoord van de API mee: het model en de `usage`. */
  tel(antwoord: ApiAntwoord | null | undefined): void;
  /** De prompt is klaar: één keer wegschrijven. Een tweede keer doet niets. */
  klaar(): void;
}

export function meetModelgebruik(plek: PlekId): ModelMeter {
  const antwoorden: ApiAntwoord[] = [];
  let klaar = false;
  return {
    tel(antwoord) {
      if (antwoord && !klaar) antwoorden.push(antwoord);
    },
    klaar() {
      if (klaar) return;
      klaar = true;
      bewaar(plek, antwoorden);
    },
  };
}

/** Eén prompt met één of meer antwoorden in één keer. */
export function telModelgebruik(plek: PlekId, ...antwoorden: (ApiAntwoord | null | undefined)[]): void {
  const meter = meetModelgebruik(plek);
  for (const antwoord of antwoorden) meter.tel(antwoord);
  meter.klaar();
}

function bewaar(plek: PlekId, antwoorden: ApiAntwoord[]): void {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    const nu = new Date();
    const prompt = maakPrompt(plek, antwoorden, nu);
    if (!prompt) return;
    const werk = registreerPrompt(modelStore(), prompt, nu).catch((err) => {
      console.warn("[modelgebruik] Vastleggen mislukt:", err instanceof Error ? err.message : err);
    });
    // Laat de functie niet bevriezen voordat het bestand er staat. `next/server` pas hier
    // laden: de tests draaien zonder Next.js.
    import("next/server")
      .then(({ after }) => after(werk))
      .catch(() => {
        // Buiten een request (een script): de belofte loopt gewoon door.
      });
  } catch (err) {
    console.warn("[modelgebruik] Overgeslagen:", err instanceof Error ? err.message : err);
  }
}
