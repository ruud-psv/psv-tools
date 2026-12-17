"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Pencil, RefreshCw, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { LEARNING_LABEL, perExploitatie, type Learning, type LearningBesluit } from "@/lib/yves/learnings";
import { cn } from "@/lib/utils";

type Stand = { status: "laden" } | { status: "fout"; fout: string } | { status: "klaar"; learnings: Learning[] };

/**
 * De learnings per exploitatie: wat de analyse voorstelt, en wat het Paid
 * Team goedkeurde. Goedgekeurde learnings krijgen de analyse en de chat elke
 * keer mee.
 */
export function Learnings() {
  const [stand, setStand] = useState<Stand>({ status: "laden" });
  const [laadt, setLaadt] = useState(false);
  const [bezig, setBezig] = useState<string | null>(null);
  const [fout, setFout] = useState<string | null>(null);

  const haalOp = useCallback(async () => {
    setLaadt(true);
    try {
      const res = await fetch("/api/yves/paid-ads/learnings", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "De learnings konden niet worden gelezen.");
      setStand({ status: "klaar", learnings: body.learnings ?? [] });
    } catch (err) {
      setStand({ status: "fout", fout: err instanceof Error ? err.message : "De learnings konden niet worden gelezen." });
    } finally {
      setLaadt(false);
    }
  }, []);

  useEffect(() => {
    haalOp();
  }, [haalOp]);

  async function besluit(l: Learning, b: LearningBesluit, tekst?: string) {
    setBezig(l.id);
    setFout(null);
    try {
      const res = await fetch("/api/yves/paid-ads/learnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: l.id, besluit: b, ...(tekst !== undefined ? { tekst } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Dit lukte niet.");
      setStand({ status: "klaar", learnings: body.learnings ?? [] });
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Dit lukte niet.");
    } finally {
      setBezig(null);
    }
  }

  function aanpassen(l: Learning) {
    const tekst = window.prompt("Pas de learning aan en keur hem goed:", l.tekst);
    if (tekst !== null && tekst.trim()) besluit(l, "goedkeuren", tekst);
  }

  const learnings = stand.status === "klaar" ? stand.learnings : [];
  const voorgesteld = learnings.filter((l) => l.status === "voorgesteld");
  const goedgekeurd = learnings.filter((l) => l.status === "goedgekeurd");

  return (
    <section className="rounded-md border border-border bg-card">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-heading text-lg uppercase leading-tight">Learnings</h2>
          <p className="text-xs text-muted-foreground">
            Wat werkt per exploitatie, bij doelgroepen en visuals. De analyse stelt ze voor; wat je goedkeurt, krijgen de
            analyse en de chat voortaan mee.
          </p>
        </div>
        <button
          type="button"
          onClick={haalOp}
          disabled={laadt}
          title="Vernieuwen"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("h-4 w-4", laadt && "animate-spin")} />
        </button>
      </div>

      {stand.status === "fout" && <div className="alert alert--error mx-4 mb-3 text-sm sm:mx-5">{stand.fout}</div>}
      {fout && <p className="mx-4 mb-3 text-sm text-error sm:mx-5">{fout}</p>}
      {stand.status === "laden" && (
        <p className="flex items-center gap-2 px-4 pb-4 text-sm text-muted-foreground sm:px-5">
          <Loader2 className="h-4 w-4 animate-spin" /> Learnings ophalen…
        </p>
      )}

      {stand.status === "klaar" && (
        <>
          <Groep titel={`Voorgesteld (${voorgesteld.length})`} leeg="Geen nieuwe voorstellen. De volgende analyse kan er nieuwe opleveren.">
            {perExploitatie(voorgesteld).map(([exploitatie, lijst]) => (
              <Exploitatie key={exploitatie} naam={exploitatie}>
                {lijst.map((l) => (
                  <Regel key={l.id} l={l}>
                    <Knop titel="Goedkeuren" onClick={() => besluit(l, "goedkeuren")} bezig={bezig === l.id}>
                      <Check />
                    </Knop>
                    <Knop titel="Aanpassen en goedkeuren" onClick={() => aanpassen(l)} bezig={bezig === l.id}>
                      <Pencil />
                    </Knop>
                    <Knop titel="Afwijzen" onClick={() => besluit(l, "afwijzen")} bezig={bezig === l.id}>
                      <X />
                    </Knop>
                  </Regel>
                ))}
              </Exploitatie>
            ))}
          </Groep>
          <Groep titel={`Goedgekeurd (${goedgekeurd.length})`} leeg="Nog geen goedgekeurde learnings.">
            {perExploitatie(goedgekeurd).map(([exploitatie, lijst]) => (
              <Exploitatie key={exploitatie} naam={exploitatie}>
                {lijst.map((l) => (
                  <Regel key={l.id} l={l}>
                    <Knop
                      titel="Verwijderen"
                      onClick={() => window.confirm("Deze learning verwijderen?") && besluit(l, "verwijderen")}
                      bezig={bezig === l.id}
                    >
                      <Trash2 />
                    </Knop>
                  </Regel>
                ))}
              </Exploitatie>
            ))}
          </Groep>
        </>
      )}
    </section>
  );
}

function Groep({ titel, leeg, children }: { titel: string; leeg: string; children: React.ReactNode[] }) {
  return (
    <div className="border-t border-border px-4 py-2 sm:px-5">
      <h3 className="font-heading text-xs uppercase tracking-wide text-muted-foreground">{titel}</h3>
      {children.length ? children : <p className="py-1.5 text-sm text-muted-foreground">{leeg}</p>}
    </div>
  );
}

function Exploitatie({ naam, children }: { naam: string; children: React.ReactNode }) {
  return (
    <div className="mt-1">
      <p className="text-sm font-bold">{naam}</p>
      <ul className="divide-y divide-border/60">{children}</ul>
    </div>
  );
}

function Regel({ l, children }: { l: Learning; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 py-1.5 text-sm">
      <span className="tag tag--outlined shrink-0">{LEARNING_LABEL[l.onderwerp]}</span>
      <span className="min-w-0 flex-1">
        {l.tekst}
        {l.onderbouwing && <span className="block text-xs text-muted-foreground">{l.onderbouwing}</span>}
      </span>
      <span className="flex shrink-0 gap-1">{children}</span>
    </li>
  );
}

function Knop({ titel, onClick, bezig, children }: { titel: string; onClick: () => void; bezig: boolean; children: React.ReactNode }) {
  return (
    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClick} disabled={bezig} title={titel} aria-label={titel}>
      {bezig ? <Loader2 className="animate-spin" /> : children}
    </Button>
  );
}
