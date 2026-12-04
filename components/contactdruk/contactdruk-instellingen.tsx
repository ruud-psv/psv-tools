"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agendasAlsTekst, agendasUitTekst } from "@/lib/contactdruk/agenda";
import {
  LIMIETEN,
  doelgroepenAlsTekst,
  doelgroepenUitTekst,
  type ContactdrukInstellingen as Instellingen,
} from "@/lib/contactdruk/instellingen";

/**
 * Instellingen van Contactdruk, alleen voor admins, op de pagina zelf: de
 * doelgroepen, wat niet meetelt en de wedstrijdagenda's. De werkwijze van het
 * advies is een vaardigheid in Beheer > Assistent (koppeling
 * Asana-productiebord), net als alle andere vaardigheden.
 */

interface Concept {
  doelgroepen: string;
  nietMeetellen: string;
  agendas: string;
}

function naarConcept(v: Instellingen): Concept {
  return {
    doelgroepen: doelgroepenAlsTekst(v.doelgroepen),
    nietMeetellen: v.nietMeetellen.join("\n"),
    agendas: agendasAlsTekst(v.agendas),
  };
}

async function api<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/beheer/contactdruk", {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Er ging iets mis. Probeer het opnieuw.");
  return data as T;
}

function moment(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString("nl-NL", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
}

export function ContactdrukInstellingenPaneel({ onSluit, onOpgeslagen }: { onSluit: () => void; onOpgeslagen: () => void }) {
  const [opgeslagen, setOpgeslagen] = useState<Instellingen | null>(null);
  const [concept, setConcept] = useState<Concept | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [bezig, setBezig] = useState<"opslaan" | "terug" | null>(null);

  async function laad() {
    setFout(null);
    try {
      const { instellingen } = await api<{ instellingen: Instellingen }>();
      setOpgeslagen(instellingen);
      setConcept(naarConcept(instellingen));
    } catch (e) {
      setFout(e instanceof Error ? e.message : "Laden mislukt.");
    }
  }
  useEffect(() => {
    void laad();
  }, []);

  async function opslaan(e: FormEvent) {
    e.preventDefault();
    if (!concept) return;
    setBezig("opslaan");
    setFout(null);
    setMelding(null);
    try {
      const { instellingen } = await api<{ instellingen: Instellingen }>({
        method: "PUT",
        body: JSON.stringify({
          doelgroepen: doelgroepenUitTekst(concept.doelgroepen),
          nietMeetellen: concept.nietMeetellen.split("\n"),
          agendas: agendasUitTekst(concept.agendas),
        }),
      });
      setOpgeslagen(instellingen);
      setConcept(naarConcept(instellingen));
      setMelding("Opgeslagen. De week hieronder is opnieuw geladen.");
      onOpgeslagen();
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Opslaan mislukt.");
    } finally {
      setBezig(null);
    }
  }

  async function terug() {
    if (!window.confirm("Terug naar de standaardversie? Je eigen aanpassingen gaan verloren.")) return;
    setBezig("terug");
    setFout(null);
    setMelding(null);
    try {
      const { instellingen } = await api<{ instellingen: Instellingen }>({
        method: "DELETE",
      });
      setOpgeslagen(instellingen);
      setConcept(naarConcept(instellingen));
      setMelding("Terug naar de standaard.");
      onOpgeslagen();
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Terugzetten mislukt.");
    } finally {
      setBezig(null);
    }
  }

  if (!concept) {
    return fout ? (
      <div className="alert alert--error flex flex-wrap items-center justify-between gap-3">
        {fout}
        <Button variant="outline" size="sm" onClick={() => void laad()}>
          Opnieuw
        </Button>
      </div>
    ) : (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Laden…
      </div>
    );
  }

  const gewijzigd = opgeslagen && JSON.stringify(naarConcept(opgeslagen)) !== JSON.stringify(concept);

  return (
    <Card className="p-4 sm:p-5">
      <form onSubmit={opslaan} className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-heading text-xl uppercase">Instellingen</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Alleen voor admins. Hoe Claude de mails leest en verschuivingen voorstelt, staat in de vaardigheid{" "}
              <Link href="/dashboard/beheer?tab=assistent" className="underline">
                Contactdruk-advies
              </Link>{" "}
              (Beheer, Assistent). Zie je in het advies steeds dezelfde fout, pas die vaardigheid dan aan.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {opgeslagen?.bijgewerktOp
                ? `Gewijzigd ${moment(opgeslagen.bijgewerktOp)} door ${opgeslagen.bijgewerktDoor}`
                : "Standaardinstellingen"}
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Instellingen sluiten" onClick={onSluit}>
            <X />
          </Button>
        </div>

        <div className="form-group">
          <Label htmlFor="cd-doelgroepen" className="form-label">
            Doelgroepen
          </Label>
          <Textarea
            id="cd-doelgroepen"
            rows={8}
            value={concept.doelgroepen}
            onChange={(e) => setConcept({ ...concept, doelgroepen: e.target.value })}
            className="font-mono text-xs"
          />
          <p className="form-hint">
            Eén per regel, als <code>Naam: wie het zijn</code>. Dit zijn de rijen van &quot;Mails per fan per dag&quot;. Noem in
            de uitleg ook de overlap met andere groepen. Hooguit {LIMIETEN.doelgroepen}.
          </p>
        </div>

        <div className="form-group">
          <Label htmlFor="cd-niet" className="form-label">
            Niet meetellen
          </Label>
          <Textarea
            id="cd-niet"
            rows={3}
            value={concept.nietMeetellen}
            onChange={(e) => setConcept({ ...concept, nietMeetellen: e.target.value })}
            className="font-mono text-xs"
          />
          <p className="form-hint">
            Eén woord of stukje titel per regel. Een taak waarvan de naam dit bevat, staat niet op Contactdruk en gaat niet naar
            Claude. Hoofdletters maken niet uit.
          </p>
        </div>

        <div className="form-group">
          <Label htmlFor="cd-agendas" className="form-label">
            Wedstrijdagenda&apos;s
          </Label>
          <Textarea
            id="cd-agendas"
            rows={3}
            value={concept.agendas}
            onChange={(e) => setConcept({ ...concept, agendas: e.target.value })}
            className="font-mono text-xs"
          />
          <p className="form-hint">
            Eén per regel, als <code>PSV 1: link</code>, <code>Jong PSV: link</code> of <code>PSV Vrouwen: link</code>. De link
            naar een agenda (.ics of webcal), bijvoorbeeld van FotMob: open de teampagina, kies Synchroniseren naar kalender en
            kopieer de ICS-link. Hier komen de thuis- en uitwedstrijden vandaan; de thuiswedstrijden uit de ticketverkoop vullen
            aan.
          </p>
        </div>

        {fout && <p className="form-error">{fout}</p>}
        {melding && <div className="alert alert--success">{melding}</div>}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={bezig !== null || !gewijzigd} className="font-heading uppercase tracking-wide">
            {bezig === "opslaan" && <Loader2 className="animate-spin" />}
            Opslaan
          </Button>
          {gewijzigd && opgeslagen && (
            <Button type="button" variant="ghost" onClick={() => setConcept(naarConcept(opgeslagen))}>
              Wijzigingen weggooien
            </Button>
          )}
          {opgeslagen?.bijgewerktOp && (
            <Button type="button" variant="outline" onClick={() => void terug()} disabled={bezig !== null} className="ml-auto">
              {bezig === "terug" ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Terug naar standaard
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
