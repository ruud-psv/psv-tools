"use client";

import { useState } from "react";
import { Check, Loader2, Send, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_KNOPPEN, datumTekst, schoneKnoptekst, splitsAfsluiting, tijdTekst, type Briefing, type Knop } from "@/lib/mail-briefer/brief";
import type { MailTekst } from "@/lib/mail-tekst/generator";
import { cn } from "@/lib/utils";

import { leesJson } from "./types";

interface Bericht {
  role: "user" | "assistant";
  content: string;
}

/**
 * De Mail tekst generator in de briefer: de keuzes uit stap 1 gaan vanzelf
 * mee. Je kiest een onderwerp en preview-tekst uit de voorstellen, en zet de
 * tekst in de velden; daarna pas je hem verder aan.
 */
export function CopyGenerator({ briefing, zet }: { briefing: Briefing; zet: (deel: Partial<Briefing>) => void }) {
  const [doel, setDoel] = useState("");
  const [cta, setCta] = useState("");
  const [input, setInput] = useState("");
  const [vervolg, setVervolg] = useState("");
  const [gesprek, setGesprek] = useState<Bericht[]>([]);
  const [mail, setMail] = useState<MailTekst | null>(null);
  const [onderwerp, setOnderwerp] = useState(0);
  const [preheader, setPreheader] = useState(0);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [gebruikt, setGebruikt] = useState(false);

  async function schrijf(conversation?: Bericht[]) {
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doel,
          cta,
          input,
          titel: briefing.titel,
          verzending: [datumTekst(briefing.verzenddatum), tijdTekst(briefing.verzendtijd)].filter(Boolean).join(", "),
          exploitaties: briefing.exploitaties,
          doelgroepen: briefing.doelgroepen,
          links: briefing.knoppen.map((k) => k.link).filter(Boolean).join(" "),
          ...(conversation && { conversation }),
        }),
      });
      const data = await leesJson<MailTekst>(res);
      if (!res.ok || data.error) throw new Error(data.error ?? "Het schrijven is mislukt.");
      setMail(data);
      setOnderwerp(0);
      setPreheader(0);
      setGebruikt(false);
      if (conversation) setGesprek(conversation);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Het schrijven is mislukt.");
    } finally {
      setBezig(false);
    }
  }

  function pasAan() {
    if (!mail || !vervolg.trim()) return;
    const conversation: Bericht[] = [...gesprek, { role: "assistant", content: JSON.stringify(mail) }, { role: "user", content: vervolg.trim() }];
    setVervolg("");
    void schrijf(conversation);
  }

  function gebruik() {
    if (!mail) return;
    const { tekst, afsluiting } = splitsAfsluiting(mail.email_plaintext_main);
    const teksten = [mail.cta_primary, mail.cta_secondary].map((t) => schoneKnoptekst(t)).filter(Boolean).slice(0, MAX_KNOPPEN);
    // De links die je al had blijven staan; anders de links die de copywriter gebruikte.
    const knoppen: Knop[] = teksten.map((t, i) => ({ tekst: t, link: briefing.knoppen[i]?.link || mail.links_used[i]?.url || "" }));
    zet({
      onderwerp: mail.subject_lines[onderwerp] ?? briefing.onderwerp,
      previewTekst: mail.preheaders[preheader] ?? briefing.previewTekst,
      tekst,
      afsluiting: afsluiting || briefing.afsluiting,
      ...(knoppen.length && { knoppen }),
    });
    setGebruikt(true);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="mb-doel">Doel van de mail</Label>
          <Input id="mb-doel" value={doel} onChange={(e) => setDoel(e.target.value)} placeholder="Tickets verkopen voor PSV - Ajax" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mb-cta">Omschrijf de knop</Label>
          <Input id="mb-cta" value={cta} onChange={(e) => setCta(e.target.value)} placeholder="Koop tickets" />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="mb-input">Wat moet erin?</Label>
        <Textarea
          id="mb-input"
          rows={4}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Plak hier alles wat de tekst nodig heeft: datum en tijd van de wedstrijd, prijzen, voorwaarden. Hoe meer, hoe beter."
        />
        <p className="form-hint">Exploitatie, doelgroep en verzenddatum uit stap 1 gaan vanzelf mee.</p>
      </div>
      <Button type="button" onClick={() => void schrijf()} disabled={bezig || !doel.trim() || !cta.trim()}>
        {bezig ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {mail ? "Opnieuw schrijven" : "Schrijf de mail"}
      </Button>
      {bezig && <p className="text-sm text-muted-foreground">Schrijven en nalopen op het Rood-Witte Boekje duurt meestal 20 tot 40 seconden.</p>}
      {fout && <div className="alert alert--error mb-0">{fout}</div>}

      {mail && !bezig && (
        <div className="space-y-4 rounded-md border border-border p-4">
          <Keuze titel="Kies een onderwerp" opties={mail.subject_lines} gekozen={onderwerp} onKies={setOnderwerp} naam="mb-gen-onderwerp" />
          <Keuze titel="Kies een preview-tekst" opties={mail.preheaders} gekozen={preheader} onKies={setPreheader} naam="mb-gen-preheader" />
          <div>
            <p className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Tekst</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{mail.email_plaintext_main}</p>
            {(mail.cta_primary || mail.cta_secondary) && (
              <p className="mt-2 text-sm">
                <span className="font-bold">Knoppen:</span> {[mail.cta_primary, mail.cta_secondary].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={gebruik}>
              <Check /> Zet in de velden
            </Button>
            {gebruikt && <span className="text-sm text-success">Staat in de velden hieronder. Pas hem daar verder aan.</span>}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input value={vervolg} onChange={(e) => setVervolg(e.target.value)} placeholder="Wat moet er anders? Bijvoorbeeld: korter, of een andere knop" aria-label="Wat moet er anders?" onKeyDown={(e) => e.key === "Enter" && pasAan()} />
            <Button type="button" variant="outline" onClick={pasAan} disabled={!vervolg.trim()}>
              <Send /> Pas aan
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Keuze({ titel, opties, gekozen, onKies, naam }: { titel: string; opties: string[]; gekozen: number; onKies: (i: number) => void; naam: string }) {
  if (!opties.length) return null;
  return (
    <fieldset className="space-y-1">
      <legend className="font-heading text-xs uppercase tracking-wide text-muted-foreground">{titel}</legend>
      {opties.map((o, i) => (
        <label key={i} className={cn("flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 text-sm normal-case", i === gekozen && "bg-muted")}>
          <input type="radio" name={naam} checked={i === gekozen} onChange={() => onKies(i)} className="mt-1 w-auto" />
          <span className="font-text text-foreground">{o}</span>
        </label>
      ))}
    </fieldset>
  );
}
