"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Loader2, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AUTOMATISCH, type Aanbeveling, type Analyse, type Besluit } from "@/lib/yves/analyse";
import type { ToolStap } from "@/lib/yves/meta-mcp";
import { LEERFASE_DAGEN } from "@/lib/paid-ads/methode";

export interface AnalyseStand {
  analyse: Analyse | null;
  laden: boolean;
  bezig: boolean;
  fase: string;
  stappen: ToolStap[];
  fout: string | null;
  start: (focus: string) => void;
  besluit: (id: string, besluit: Besluit) => Promise<void>;
  /** De aanbeveling waarover nu een besluit loopt. */
  bezigMet: string | null;
}

type Regel =
  | { t: "fase"; d: string }
  | { t: "tool"; id: string; naam: string }
  | { t: "resultaat"; id: string; fout: boolean; melding?: string }
  | { t: "klaar"; analyse: Analyse }
  | { t: "fout"; d: string };

/** De laatste analyse, een nieuwe maken, en besluiten over aanbevelingen. Gedeeld door twee tabbladen. */
export function useAnalyse(): AnalyseStand {
  const [analyse, setAnalyse] = useState<Analyse | null>(null);
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [fase, setFase] = useState("");
  const [stappen, setStappen] = useState<ToolStap[]>([]);
  const [fout, setFout] = useState<string | null>(null);
  const [bezigMet, setBezigMet] = useState<string | null>(null);
  const afbreken = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/yves/paid-ads/analyse", { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(b.error || "De laatste analyse kon niet worden gelezen.");
        setAnalyse(b.analyse ?? null);
      })
      .catch((err) => setFout(err instanceof Error ? err.message : "De laatste analyse kon niet worden gelezen."))
      .finally(() => setLaden(false));
    return () => afbreken.current?.abort();
  }, []);

  const start = useCallback(async (focus: string) => {
    const controller = new AbortController();
    afbreken.current = controller;
    setBezig(true);
    setFout(null);
    setFase("Starten");
    setStappen([]);
    try {
      const res = await fetch("/api/yves/paid-ads/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focus }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "De analyse kon niet starten.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let klaar = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const regels = buffer.split("\n");
        buffer = regels.pop() ?? "";
        for (const regel of regels) {
          if (!regel.trim()) continue;
          const r = JSON.parse(regel) as Regel;
          if (r.t === "fase") setFase(r.d);
          else if (r.t === "tool") setStappen((s) => [...s, { id: r.id, naam: r.naam, fout: null }]);
          else if (r.t === "resultaat")
            setStappen((s) => s.map((x) => (x.id === r.id ? { ...x, fout: r.fout, melding: r.melding } : x)));
          else if (r.t === "klaar") {
            setAnalyse(r.analyse);
            klaar = true;
          } else if (r.t === "fout") throw new Error(r.d);
        }
      }
      if (!klaar) throw new Error("De analyse stopte voordat hij klaar was. Probeer het opnieuw.");
    } catch (err) {
      if (!controller.signal.aborted) setFout(err instanceof Error ? err.message : "De analyse is niet gelukt.");
    } finally {
      if (afbreken.current === controller) afbreken.current = null;
      setBezig(false);
    }
  }, []);

  const besluit = useCallback(
    async (id: string, b: Besluit) => {
      if (!analyse) return;
      setBezigMet(id);
      setFout(null);
      try {
        const res = await fetch("/api/yves/paid-ads/aanbevelingen", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ analyseId: analyse.id, id, besluit: b }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Het besluit kon niet worden opgeslagen.");
        const nieuw = body.aanbeveling as Aanbeveling;
        setAnalyse((a) => (a ? { ...a, aanbevelingen: a.aanbevelingen.map((x) => (x.id === id ? nieuw : x)) } : a));
      } catch (err) {
        setFout(err instanceof Error ? err.message : "Het besluit kon niet worden opgeslagen.");
      } finally {
        setBezigMet(null);
      }
    },
    [analyse]
  );

  return { analyse, laden, bezig, fase, stappen, fout, start, besluit, bezigMet };
}

export function datumTijd(iso: string): string {
  return new Date(iso).toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Een nieuwe analyse starten, met de voortgang; boven de aanbevelingen en de adviezen. */
export function AnalyseBalk({ stand }: { stand: AnalyseStand }) {
  const [focus, setFocus] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!stand.bezig) stand.start(focus);
  }

  return (
    <div className="rounded-md border border-border bg-card p-4 sm:p-5">
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="focus" className="form-label font-heading text-xs uppercase tracking-wide">
            Alleen campagnes met (optioneel)
          </label>
          <input
            id="focus"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            maxLength={100}
            disabled={stand.bezig}
            placeholder="Bijv. Museum"
            className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button type="submit" disabled={stand.bezig}>
          {stand.bezig ? <Loader2 className="animate-spin" /> : <Play />}
          Nieuwe analyse
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">
        Haalt de cijfers op zoals het Paid Ads-dashboard, met de CPA-doelen per exploitatie, en beoordeelt de
        advertentiesets die langer dan {LEERFASE_DAGEN} dagen lopen. Dit duurt even. Er wordt niets gewijzigd.
        {stand.analyse && !stand.bezig && (
          <>
            {" "}
            Laatste analyse: {datumTijd(stand.analyse.gemaakt)},{" "}
            {stand.analyse.door === AUTOMATISCH ? "automatisch (elke ochtend)" : `door ${stand.analyse.door}`}
            {stand.analyse.focus ? `, alleen "${stand.analyse.focus}"` : ""}.
          </>
        )}
      </p>

      {stand.bezig && (
        <div className="mt-3 space-y-2 text-sm">
          <p className="inline-flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {stand.fase}…
          </p>
          {stand.stappen.length > 0 && (
            <ul className="space-y-1 rounded-md bg-muted/60 px-3 py-2 text-xs">
              {stand.stappen.map((s) => (
                <li key={s.id} className="flex items-start gap-2">
                  {s.fout === null ? (
                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                  ) : s.fout ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error" />
                  ) : (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                  )}
                  <code className="font-mono">{s.naam}</code>
                  {s.fout && s.melding && <span className="text-error">{s.melding}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {stand.fout && <div className="alert alert--error mt-3 text-sm">{stand.fout}</div>}
    </div>
  );
}
