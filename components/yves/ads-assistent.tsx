"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertTriangle, ArrowUp, Check, Loader2, MessageSquarePlus, Sparkles } from "lucide-react";

import { formatAnswer } from "@/components/chat-opmaak";
import { LEERFASE_DAGEN } from "@/lib/paid-ads/methode";
import type { Aanbeveling, Besluit } from "@/lib/yves/analyse";
import type { ToolStap } from "@/lib/yves/meta-mcp";
import { cn } from "@/lib/utils";

import { AkkoordKaart, beslisOverVoorstel } from "./akkoord-kaart";

/** Lezen, aanbevelingen en een concept, zoals in de overdracht. */
const SUGGESTIES = [
  "Hoe presteerden de campagnes de afgelopen 7 dagen?",
  `Welke advertentiesets die langer dan ${LEERFASE_DAGEN} dagen lopen kunnen beter, en wat raad je aan?`,
  "Wat is er deze week gewijzigd in het account?",
  "Welke advertentie had gisteren de laagste kosten per aankoop?",
  "Zet een conceptcampagne klaar voor de verkoop van museumtickets.",
];

interface Bericht {
  role: "user" | "assistant";
  content: string;
  fout?: boolean;
  stappen?: ToolStap[];
  /** Voorstellen om een bestaand item te wijzigen; er gebeurt niets tot iemand op Doorvoeren klikt. */
  voorstellen?: Aanbeveling[];
}

type Regel =
  | { t: "tekst"; d: string }
  | { t: "tool"; id: string; naam: string }
  | { t: "resultaat"; id: string; fout: boolean; melding?: string }
  | { t: "voorstel"; voorstel: Aanbeveling }
  | { t: "fout"; d: string };

/**
 * Chat met de paid social-assistent: Claude werkt via de MCP-server van Meta
 * in advertentieaccount PSV. Bij elk antwoord staat welke tools van Meta zijn
 * aangeroepen, en of dat lukte.
 */
export function AdsAssistent() {
  const [berichten, setBerichten] = useState<Bericht[]>([]);
  const [invoer, setInvoer] = useState("");
  const [bezig, setBezig] = useState(false);
  const [bezigMet, setBezigMet] = useState<string | null>(null);
  const [kaartFout, setKaartFout] = useState<{ id: string; fout: string } | null>(null);
  const afbreken = useRef<AbortController | null>(null);
  const invoerRef = useRef<HTMLTextAreaElement>(null);
  const eindeRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => afbreken.current?.abort(), []);

  useEffect(() => {
    const el = invoerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [invoer]);

  useEffect(() => {
    eindeRef.current?.scrollIntoView({ block: "nearest" });
  }, [berichten]);

  async function vraag(tekst: string) {
    const q = tekst.trim();
    if (!q || bezig) return;
    const geschiedenis = berichten.filter((b) => !b.fout);
    const nieuw: Bericht[] = [...geschiedenis, { role: "user", content: q }];
    setBerichten([...nieuw, { role: "assistant", content: "" }]);
    setInvoer("");
    setBezig(true);

    const controller = new AbortController();
    afbreken.current = controller;
    let antwoord = "";
    let stappen: ToolStap[] = [];
    let voorstellen: Aanbeveling[] = [];
    // De eerdere berichten uit de state: daar kan intussen een besluit over een voorstel in staan.
    const toon = (fout = false, content = antwoord) =>
      setBerichten((vorige) => [
        ...vorige.slice(0, nieuw.length),
        { role: "assistant", content, fout, stappen, ...(voorstellen.length ? { voorstellen } : {}) },
      ]);

    try {
      const res = await fetch("/api/yves/paid-ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ berichten: nieuw.map(({ role, content }) => ({ role, content })) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Het antwoord kon niet worden opgehaald.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const regels = buffer.split("\n");
        buffer = regels.pop() ?? "";
        for (const regel of regels) {
          if (!regel.trim()) continue;
          const r = JSON.parse(regel) as Regel;
          if (r.t === "tekst") antwoord += r.d;
          else if (r.t === "tool") stappen = [...stappen, { id: r.id, naam: r.naam, fout: null }];
          else if (r.t === "resultaat")
            stappen = stappen.map((s) => (s.id === r.id ? { ...s, fout: r.fout, melding: r.melding } : s));
          else if (r.t === "voorstel") voorstellen = [...voorstellen, r.voorstel];
          else if (r.t === "fout") throw new Error(r.d);
          toon();
        }
      }
      if (!antwoord.trim()) throw new Error("Er kwam geen antwoord.");
    } catch (err) {
      if (controller.signal.aborted) return;
      toon(true, err instanceof Error ? err.message : "Er ging iets mis.");
    } finally {
      if (afbreken.current === controller) afbreken.current = null;
      setBezig(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    vraag(invoer);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      vraag(invoer);
    }
  }

  async function beslis(berichtIndex: number, id: string, besluit: Besluit) {
    setBezigMet(id);
    setKaartFout(null);
    try {
      const nieuw = await beslisOverVoorstel(id, besluit);
      setBerichten((vorige) =>
        vorige.map((b, i) =>
          i === berichtIndex ? { ...b, voorstellen: b.voorstellen?.map((v) => (v.id === id ? nieuw : v)) } : b
        )
      );
    } catch (err) {
      setKaartFout({ id, fout: err instanceof Error ? err.message : "Het besluit kon niet worden opgeslagen." });
    } finally {
      setBezigMet(null);
    }
  }

  function opnieuw() {
    afbreken.current?.abort();
    setBerichten([]);
    setBezig(false);
    invoerRef.current?.focus();
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-psv-red-primary" />
          <div>
            <h2 className="font-heading text-lg uppercase leading-tight">Vraag het advertentieaccount</h2>
            <p className="text-xs text-muted-foreground">
              Rapporteren, aanbevelingen en concepten in account PSV. Een wijziging komt als voorstel; er gebeurt niets zonder jouw akkoord.
            </p>
          </div>
        </div>
        {berichten.length > 0 && (
          <button
            type="button"
            onClick={opnieuw}
            className="inline-flex shrink-0 items-center gap-1.5 font-heading text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Nieuw gesprek
          </button>
        )}
      </div>

      {berichten.length > 0 && (
        <div className="mt-4 max-h-[60vh] space-y-4 overflow-y-auto pr-1" aria-live="polite">
          {berichten.map((b, i) =>
            b.role === "user" ? (
              <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">
                {b.content}
              </p>
            ) : (
              <div key={i} className="space-y-2">
                {b.stappen && b.stappen.length > 0 && <Stappen stappen={b.stappen} />}
                <div
                  className={cn(
                    "border-l-2 pl-3 text-sm leading-relaxed",
                    b.fout ? "border-destructive text-destructive" : "border-psv-red-primary"
                  )}
                >
                  {b.content ? (
                    b.fout ? b.content : formatAnswer(b.content)
                  ) : (
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Bezig met ophalen uit Meta…
                    </span>
                  )}
                </div>
                {b.voorstellen?.map((v) => (
                  <AkkoordKaart
                    key={v.id}
                    a={v}
                    // Pas beslissen als het antwoord klaar is.
                    bezig={bezigMet === v.id || (bezig && i === berichten.length - 1)}
                    onBesluit={(id, besluit) => beslis(i, id, besluit)}
                    fout={kaartFout?.id === v.id ? kaartFout.fout : null}
                  />
                ))}
              </div>
            )
          )}
          <div ref={eindeRef} />
        </div>
      )}

      {berichten.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => vraag(s)}
              className="rounded-full border border-border px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:border-psv-red-primary hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-4 flex items-end gap-2">
        <textarea
          ref={invoerRef}
          rows={1}
          value={invoer}
          onChange={(e) => setInvoer(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={4000}
          placeholder={berichten.length > 0 ? "Stel een vervolgvraag" : "Vraag iets over de campagnes"}
          className="min-h-[40px] flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="submit"
          disabled={bezig || !invoer.trim()}
          aria-label="Vraag versturen"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-psv-red-primary text-white transition-opacity disabled:opacity-40"
        >
          {bezig ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}

/** De aanroepen naar Meta bij een antwoord: bezig, gelukt of mislukt (bijvoorbeeld geblokkeerd door Meta). */
function Stappen({ stappen }: { stappen: ToolStap[] }) {
  return (
    <ul className="space-y-1 rounded-md bg-muted/60 px-3 py-2 text-xs">
      {stappen.map((s) => (
        <li key={s.id} className="flex items-start gap-2">
          {s.fout === null ? (
            <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
          ) : s.fout ? (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error" />
          ) : (
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
          )}
          <span className="min-w-0">
            <code className="font-mono">{s.naam}</code>
            {s.fout && <span className="text-error"> mislukt{s.melding ? `: ${s.melding}` : ""}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
