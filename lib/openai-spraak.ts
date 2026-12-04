/**
 * Spraak via OpenAI, alleen op de server: een opname omzetten naar tekst en
 * tekst omzetten naar een stem. De sleutel staat in `OPENAI_API_KEY`; zonder
 * sleutel staan de knoppen in de assistent uit.
 *
 * Model en stem zijn in te stellen met `OPENAI_TRANSCRIBE_MODEL`,
 * `OPENAI_TTS_MODEL` en `OPENAI_TTS_VOICE`.
 */

const OPENAI = "https://api.openai.com/v1";

export function spraakAan(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

/** Namen en woorden die vaak voorkomen, zodat ze goed gespeld terugkomen. */
const WOORDENLIJST =
  "PSV, Philips Stadion, Jong PSV, PSV Vrouwen, Eredivisie, FANstore, PSV Tools, Playable, Maileon, Meta, Google Analytics, DMID, Paid Ads, seizoenskaart, campagne.";

/** De stem: Nederlands, rustig en zakelijk, zoals een collega die iets uitlegt. */
const STEM_INSTRUCTIES =
  "Spreek Nederlands met een Nederlandse uitspraak. Rustig tempo, vriendelijk en zakelijk, zoals een collega die cijfers uitlegt. Spreek PSV uit als pee-es-vee. Lees bedragen en percentages voluit en natuurlijk voor.";

function sleutel(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY ontbreekt.");
  return key;
}

async function foutVan(res: Response): Promise<Error> {
  const tekst = await res.text().catch(() => "");
  return new Error(`OpenAI ${res.status}: ${tekst.slice(0, 300)}`);
}

/** Een opname (webm, mp4, ogg, wav, mp3) omzetten naar Nederlandse tekst. */
export async function naarTekst(opname: Blob, bestandsnaam: string, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append("file", opname, bestandsnaam);
  form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-transcribe");
  form.append("language", "nl");
  form.append("prompt", WOORDENLIJST);
  form.append("response_format", "json");
  const res = await fetch(`${OPENAI}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sleutel()}` },
    body: form,
    signal,
  });
  if (!res.ok) throw await foutVan(res);
  const data = (await res.json()) as { text?: unknown };
  return typeof data.text === "string" ? data.text.trim() : "";
}

/** Tekst omzetten naar een stem; het geluid (mp3) komt binnen terwijl het gemaakt wordt. */
export async function naarStem(tekst: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${OPENAI}/audio/speech`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sleutel()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
      voice: process.env.OPENAI_TTS_VOICE || "coral",
      input: tekst,
      instructions: STEM_INSTRUCTIES,
      response_format: "mp3",
    }),
    signal,
  });
  if (!res.ok || !res.body) throw await foutVan(res);
  return res.body;
}
