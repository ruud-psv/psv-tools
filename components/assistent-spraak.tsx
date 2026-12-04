"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_OPNAME_SECONDEN, spreekbareTekst, voorleesStukken } from "@/lib/assistent/spraak";

/**
 * Spraak in de assistent: de microfoonknop naast het invoerveld en het
 * voorlezen van een antwoord. Het omzetten gebeurt op de server
 * (`/api/assistent/spraak` en `/api/assistent/voorlezen`).
 */

/** Of spraak aanstaat op de server; tot we het weten staan de knoppen uit. */
export function useSpraakAan(): boolean {
  const [aan, setAan] = useState(false);
  useEffect(() => {
    let weg = false;
    fetch("/api/assistent/spraak")
      .then((r) => (r.ok ? r.json() : { aan: false }))
      .then((d: { aan?: boolean }) => {
        if (!weg) setAan(d.aan === true && typeof window !== "undefined" && "MediaRecorder" in window);
      })
      .catch(() => {});
    return () => {
      weg = true;
    };
  }, []);
  return aan;
}

/** De eerste vorm waarin deze browser kan opnemen (Chrome en Firefox: webm, Safari: mp4). */
function opnameSoort(): string | undefined {
  const soorten = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return soorten.find((s) => MediaRecorder.isTypeSupported(s));
}

/**
 * De opname als WAV (16 kHz, mono): dat kan elk spraakmodel lezen. Een webm
 * uit Chrome mist vaak de lengte in de kop, waar het model op vastloopt.
 * Lukt omzetten niet, dan gaat de opname zoals hij is.
 */
async function naarWav(opname: Blob): Promise<Blob> {
  try {
    const ctx = new AudioContext();
    const bron = await ctx.decodeAudioData(await opname.arrayBuffer()).finally(() => ctx.close());
    const rate = 16000;
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(bron.duration * rate)), rate);
    const speler = offline.createBufferSource();
    speler.buffer = bron;
    speler.connect(offline.destination);
    speler.start();
    const pcm = (await offline.startRendering()).getChannelData(0);

    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const tekst = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    tekst(0, "RIFF");
    v.setUint32(4, 36 + pcm.length * 2, true);
    tekst(8, "WAVE");
    tekst(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); // PCM
    v.setUint16(22, 1, true); // mono
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    tekst(36, "data");
    v.setUint32(40, pcm.length * 2, true);
    pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
    return new Blob([buf], { type: "audio/wav" });
  } catch {
    return opname;
  }
}

function tijd(seconden: number) {
  return `${Math.floor(seconden / 60)}:${String(seconden % 60).padStart(2, "0")}`;
}

/**
 * Klik om te praten, klik nog eens om te stoppen. De tekst komt in het
 * invoerveld, zodat je hem kunt nakijken voor je hem verstuurt.
 */
export function MicKnop({ uit, onTekst, onFout }: { uit: boolean; onTekst: (tekst: string) => void; onFout: (fout: string | null) => void }) {
  const [stand, setStand] = useState<"klaar" | "opnemen" | "omzetten">("klaar");
  const [seconden, setSeconden] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const ruimOp = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    recorderRef.current = null;
  }, []);

  // Weg van de pagina: de microfoon uit.
  useEffect(() => () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    ruimOp();
  }, [ruimOp]);

  async function zetOm(opname: Blob) {
    setStand("omzetten");
    try {
      const form = new FormData();
      form.append("opname", await naarWav(opname));
      const res = await fetch("/api/assistent/spraak", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { tekst?: string; error?: string };
      if (!res.ok || !data.tekst) throw new Error(data.error || "Omzetten naar tekst is mislukt.");
      onTekst(data.tekst);
    } catch (e) {
      onFout(e instanceof Error ? e.message : "Omzetten naar tekst is mislukt.");
    } finally {
      setStand("klaar");
    }
  }

  async function begin() {
    onFout(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onFout("Ik kan je microfoon niet gebruiken. Geef de browser toestemming en probeer het opnieuw.");
      return;
    }
    const soort = opnameSoort();
    const recorder = new MediaRecorder(stream, soort ? { mimeType: soort } : undefined);
    const delen: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) delen.push(e.data);
    };
    recorder.onstop = () => {
      const type = recorder.mimeType || soort || "audio/webm";
      ruimOp();
      const opname = new Blob(delen, { type });
      if (opname.size) zetOm(opname);
      else setStand("klaar");
    };
    recorderRef.current = recorder;
    recorder.start();
    setSeconden(0);
    setStand("opnemen");
    const begonnen = Date.now();
    timerRef.current = setInterval(() => {
      const verstreken = Math.floor((Date.now() - begonnen) / 1000);
      setSeconden(verstreken);
      if (verstreken >= MAX_OPNAME_SECONDEN) stop();
    }, 1000);
  }

  function stop() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  if (stand === "omzetten") {
    return (
      <span className="flex h-9 flex-shrink-0 items-center gap-1.5 px-2 text-xs text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" />
        Omzetten…
      </span>
    );
  }
  if (stand === "opnemen") {
    return (
      <button
        type="button"
        onClick={stop}
        aria-label="Stoppen met opnemen"
        title="Klik als je klaar bent"
        className="flex h-9 flex-shrink-0 items-center gap-1.5 rounded-md border border-psv-red-primary px-2.5 text-xs text-psv-red-primary transition-colors hover:bg-psv-red-primary hover:text-white"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-psv-red-primary" aria-hidden />
        <span className="tabular-nums">{tijd(seconden)}</span>
        <Square className="h-3.5 w-3.5 fill-current" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={begin}
      disabled={uit}
      aria-label="Vraag inspreken"
      title="Vraag inspreken"
      className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
    >
      <Mic className="h-4 w-4" />
    </button>
  );
}

/** Een stil geluidje: in Safari mag geluid alleen starten vanuit een klik, dit zet de speler vast aan. */
const STIL = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

/**
 * Antwoorden voorlezen, één tegelijk. Het antwoord gaat in stukken naar de
 * server; terwijl het ene stuk speelt, wordt het volgende al opgehaald.
 */
export function useVoorlezen(onFout: (fout: string | null) => void) {
  const [actief, setActief] = useState<number | null>(null);
  const [laden, setLaden] = useState(false);
  const foutRef = useRef(onFout);
  foutRef.current = onFout;
  const beurtRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);

  const stop = useCallback(() => {
    beurtRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    audioRef.current?.pause();
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setActief(null);
    setLaden(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(
    (sleutel: number, antwoord: string) => {
      stop();
      const stukken = voorleesStukken(spreekbareTekst(antwoord));
      if (!stukken.length) return;
      const beurt = beurtRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = STIL;
      audio.play().catch(() => {});
      setActief(sleutel);
      setLaden(true);

      const haal = async (tekst: string) => {
        const res = await fetch("/api/assistent/voorlezen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tekst }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || "Voorlezen is mislukt.");
        }
        const url = URL.createObjectURL(await res.blob());
        urlsRef.current.push(url);
        return url;
      };
      const speel = (url: string) =>
        new Promise<void>((klaar, mis) => {
          audio.onended = () => klaar();
          audio.onerror = () => mis(new Error("Afspelen is mislukt."));
          audio.src = url;
          audio.play().catch(mis);
        });

      (async () => {
        try {
          let volgende = haal(stukken[0]);
          for (let i = 0; i < stukken.length; i++) {
            const url = await volgende;
            if (beurt !== beurtRef.current) return;
            if (i + 1 < stukken.length) {
              volgende = haal(stukken[i + 1]);
              volgende.catch(() => {});
            }
            setLaden(false);
            await speel(url);
            if (beurt !== beurtRef.current) return;
            setLaden(i + 1 < stukken.length);
          }
          stop();
        } catch (e) {
          if (beurt !== beurtRef.current) return;
          stop();
          foutRef.current(e instanceof Error ? e.message : "Voorlezen is mislukt.");
        }
      })();
    },
    [stop]
  );

  return { actief, laden, start, stop };
}

/** De knop onder een antwoord: voorlezen, of stoppen als hij al voorleest. */
export function VoorleesKnop({ actief, laden, onKlik }: { actief: boolean; laden: boolean; onKlik: () => void }) {
  return (
    <button
      type="button"
      onClick={onKlik}
      aria-label={actief ? "Stoppen met voorlezen" : "Antwoord voorlezen"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors",
        actief
          ? "border-psv-red-primary text-psv-red-primary"
          : "border-border bg-card text-muted-foreground hover:border-psv-red-primary hover:text-foreground"
      )}
    >
      {actief && laden ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : actief ? (
        <Square className="h-3 w-3 fill-current" />
      ) : (
        <Volume2 className="h-3.5 w-3.5" />
      )}
      {actief ? "Stoppen" : "Voorlezen"}
    </button>
  );
}
