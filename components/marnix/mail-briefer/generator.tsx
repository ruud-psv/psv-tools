"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Send, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_KNOPPEN,
  datumTekst,
  schoneKnoptekst,
  splitsAfsluiting,
  tijdTekst,
  zonderAfmeldregel,
  type Briefing,
  type Knop,
} from "@/lib/mail-briefer/brief";
import type { MailTekst } from "@/lib/mail-tekst/generator";
import { cn } from "@/lib/utils";

import { leesJson } from "./types";

interface Bericht {
  role: "user" | "assistant";
  content: string;
}

/**
 * De Mail tekst generator in de briefer: de basis is wat de collega in stap 1
 * over de mail vertelde, en de keuzes uit stap 1 gaan vanzelf mee. Met
 * `automatisch` schrijft hij bij het openen meteen en zet hij de tekst in de
 * lege velden; daarna kies je een ander onderwerp of pas je hem aan.
 */
export function CopyGenerator({
  briefing,
  zet,
  automatisch = false,
  onAutomatisch,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  automatisch?: boolean;
  onAutomatisch?: () => void;
}) {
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
  // De nieuwste briefing, voor als het schrijven klaar is: de collega kan intussen zelf iets hebben getypt.
  const laatste = useRef(briefing);
  laatste.current = briefing;
  const gestart = useRef(false);

  useEffect(() => {
    if (!automatisch || gestart.current) return;
    gestart.current = true;
    onAutomatisch?.();
    void schrijf(undefined, true);
    // Alleen bij het openen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function schrijf(conversation?: Bericht[], vulIn = false) {
    setBezig(true);
    setFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doel: briefing.omschrijving,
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
      const nu = laatste.current;
      if (vulIn && !nu.tekst.trim() && !nu.onderwerp.trim()) gebruik(data, 0, 0);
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

  function gebruik(m: MailTekst | null = mail, o = onderwerp, p = preheader) {
    if (!m) return;
    const b = laatste.current;
    // De afmeldregel staat al in de footer van het template: `splitsAfsluiting` haalt hem eruit.
    const { tekst, afsluiting } = splitsAfsluiting(m.email_plaintext_main);
    const teksten = [m.cta_primary, m.cta_secondary].map((t) => schoneKnoptekst(t)).filter(Boolean).slice(0, MAX_KNOPPEN);
    // De links die je al had blijven staan; anders de links die de copywriter gebruikte.
    const knoppen: Knop[] = teksten.map((t, i) => ({ tekst: t, link: b.knoppen[i]?.link || m.links_used[i]?.url || "" }));
    zet({
      onderwerp: m.subject_lines[o] ?? b.onderwerp,
      previewTekst: m.preheaders[p] ?? b.previewTekst,
      tekst,
      afsluiting: afsluiting || zonderAfmeldregel(b.afsluiting),
      ...(knoppen.length && { knoppen }),
    });
    setGebruikt(true);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
        <p className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Uit stap 1</p>
        <p className="mt-1 line-clamp-4 whitespace-pre-wrap">{briefing.omschrijving.trim() || "(nog geen omschrijving)"}</p>
        <p className="form-hint mt-1">Exploitatie, doelgroep en verzenddatum gaan ook mee.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_1.5fr]">
        <div className="space-y-2">
          <Label htmlFor="mb-cta">Knop (mag leeg)</Label>
          <Input id="mb-cta" value={cta} onChange={(e) => setCta(e.target.value)} placeholder="Koop tickets" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mb-input">Nog iets erbij? (mag leeg)</Label>
          <Textarea
            id="mb-input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Prijzen, voorwaarden, praktische informatie die niet in je omschrijving staat"
          />
        </div>
      </div>
      <Button type="button" onClick={() => void schrijf()} disabled={bezig || !briefing.omschrijving.trim()}>
        {bezig ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {mail ? "Opnieuw schrijven" : "Schrijf de tekst"}
      </Button>
      {bezig && <p className="text-sm text-muted-foreground">Schrijven en nalopen op het Rood-Witte Boekje duurt meestal 20 tot 40 seconden.</p>}
      {fout && <div className="alert alert--error mb-0">{fout}</div>}

      {mail && !bezig && (
        <div className="space-y-4 rounded-md border border-border p-4">
          <Keuze
            titel="Kies een onderwerp"
            opties={mail.subject_lines}
            gekozen={onderwerp}
            naam="mb-gen-onderwerp"
            onKies={(i) => {
              setOnderwerp(i);
              // Staat de tekst al in de velden, dan wisselt alleen het onderwerp mee.
              if (gebruikt) zet({ onderwerp: mail.subject_lines[i] });
            }}
          />
          <Keuze
            titel="Kies een preview-tekst"
            opties={mail.preheaders}
            gekozen={preheader}
            naam="mb-gen-preheader"
            onKies={(i) => {
              setPreheader(i);
              if (gebruikt) zet({ previewTekst: mail.preheaders[i] });
            }}
          />
          <div>
            <p className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Tekst</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{zonderAfmeldregel(mail.email_plaintext_main)}</p>
            {(mail.cta_primary || mail.cta_secondary) && (
              <p className="mt-2 text-sm">
                <span className="font-bold">Knoppen:</span> {[mail.cta_primary, mail.cta_secondary].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => gebruik()}>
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
