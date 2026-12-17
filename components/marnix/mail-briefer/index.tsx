"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, PenLine, RotateCcw, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LEGE_BRIEFING, heeftBlokBeelden, ontbreekt, templateVoor, type Briefing } from "@/lib/mail-briefer/brief";
import type { GemaakteTaak } from "@/lib/mail-briefer/asana";
import { keuzeVoorSoort, type TemplateKeuze } from "@/lib/mail-briefer/templates";
import { cn } from "@/lib/utils";

import { CopyGenerator } from "./generator";
import { StapCampagne } from "./stap-campagne";
import { StapPreview } from "./stap-preview";
import { StapVersturen } from "./stap-versturen";
import { BlokBeelden, CopyVelden, HeaderVeld, TemplateVeld, type TemplateBron } from "./velden";
import { leesJson, type Opties, type Voorbeeld, type Voorstel } from "./types";

/**
 * De Mail Briefer (test): in vier stappen van idee naar een complete
 * briefing in Asana, waar de automaat het concept in Maileon van maakt.
 * Zie `docs/mail-briefer.md`.
 */

const STAPPEN = ["Campagne", "Vormgeving", "Preview", "Briefing versturen"] as const;

function vandaagInNederland(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
}

export function MailBriefer() {
  const vandaag = useMemo(vandaagInNederland, []);
  const [briefing, setBriefing] = useState<Briefing>(LEGE_BRIEFING);
  const [stap, setStap] = useState(0);
  const [opties, setOpties] = useState<Opties | null>(null);
  const [optiesFout, setOptiesFout] = useState<string | null>(null);
  const [templateHandmatig, setTemplateHandmatig] = useState(false);
  const [schrijfwijze, setSchrijfwijze] = useState<"zelf" | "generator">("generator");
  const [voorbeeld, setVoorbeeld] = useState<Voorbeeld | null>(null);
  const [voorbeeldLaden, setVoorbeeldLaden] = useState(false);
  const [taak, setTaak] = useState<GemaakteTaak | null>(null);
  const [voorstel, setVoorstel] = useState<Voorstel | null>(null);
  // De omschrijving waarvoor de tekst al vanzelf is geschreven: niet nog een keer bij terugkomen in stap 2.
  const [automatischVoor, setAutomatischVoor] = useState<string | null>(null);

  const zet = useCallback((deel: Partial<Briefing>) => setBriefing((b) => ({ ...b, ...deel })), []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/marnix/mail-briefer/opties");
        const data = await leesJson<Opties>(res);
        if (!res.ok || data.error) throw new Error(data.error ?? "De keuzelijsten konden niet worden geladen.");
        setOpties(data);
      } catch (err) {
        setOptiesFout(err instanceof Error ? err.message : "De keuzelijsten konden niet worden geladen.");
      }
    })();
  }, []);

  // Het template komt uit het voorstel, of anders uit de exploitatie en de naam, tot de collega er zelf een kiest.
  const afgeleid = templateVoor(briefing);
  const automatisch = useMemo((): { keuze: TemplateKeuze; bron: TemplateBron } | null => {
    const lijst = opties?.templates ?? [];
    const uitVoorstel = voorstel?.templateNaam ? lijst.find((t) => t.naam === voorstel.templateNaam) : undefined;
    if (uitVoorstel) return { keuze: uitVoorstel, bron: "voorstel" };
    const uitRegels = keuzeVoorSoort(lijst, afgeleid);
    return uitRegels ? { keuze: uitRegels, bron: "exploitatie" } : null;
  }, [opties, voorstel, afgeleid]);
  useEffect(() => {
    if (!templateHandmatig) zet({ template: automatisch?.keuze.template ?? "", templateNaam: automatisch?.keuze.naam ?? "" });
  }, [automatisch, templateHandmatig, zet]);
  const templateBron: TemplateBron = templateHandmatig ? "zelf" : (automatisch?.bron ?? null);

  // Het voorbeeld vanaf stap 2, kort na de laatste wijziging.
  useEffect(() => {
    if (stap < 1 || taak) return;
    if (!briefing.template) {
      setVoorbeeld(null);
      return;
    }
    const controller = new AbortController();
    const wacht = setTimeout(async () => {
      setVoorbeeldLaden(true);
      try {
        const res = await fetch("/api/marnix/mail-briefer/voorbeeld", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ briefing }),
          signal: controller.signal,
        });
        const data = await leesJson<Voorbeeld>(res);
        if (res.ok && !data.error) setVoorbeeld(data);
      } catch {
        // Afgebroken of mislukt: het vorige voorbeeld blijft staan.
      } finally {
        if (!controller.signal.aborted) setVoorbeeldLaden(false);
      }
    }, 500);
    return () => {
      clearTimeout(wacht);
      controller.abort();
    };
  }, [briefing, stap, taak]);

  // Niet per ongeluk weg: de briefing wordt (nog) niet bewaard.
  const begonnen = Boolean(briefing.omschrijving || briefing.titel || briefing.tekst) && !taak;
  useEffect(() => {
    if (!begonnen) return;
    const waarschuw = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", waarschuw);
    return () => window.removeEventListener("beforeunload", waarschuw);
  }, [begonnen]);

  const mist = [ontbreekt(briefing, "campagne", vandaag), ontbreekt(briefing, "vormgeving"), [], []];
  const bereikbaar = (i: number) => mist.slice(0, i).every((m) => m.length === 0);
  const gaNaar = (i: number) => {
    if (taak || !bereikbaar(i)) return;
    setStap(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  function opnieuw() {
    setBriefing(LEGE_BRIEFING);
    setTemplateHandmatig(false);
    setVoorstel(null);
    setAutomatischVoor(null);
    setVoorbeeld(null);
    setTaak(null);
    setStap(0);
  }

  return (
    <div className="space-y-6">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAPPEN.map((naam, i) => {
          const klaar = i < stap && mist[i].length === 0;
          const actief = i === stap;
          return (
            <li key={naam}>
              <button
                type="button"
                onClick={() => gaNaar(i)}
                disabled={Boolean(taak) || !bereikbaar(i)}
                aria-current={actief ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md border-b-4 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed",
                  actief ? "border-psv-red-primary bg-card" : "border-border hover:bg-muted/50",
                  !bereikbaar(i) && "opacity-50"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-heading text-sm",
                    actief || klaar ? "bg-psv-red-primary text-white" : "bg-muted text-muted-foreground"
                  )}
                >
                  {klaar ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block font-heading text-xs uppercase tracking-wide text-muted-foreground">Stap {i + 1} van 4</span>
                  <span className="block truncate font-heading text-sm uppercase tracking-wide">{naam}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {optiesFout && <div className="alert alert--error mb-0">{optiesFout}</div>}
      {opties?.meldingen.map((m) => (
        <div key={m} className="alert alert--warning mb-0">
          {m}
        </div>
      ))}

      <Card>
        <CardContent className="pt-6">
          {stap === 0 && (
            <StapCampagne briefing={briefing} zet={zet} opties={opties} vandaag={vandaag} voorstel={voorstel} onVoorstel={setVoorstel} />
          )}

          {stap === 1 && (
            <div className="max-w-3xl space-y-8">
              <TemplateVeld
                briefing={briefing}
                opties={opties}
                bron={templateBron}
                onKies={(keuze) => {
                  setTemplateHandmatig(true);
                  zet({ template: keuze?.template ?? "", templateNaam: keuze?.naam ?? "" });
                }}
              />
              <HeaderVeld header={briefing.header} onHeader={(header) => zet({ header })} />
              <section className="space-y-4">
                <h2 className="text-xl">Copy</h2>
                <div className="inline-flex rounded-md border border-border p-1" role="tablist" aria-label="Hoe maak je de tekst?">
                  {(
                    [
                      ["generator", "Laat schrijven", Sparkles],
                      ["zelf", "Zelf schrijven", PenLine],
                    ] as const
                  ).map(([id, label, Icoon]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={schrijfwijze === id}
                      onClick={() => setSchrijfwijze(id)}
                      className={cn(
                        "flex items-center gap-2 rounded px-3 py-1.5 font-heading text-sm uppercase tracking-wide transition-colors",
                        schrijfwijze === id ? "bg-psv-red-primary text-white" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icoon className="h-4 w-4" /> {label}
                    </button>
                  ))}
                </div>
                {schrijfwijze === "generator" && (
                  <CopyGenerator
                    briefing={briefing}
                    zet={zet}
                    automatisch={
                      !briefing.tekst.trim() && !briefing.onderwerp.trim() && briefing.omschrijving.trim().length >= 10 && automatischVoor !== briefing.omschrijving.trim()
                    }
                    onAutomatisch={() => setAutomatischVoor(briefing.omschrijving.trim())}
                  />
                )}
                <CopyVelden briefing={briefing} zet={zet} />
              </section>
              {heeftBlokBeelden(briefing.template) && <BlokBeelden briefing={briefing} zet={zet} blokken={voorbeeld?.blokken ?? []} />}
            </div>
          )}

          {stap === 2 && <StapPreview briefing={briefing} zet={zet} voorbeeld={voorbeeld} laden={voorbeeldLaden} />}

          {stap === 3 && <StapVersturen briefing={briefing} voorbeeld={voorbeeld} taak={taak} onVerstuurd={setTaak} />}
        </CardContent>
      </Card>

      {taak ? (
        <Button type="button" variant="outline" onClick={opnieuw}>
          <RotateCcw /> Nieuwe briefing
        </Button>
      ) : (
        <div className="space-y-3">
          {mist[stap].length > 0 && (
            <div className="alert alert--info mb-0">
              <p className="font-bold">Nog in te vullen</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {mist[stap].map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="outline" onClick={() => gaNaar(stap - 1)} disabled={stap === 0}>
              <ArrowLeft /> Vorige
            </Button>
            {stap < STAPPEN.length - 1 && (
              <Button type="button" onClick={() => gaNaar(stap + 1)} disabled={mist[stap].length > 0}>
                Volgende: {STAPPEN[stap + 1]} <ArrowRight />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
