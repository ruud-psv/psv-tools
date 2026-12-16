"use client";

import { useState } from "react";
import { Ban, Loader2, RotateCcw, Wallet, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { amsterdamTijdstip, momentTekst, tijdKort, tijdstip, TIJDZONE, type PlanningSet } from "@/lib/yves/planning";
import { euroUitCenten, periodeTekst, type TijdelijkBudget } from "@/lib/yves/tijdelijk-budget";
import { cn } from "@/lib/utils";

export interface BudgetStand {
  lopend: TijdelijkBudget[];
  klaar: TijdelijkBudget[];
}

const KLAAR_LABEL: Record<string, { label: string; klasse: string }> = {
  teruggezet: { label: "Teruggezet", klasse: "text-success" },
  overgeslagen: { label: "Niet teruggezet", klasse: "text-warning" },
  mislukt: { label: "Mislukt", klasse: "text-error" },
  geannuleerd: { label: "Geannuleerd", klasse: "text-muted-foreground" },
};

/** Nu, als datum en tijd in Nederlandse tijd voor de invoervelden. */
function nuVelden(): { datum: string; tijd: string } {
  const d = new Date();
  return {
    datum: d.toLocaleDateString("en-CA", { timeZone: TIJDZONE }),
    tijd: d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: TIJDZONE }),
  };
}

/** De korte stand van een tijdelijk budget in de kop van de advertentieset. */
export function budgetKort(b: TijdelijkBudget, nu: Date): string {
  if (b.status === "verhoogd") {
    const tot = tijdstip(b.tot);
    return `Tijdelijk ${euroUitCenten(b.budget)} per dag, terug op ${tot === null ? b.tot : momentTekst(b.tot, nu).tekst}`;
  }
  const van = tijdstip(b.van);
  return `${euroUitCenten(b.budget)} per dag vanaf ${van === null ? b.van : tijdKort(van)}`;
}

/**
 * Het formulier voor een tijdelijk dagbudget op één advertentieset: bedrag,
 * begin en eind. Na bevestigen plant de server het in; de cron zet het budget
 * aan het begin en het eind.
 */
export function BudgetFormulier({
  set,
  onKlaar,
  onSluit,
}: {
  set: PlanningSet;
  onKlaar: (body: { budgetten?: BudgetStand }, tekst: string) => void;
  onSluit: () => void;
}) {
  const [euro, setEuro] = useState("");
  const [van, setVan] = useState({ datum: "", tijd: "09:00" });
  const [tot, setTot] = useState({ datum: "", tijd: "23:59" });
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  const bedrag = Number(euro.replace(",", "."));
  const vanTijd = van.datum ? amsterdamTijdstip(van.datum, van.tijd) : null;
  const totTijd = tot.datum ? amsterdamTijdstip(tot.datum, tot.tijd) : null;
  const klaarVoorVersturen = Number.isFinite(bedrag) && bedrag > 0 && vanTijd && totTijd;

  async function plan() {
    if (!klaarVoorVersturen || set.dagbudget === null) return;
    const centen = Math.round(bedrag * 100);
    const tekst = [
      `Tijdelijk budget voor ${set.naam}?`,
      `- ${periodeTekst({ budget: centen, van: vanTijd, tot: totTijd }, set.dagbudget)}`,
      "Er verandert nu nog niets bij Meta. PSV Tools zet het dagbudget aan het begin op het nieuwe bedrag (binnen vijf minuten) en aan het eind terug.",
      "Pas je het dagbudget tussendoor zelf aan, dan blijft dat staan en zet PSV Tools het niet terug.",
    ].join("\n");
    if (!window.confirm(tekst)) return;
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/yves/paid-ads/planning/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ advertentieset: set.id, euro: bedrag, van, tot }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Inplannen lukte niet.");
      onKlaar(body, `Tijdelijk budget ingepland voor ${set.naam}: ${periodeTekst(body.ingepland ?? { budget: centen, van: vanTijd, tot: totTijd }, set.dagbudget)}.`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Inplannen lukte niet.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-border bg-card px-4 py-3 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm">
          <span className="font-bold">Tijdelijk budget</span>
          <span className="text-muted-foreground">
            {" "}
            · nu {set.dagbudget !== null ? euroUitCenten(set.dagbudget) : "onbekend"} per dag. Na de periode gaat het
            vanzelf terug.
          </span>
        </p>
        <button type="button" onClick={onSluit} title="Sluiten" className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block font-heading text-xs uppercase tracking-wide">Dagbudget (€)</span>
          <Input inputMode="decimal" value={euro} onChange={(e) => setEuro(e.target.value)} placeholder="100" className="w-24 sm:w-28" />
        </label>
        <fieldset className="min-w-0 space-y-1">
          <legend className="font-heading text-xs uppercase tracking-wide">Van</legend>
          <div className="flex flex-wrap gap-2">
            <Input type="date" value={van.datum} onChange={(e) => setVan({ ...van, datum: e.target.value })} className="w-36 sm:w-40" />
            <Input type="time" value={van.tijd} onChange={(e) => setVan({ ...van, tijd: e.target.value })} className="w-24 sm:w-28" />
            <Button size="sm" variant="ghost" className="h-10" onClick={() => setVan(nuVelden())}>
              Nu
            </Button>
          </div>
        </fieldset>
        <fieldset className="min-w-0 space-y-1">
          <legend className="font-heading text-xs uppercase tracking-wide">Tot en met</legend>
          <div className="flex flex-wrap gap-2">
            <Input type="date" value={tot.datum} onChange={(e) => setTot({ ...tot, datum: e.target.value })} className="w-36 sm:w-40" />
            <Input type="time" value={tot.tijd} onChange={(e) => setTot({ ...tot, tijd: e.target.value })} className="w-24 sm:w-28" />
          </div>
        </fieldset>
        <Button size="sm" className="h-10" onClick={plan} disabled={!klaarVoorVersturen || bezig}>
          {bezig ? <Loader2 className="animate-spin" /> : <Wallet />}
          Inplannen
        </Button>
      </div>
      {((van.datum && !vanTijd) || (tot.datum && !totTijd)) && (
        <p className="text-xs text-error">Dit tijdstip bestaat niet. Kies een andere tijd.</p>
      )}
      {fout && <div className="alert alert--error text-sm">{fout}</div>}
    </div>
  );
}

/** De tijdelijke budgetten die gepland staan of lopen, met Annuleren of Nu terugzetten. */
export function LopendeBudgetten({
  lopend,
  nu,
  bezig,
  onAnnuleer,
}: {
  lopend: TijdelijkBudget[];
  nu: Date;
  bezig: boolean;
  onAnnuleer: (b: TijdelijkBudget) => void;
}) {
  if (!lopend.length) return null;
  return (
    <ul className="mt-1 divide-y divide-border">
      {lopend.map((b) => {
        const loopt = b.status === "verhoogd";
        const volgende = loopt ? b.tot : b.van;
        const m = momentTekst(volgende, nu);
        return (
          <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
            <span className={cn("flex basis-full items-center gap-1.5 sm:w-72 sm:basis-auto sm:shrink-0", m.binnenkort && "text-warning")}>
              <Wallet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span>
                {loopt ? "Loopt, terug op" : "Begint"} {m.tekst}
                {m.nog && <span className="text-xs"> · {m.nog}</span>}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{b.advertentieset}</span>
              <span className="block text-xs text-muted-foreground">
                {periodeTekst(b)} · ingepland door {b.door.split("@")[0]}
                {b.melding && b.pogingen ? ` · nog niet gelukt: ${b.melding}` : ""}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => onAnnuleer(b)} disabled={bezig}>
              {loopt ? <RotateCcw /> : <Ban />}
              {loopt ? "Nu terugzetten" : "Annuleren"}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** Een afgehandeld tijdelijk budget, voor "Afgelopen week". */
export function KlaarBudget({ b }: { b: TijdelijkBudget }) {
  const s = KLAAR_LABEL[b.status] ?? { label: b.status, klasse: "" };
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2">
      <span className={cn("basis-full font-bold sm:w-28 sm:basis-auto sm:shrink-0", s.klasse)}>{s.label}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">Budget {b.advertentieset}</span>
        <span className="block text-xs text-muted-foreground">
          {periodeTekst(b)}
          {b.melding ? ` · ${b.melding}` : ""}
        </span>
      </span>
    </li>
  );
}
