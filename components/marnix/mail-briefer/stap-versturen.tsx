"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { datumTekst, heeftBlokBeelden, templateInBrief, tijdTekst, type Briefing } from "@/lib/mail-briefer/brief";
import type { GemaakteTaak } from "@/lib/mail-briefer/asana";

import { Inbox, Punten } from "./stap-preview";
import { leesJson, type Voorbeeld } from "./types";

export function StapVersturen({
  briefing,
  voorbeeld,
  taak,
  onVerstuurd,
}: {
  briefing: Briefing;
  voorbeeld: Voorbeeld | null;
  taak: GemaakteTaak | null;
  onVerstuurd: (taak: GemaakteTaak) => void;
}) {
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const nodig = voorbeeld?.punten.filter((p) => p.soort === "nodig") ?? [];

  async function verstuur() {
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/versturen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefing }),
      });
      const data = await leesJson<{ taak: GemaakteTaak }>(res);
      if (!res.ok || !data.taak) throw new Error(data.error ?? "Versturen is mislukt.");
      onVerstuurd(data.taak);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Versturen is mislukt.");
    } finally {
      setBezig(false);
    }
  }

  if (taak) {
    return (
      <div className="space-y-4">
        <div className="alert alert--success mb-0">
          <p className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-5 w-5" /> Je briefing staat in Asana
          </p>
          <p className="mt-1">
            Binnen vijf minuten maakt PSV Tools er een concept van in Maileon, en zet het de voorbeeldlink als reactie in de taak. Digital Marketing
            doet daarna de doelgroep, de testmail en het inplannen.
          </p>
        </div>
        {taak.header === false && (
          <div className="alert alert--warning mb-0">De header kon niet als bijlage bij de taak. Zet hem er in Asana bij, met de naam header.jpg.</div>
        )}
        {taak.blokkenMislukt.length > 0 && (
          <div className="alert alert--warning mb-0">
            Het beeld van blok {taak.blokkenMislukt.join(", ")} kon niet als bijlage bij de taak. Zet het er in Asana bij, met de naam{" "}
            {taak.blokkenMislukt.map((n) => `blok-${n}.jpg`).join(", ")}.
          </div>
        )}
        <a href={taak.url} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center gap-2">
          Open in Asana <ExternalLink className="h-4 w-4" />
        </a>
        <p className="text-sm text-muted-foreground">{taak.naam}</p>
      </div>
    );
  }

  const blokBeelden = briefing.blokBeelden.filter(Boolean).length;
  const rijen: [string, string][] = [
    ["Naam", briefing.titel],
    ["Waarover", briefing.omschrijving.trim().length > 160 ? `${briefing.omschrijving.trim().slice(0, 160)}…` : briefing.omschrijving.trim()],
    ["Exploitatie", briefing.exploitaties.join(", ")],
    ["Template", templateInBrief(briefing)],
    ["Verzending", [datumTekst(briefing.verzenddatum), tijdTekst(briefing.verzendtijd)].filter(Boolean).join(", ")],
    ["Doelgroep", briefing.doelgroepen.join(", ")],
    ["Opt-in", briefing.optIn],
    ["Header", briefing.header ? (briefing.header.naam ?? "Eigen beeld") : "Standaardheader van het template"],
    ...(heeftBlokBeelden(briefing.template)
      ? ([["Blokbeelden", blokBeelden ? `${blokBeelden} eigen ${blokBeelden === 1 ? "beeld" : "beelden"}` : "Voorbeeldbeelden van het template"]] as [string, string][])
      : []),
    ["Knoppen", briefing.knoppen.map((k) => k.tekst).join(", ") || "Geen"],
  ];

  return (
    <div className="space-y-5">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        {rijen.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-heading uppercase tracking-wide text-muted-foreground">{k}</dt>
            <dd>{v || "-"}</dd>
          </div>
        ))}
      </dl>
      <Inbox onderwerp={briefing.onderwerp} previewTekst={briefing.previewTekst} />
      {voorbeeld && <Punten punten={voorbeeld.punten} />}

      <div className="alert alert--info mb-0">
        Testfase: de briefing komt in het Asana-testbord (TEST | Mail-automatisering Claude), niet in het productiebord. Er gaat niets naar fans.
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" onClick={verstuur} disabled={bezig || nodig.length > 0 || !voorbeeld}>
          {bezig ? <Loader2 className="animate-spin" /> : <Send />}
          Briefing versturen
        </Button>
        {nodig.length > 0 && <span className="text-sm text-error">Los eerst op wat er nog nodig is.</span>}
      </div>
      {fout && <div className="alert alert--error mb-0">{fout}</div>}
    </div>
  );
}
