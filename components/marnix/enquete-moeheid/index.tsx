"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Overzicht } from "@/lib/enquete-moeheid/server";
import { ApiProef } from "./api-proef";
import { vraag } from "./opmaak";
import { StapAnalyse } from "./stap-analyse";
import { StapOphalen } from "./stap-ophalen";
import { StapZoeken } from "./stap-zoeken";

/**
 * Testpagina Enquêtemoeheid: neemt de click rate af naarmate een contact meer
 * enquête- of onderzoeksmails ontvangt? Drie stappen: mailings zoeken en
 * nalopen, data ophalen (achtergrondjob), analyseren. Server:
 * `app/api/marnix/enquete-moeheid/*`; uitleg in `docs/enquete-moeheid.md`.
 */

const POLL_MS = 4000;

function Stap({ nummer, titel, children }: { nummer: number; titel: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <p className="label text-muted-foreground">Stap {nummer}</p>
        <CardTitle>{titel}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function EnqueteMoeheid() {
  const [overzicht, setOverzicht] = useState<Overzicht | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [poll, setPoll] = useState(0);

  const laad = useCallback(async () => {
    try {
      setOverzicht(await vraag<Overzicht>("/api/marnix/enquete-moeheid"));
      setFout(null);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void laad();
  }, [laad]);

  // Zolang het ophalen loopt: elke paar seconden de voortgang verversen.
  const loopt = overzicht?.voortgang.status === "bezig" && !overzicht.voortgang.vastgelopen;
  useEffect(() => {
    if (!loopt && poll === 0) return;
    const t = setInterval(() => void laad(), POLL_MS);
    const stop = setTimeout(() => setPoll(0), 30_000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [loopt, poll, laad]);

  const opgehaald = useMemo(() => new Set(overzicht?.opgehaald ?? []), [overzicht?.opgehaald]);
  const nogNietOpgehaald = (overzicht?.zoek?.mailings ?? []).filter((m) => m.include && !opgehaald.has(m.mailingId)).length;
  const kanAnalyseren = (overzicht?.zoek?.mailings ?? []).some((m) => m.include && opgehaald.has(m.mailingId));

  if (!overzicht) {
    return fout ? (
      <div className="alert alert--error flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>{fout}</p>
      </div>
    ) : (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Laden…
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {!overzicht.sleutel.ingesteld && (
        <p className="alert alert--error">
          Er staat geen Maileon-sleutel in Vercel. Zet <code>MAILEON_API_KEY_ENQUETE</code> (een sleutel met alleen GET-rechten op
          Mailings en Reports) of gebruik <code>MAILEON_API_KEY</code>.
        </p>
      )}
      {overzicht.verlopenGewist && (
        <p className="alert alert--info">De ruwe data was ouder dan 30 dagen en is gewist. Haal de data opnieuw op om te analyseren.</p>
      )}
      {fout && <p className="alert alert--error">{fout}</p>}

      <Stap nummer={1} titel="Mailings zoeken en nalopen">
        <StapZoeken
          bestand={overzicht.zoek}
          opgehaald={opgehaald}
          onBestand={(zoek) => setOverzicht((o) => (o ? { ...o, zoek } : o))}
        />
      </Stap>

      <Stap nummer={2} titel="Data ophalen">
        <StapOphalen
          voortgang={overzicht.voortgang}
          nogNietOpgehaald={nogNietOpgehaald}
          heeftLijst={Boolean(overzicht.zoek?.mailings.some((m) => m.include))}
          onVoortgang={() => setPoll((p) => p + 1)}
          verversen={laad}
        />
      </Stap>

      <Stap nummer={3} titel="Analyse">
        <StapAnalyse
          resultaat={overzicht.resultaat}
          tracking={overzicht.tracking}
          kanAnalyseren={kanAnalyseren}
          onResultaat={(resultaat) => setOverzicht((o) => (o ? { ...o, resultaat } : o))}
          onTracking={(tracking) => setOverzicht((o) => (o ? { ...o, tracking } : o))}
        />
      </Stap>

      <ApiProef />
    </div>
  );
}
