"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MailingsBestand } from "@/lib/enquete-moeheid/ophalen";
import { STANDAARD_START, STANDAARD_TREFWOORDEN } from "@/lib/enquete-moeheid/types";
import { getal, tijdstip, verzenddatum, vraag } from "./opmaak";

/**
 * Stap 1: mailings zoeken en nalopen. Elke vink wordt meteen bewaard (de hele
 * set, zodat snel klikken niets kwijtraakt) en blijft staan tussen sessies.
 */

export function StapZoeken({
  bestand,
  opgehaald,
  onBestand,
}: {
  bestand: MailingsBestand | null;
  opgehaald: Set<number>;
  onBestand: (b: MailingsBestand) => void;
}) {
  const [startDatum, setStartDatum] = useState(bestand?.zoek.startDatum ?? STANDAARD_START);
  const [eindDatum, setEindDatum] = useState(bestand?.zoek.eindDatum ?? "");
  const [trefwoorden, setTrefwoorden] = useState((bestand?.zoek.trefwoorden ?? STANDAARD_TREFWOORDEN).join(", "));
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [opslaan, setOpslaan] = useState<"rust" | "bezig" | "klaar" | "fout">("rust");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function zoek() {
    setBezig(true);
    setFout(null);
    try {
      onBestand(
        await vraag<MailingsBestand>("/api/marnix/enquete-moeheid/zoeken", {
          method: "POST",
          body: JSON.stringify({ startDatum, eindDatum, trefwoorden }),
        })
      );
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  }

  function zetInclude(volgende: MailingsBestand) {
    onBestand(volgende);
    setOpslaan("bezig");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        await vraag("/api/marnix/enquete-moeheid/mailings", {
          method: "PUT",
          body: JSON.stringify({ include: volgende.mailings.filter((m) => m.include).map((m) => m.mailingId) }),
        });
        setOpslaan("klaar");
      } catch {
        setOpslaan("fout");
      }
    }, 400);
  }

  const wissel = (id: number) =>
    bestand && zetInclude({ ...bestand, mailings: bestand.mailings.map((m) => (m.mailingId === id ? { ...m, include: !m.include } : m)) });
  const alles = (aan: boolean) => bestand && zetInclude({ ...bestand, mailings: bestand.mailings.map((m) => ({ ...m, include: aan })) });

  const samenvatting = useMemo(() => {
    const aan = bestand?.mailings.filter((m) => m.include) ?? [];
    const ontvangers = aan.reduce((s, m) => s + (m.recipients ?? 0), 0);
    return { aan: aan.length, ontvangers, calls: Math.ceil(ontvangers / 1000) + aan.length * 6 };
  }, [bestand]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[10rem_10rem_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="em-start">Startdatum</Label>
          <Input id="em-start" type="date" value={startDatum} onChange={(e) => setStartDatum(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="em-eind">Einddatum</Label>
          <Input id="em-eind" type="date" value={eindDatum} onChange={(e) => setEindDatum(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="em-trefwoorden">Trefwoorden</Label>
          <Input id="em-trefwoorden" value={trefwoorden} onChange={(e) => setTrefwoorden(e.target.value)} placeholder="enquete, onderzoek" />
        </div>
        <Button onClick={zoek} disabled={bezig || !startDatum}>
          {bezig ? <Loader2 className="animate-spin" /> : <Search />} Zoek mailings
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Zo vroeg mogelijk beginnen: enquêtes van vóór de startdatum tellen niet mee in het volgnummer. Einddatum leeg = tot nu; de
        einddatum telt zelf mee. Trefwoorden met komma&apos;s; hoofdletters en accenten maken niet uit (Enquête = enquete). Gezocht
        wordt op de naam van alle verstuurde mailings en via Maileon op het onderwerp.
      </p>
      {bezig && <p className="text-sm text-muted-foreground">Bezig met zoeken in Maileon. Dit kan een minuut duren.</p>}
      {fout && (
        <div className="alert alert--error flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm">{fout}</p>
        </div>
      )}

      {bestand && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Gezocht op {tijdstip(bestand.gezochtOp)} ({bestand.zoek.startDatum} tot {bestand.zoek.eindDatum ?? "nu"}, trefwoorden:{" "}
            {bestand.zoek.trefwoorden.join(", ")}): {getal(bestand.verstuurd)} verstuurde mailings bekeken,{" "}
            <b className="text-foreground">{bestand.mailings.length} treffers</b>.
          </p>
          {bestand.meldingen.map((m) => (
            <p key={m} className="alert alert--warning mb-0 text-sm">
              {m}
            </p>
          ))}
          <p className="alert alert--info mb-0 text-sm">
            Loop de lijst na en vink valse treffers uit. Vooral &ldquo;onderzoek&rdquo; geeft er veel (nieuwsbriefkoppen,
            &ldquo;onderzoek stadionuitbreiding&rdquo;). Trigger- en automation-mailings komen ook mee: beslis zelf of ze erin horen.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <b>{samenvatting.aan}</b> van {bestand.mailings.length} aangevinkt · ~{getal(samenvatting.ontvangers)} ontvangers · ~
              {getal(samenvatting.calls)} API-calls om op te halen
            </p>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {opslaan === "bezig" && "Opslaan…"}
                {opslaan === "klaar" && (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Check className="h-3.5 w-3.5" /> Opgeslagen
                  </span>
                )}
                {opslaan === "fout" && <span className="text-error">Niet opgeslagen</span>}
              </span>
              <Button variant="ghost" size="sm" onClick={() => alles(true)}>
                Alles aan
              </Button>
              <Button variant="ghost" size="sm" onClick={() => alles(false)}>
                Alles uit
              </Button>
            </div>
          </div>

          <div className="max-h-[32rem] overflow-auto border border-border">
            <table className="w-full min-w-[56rem] border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b border-border">
                  {["Mee", "Verzonden", "ID", "Type", "Naam", "Onderwerp", "Treffer", "Ontvangers", "Data"].map((k) => (
                    <th key={k} className="px-2 py-2 text-left font-heading text-xs uppercase tracking-wide text-muted-foreground">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bestand.mailings.map((m) => (
                  <tr key={m.mailingId} className={`border-b border-border/60 ${m.include ? "" : "text-muted-foreground"}`}>
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={m.include}
                        onChange={() => wissel(m.mailingId)}
                        aria-label={`${m.name} meenemen`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">
                      {m.datumOnbekend ? <span className="tag tag--gold text-xs">Datum onbekend</span> : verzenddatum(m.scheduleTime)}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums">{m.mailingId}</td>
                    <td className="px-2 py-1.5">{m.type === "regular" ? "regulier" : <span className="tag tag--black text-xs">{m.type}</span>}</td>
                    <td className="max-w-[18rem] px-2 py-1.5">{m.name}</td>
                    <td className="max-w-[18rem] px-2 py-1.5">{m.subject || <span className="text-muted-foreground">–</span>}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-xs">
                      {[m.matchName && "naam", m.matchSubject && "onderwerp"].filter(Boolean).join(" + ")}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{getal(m.recipients)}</td>
                    <td className="px-2 py-1.5 text-xs">{opgehaald.has(m.mailingId) ? "opgehaald" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
