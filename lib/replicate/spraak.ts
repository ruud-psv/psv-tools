/**
 * Spraak in de assistent via Replicate, alleen op de server: een opname
 * omzetten naar tekst en tekst omzetten naar een stem. Gebruikt dezelfde
 * `REPLICATE_API_TOKEN` als Kleurplaat en Groepsfoto; zonder token staan de
 * knoppen in de assistent uit.
 *
 * Modellen en stem zijn in te stellen met `REPLICATE_TRANSCRIBE_MODEL`,
 * `REPLICATE_TTS_MODEL` en `REPLICATE_TTS_VOICE`.
 */

import { eersteAfbeelding, voorspelEnWacht } from "./client";

export function spraakAan(): boolean {
  return Boolean(process.env.REPLICATE_API_TOKEN);
}

/** Namen en woorden die vaak voorkomen, zodat ze goed gespeld terugkomen. */
const WOORDENLIJST =
  "PSV, Philips Stadion, Jong PSV, PSV Vrouwen, Eredivisie, FANstore, PSV Tools, Playable, Maileon, Meta, Google Analytics, DMID, Paid Ads, seizoenskaart, campagne.";

/** De tekst uit de uitvoer van een transcriptiemodel: één string, of stukjes die samen de tekst zijn. */
export function transcriptie(output: unknown): string {
  if (typeof output === "string") return output.trim();
  if (Array.isArray(output)) return output.filter((d): d is string => typeof d === "string").join("").trim();
  if (output && typeof output === "object") {
    const o = output as { text?: unknown; transcription?: unknown };
    if (typeof o.text === "string") return o.text.trim();
    if (typeof o.transcription === "string") return o.transcription.trim();
  }
  return "";
}

/**
 * Een opname (wav, webm, mp4, ogg, mp3) omzetten naar Nederlandse tekst. De
 * opname gaat als data-url mee in de aanvraag: een url uit de bestandsopslag
 * van Replicate kon het model niet ophalen ("Error" na een seconde).
 */
export async function naarTekst(opname: Blob, signal?: AbortSignal): Promise<string> {
  const type = opname.type.split(";")[0] || "audio/wav";
  const base64 = Buffer.from(await opname.arrayBuffer()).toString("base64");
  const output = await voorspelEnWacht(
    process.env.REPLICATE_TRANSCRIBE_MODEL || "openai/gpt-4o-transcribe",
    { audio_file: `data:${type};base64,${base64}`, language: "nl", prompt: WOORDENLIJST, temperature: 0 },
    signal
  );
  return transcriptie(output);
}

/** Tekst omzetten naar een Nederlandse stem; geeft het geluid terwijl het binnenkomt. */
export async function naarStem(
  tekst: string,
  signal?: AbortSignal
): Promise<{ geluid: ReadableStream<Uint8Array>; type: string }> {
  const output = await voorspelEnWacht(
    process.env.REPLICATE_TTS_MODEL || "minimax/speech-02-turbo",
    {
      text: tekst,
      voice_id: process.env.REPLICATE_TTS_VOICE || "Wise_Woman",
      language_boost: "Dutch",
      emotion: "neutral",
    },
    signal
  );
  const url = eersteAfbeelding(output);
  if (!url) throw new Error("Replicate gaf geen geluid terug.");
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Geluid ophalen mislukt: HTTP ${res.status}`);
  return { geluid: res.body, type: res.headers.get("content-type")?.startsWith("audio/") ? res.headers.get("content-type")! : "audio/mpeg" };
}
