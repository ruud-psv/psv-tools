"use client";

import { useRef, useState } from "react";
import { BarChart3, FileUp, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deltaCodeer } from "@/lib/enquete-moeheid/codering";
import type { TrackingInfo } from "@/lib/enquete-moeheid/server";
import { leesTrackingCsv } from "@/lib/enquete-moeheid/tracking";
import { STANDAARD_INSTELLINGEN, type AnalyseInstellingen, type AnalyseResultaat } from "@/lib/enquete-moeheid/types";
import { getal, tijdstip, vraag } from "./opmaak";
import { Resultaat } from "./resultaat";

/**
 * Stap 3: instellingen, de optionele tracking-lijst en de analyse. De
 * berekening draait op de server; hier komen alleen aggregaten terug.
 */

export function StapAnalyse({
  resultaat,
  tracking,
  kanAnalyseren,
  onResultaat,
  onTracking,
}: {
  resultaat: AnalyseResultaat | null;
  tracking: TrackingInfo | null;
  kanAnalyseren: boolean;
  onResultaat: (r: AnalyseResultaat) => void;
  onTracking: (t: TrackingInfo | null) => void;
}) {
  const [instellingen, setInstellingen] = useState<AnalyseInstellingen>(resultaat?.instellingen ?? STANDAARD_INSTELLINGEN);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ bezig: boolean; melding: string | null; fout: boolean }>({ bezig: false, melding: null, fout: false });
  const bestandRef = useRef<HTMLInputElement>(null);

  async function analyseer() {
    setBezig(true);
    setFout(null);
    try {
      onResultaat(await vraag<AnalyseResultaat>("/api/marnix/enquete-moeheid/analyse", { method: "POST", body: JSON.stringify(instellingen) }));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  }

  async function kiesBestand(bestand: File | undefined) {
    if (!bestand) return;
    setUpload({ bezig: true, melding: null, fout: false });
    try {
      const lijst = leesTrackingCsv(await bestand.text());
      if (lijst.ids.length === 0) throw new Error("Geen contact-ID's gevonden. Gebruik een CSV met een kolom contact_id.");
      // Alleen de ID's gaan naar de server, oplopend en als delta: compact genoeg voor 400.000 contacten.
      const { tracking: nieuw } = await vraag<{ tracking: TrackingInfo }>("/api/marnix/enquete-moeheid/tracking", {
        method: "POST",
        body: JSON.stringify({ ids: deltaCodeer(lijst.ids), bestandsnaam: bestand.name, overgeslagen: lijst.overgeslagen }),
      });
      onTracking(nieuw);
      setUpload({
        bezig: false,
        fout: false,
        melding: `${getal(lijst.ids.length)} contact-ID's uit kolom "${lijst.kolom}"${lijst.overgeslagen ? `; ${getal(lijst.overgeslagen)} regels overgeslagen` : ""}. Analyseer opnieuw om de lijst te gebruiken.`,
      });
    } catch (err) {
      setUpload({ bezig: false, fout: true, melding: err instanceof Error ? err.message : String(err) });
    } finally {
      if (bestandRef.current) bestandRef.current.value = "";
    }
  }

  async function verwijderTracking() {
    try {
      await vraag("/api/marnix/enquete-moeheid/tracking", { method: "DELETE" });
      onTracking(null);
      setUpload({ bezig: false, fout: false, melding: "Lijst verwijderd. Analyseer opnieuw om alle contacten mee te nemen." });
    } catch (err) {
      setUpload({ bezig: false, fout: true, melding: err instanceof Error ? err.message : String(err) });
    }
  }

  const getalVeld = (sleutel: "cohortMin" | "maxK", label: string, hint: string, min: number, max: number) => (
    <div className="space-y-1.5">
      <Label htmlFor={`em-${sleutel}`}>{label}</Label>
      <Input
        id={`em-${sleutel}`}
        type="number"
        min={min}
        max={max}
        value={instellingen[sleutel]}
        onChange={(e) => setInstellingen({ ...instellingen, [sleutel]: Number(e.target.value) })}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {getalVeld("cohortMin", "Cohort-minimum", "Cohort = contacten met minstens zoveel enquêtemails, alleen hun eerste zoveel.", 2, 30)}
        {getalVeld("maxK", "Max. volgnummer in tabellen", "Hogere waarden worden samengevoegd (10 = 10+).", 2, 50)}
        <div role="group" aria-labelledby="em-afmelders" className="space-y-1.5">
          <span id="em-afmelders" className="font-heading text-sm uppercase leading-none tracking-wide">
            Afmelders
          </span>
          <label className="flex items-center gap-2 pt-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={instellingen.afmeldersUitsluiten}
              onChange={(e) => setInstellingen({ ...instellingen, afmeldersUitsluiten: e.target.checked })}
            />
            Afmelders uitsluiten
          </label>
          <p className="text-xs text-muted-foreground">Maileon anonimiseert de clicks van afmelders.</p>
        </div>
      </div>

      <div className="space-y-2 border border-border p-4">
        <p className="label">Tracking-contacten (optioneel)</p>
        <p className="text-sm text-muted-foreground">
          CSV met een kolom <code>contact_id</code>, bijvoorbeeld een export van de contacten met tracking-toestemming (DOI+). Is er
          een lijst, dan gaat de analyse alleen over die contacten. Nodig als de dekking een waarschuwing geeft.
        </p>
        {tracking && (
          <p className="text-sm">
            In gebruik: <b>{getal(tracking.aantal)}</b> contacten uit {tracking.bestandsnaam} (geüpload {tijdstip(tracking.geuploadOp)}).
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input ref={bestandRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={(e) => kiesBestand(e.target.files?.[0])} />
          <Button variant="outline" size="sm" onClick={() => bestandRef.current?.click()} disabled={upload.bezig}>
            {upload.bezig ? <Loader2 className="animate-spin" /> : <FileUp />} {tracking ? "Andere lijst" : "Upload lijst"}
          </Button>
          {tracking && (
            <Button variant="ghost" size="sm" onClick={verwijderTracking}>
              <X /> Verwijder lijst
            </Button>
          )}
        </div>
        {upload.melding && <p className={`text-sm ${upload.fout ? "text-error" : "text-muted-foreground"}`}>{upload.melding}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={analyseer} disabled={bezig || !kanAnalyseren}>
          {bezig ? <Loader2 className="animate-spin" /> : <BarChart3 />} {resultaat ? "Opnieuw analyseren" : "Analyseer"}
        </Button>
        {bezig && <span className="text-sm text-muted-foreground">Bezig met rekenen op de server. Bij miljoenen ontvangers duurt dit even.</span>}
        {!kanAnalyseren && <span className="text-sm text-muted-foreground">Haal eerst de data van minstens één mailing op.</span>}
      </div>
      {fout && <p className="alert alert--error mb-0 text-sm">{fout}</p>}

      {resultaat && <Resultaat r={resultaat} />}
    </div>
  );
}
