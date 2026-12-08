"use client";

import { useState } from "react";
import { Loader2, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProefUitkomst } from "@/lib/enquete-moeheid/types";
import { getal, vraag } from "./opmaak";

/**
 * Eén echte aanroep per endpoint voor een bekende mailing, om de werkelijke
 * XML-structuur van Maileon vast te leggen. De waarden zijn vervangen door
 * hun soort: er staan geen contactgegevens in.
 */
export function ApiProef() {
  const [mailingId, setMailingId] = useState("");
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [uitkomst, setUitkomst] = useState<{ mailingId: number; uitkomsten: ProefUitkomst[]; verzoeken: number } | null>(null);

  async function draai() {
    setBezig(true);
    setFout(null);
    try {
      setUitkomst(await vraag(`/api/marnix/enquete-moeheid/proef?mailingId=${encodeURIComponent(mailingId.trim())}`));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  }

  return (
    <details className="accordion">
      <summary>API-proef: XML-structuur vastleggen</summary>
      <div className="accordion__content space-y-4 text-sm">
        <p className="text-muted-foreground">
          Doe per endpoint één echte aanroep met een bekende mailing en bekijk de structuur van het antwoord. Handig om na te gaan
          of de parsers kloppen voordat je alles ophaalt. Waarden zijn vervangen door hun soort (‹getal›, ‹e-mail›, …).
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="em-proef">Mailing-ID</Label>
            <Input id="em-proef" inputMode="numeric" value={mailingId} onChange={(e) => setMailingId(e.target.value)} className="w-40" />
          </div>
          <Button onClick={draai} disabled={bezig || !/^\d+$/.test(mailingId.trim())}>
            {bezig ? <Loader2 className="animate-spin" /> : <Play />} Proef
          </Button>
        </div>
        {fout && <p className="alert alert--error mb-0">{fout}</p>}
        {uitkomst && (
          <div className="space-y-3">
            <p className="text-muted-foreground">
              Mailing {uitkomst.mailingId} · {getal(uitkomst.verzoeken)} API-calls
            </p>
            {uitkomst.uitkomsten.map((u) => (
              <div key={u.naam + u.params} className="border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={u.fout ? "tag" : "tag tag--black"}>{u.status ?? "fout"}</span>
                  <b>{u.naam}</b>
                  <code className="text-xs text-muted-foreground">
                    GET {u.pad}
                    {u.params ? `?${u.params}` : ""}
                  </code>
                </div>
                {(u.paginas !== null || u.items !== null) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    X-Pages: {u.paginas ?? "–"} · X-Items: {u.items ?? "–"}
                  </p>
                )}
                {u.fout && <p className="mt-2 text-error">{u.fout}</p>}
                {u.structuur && <pre className="mt-2 max-h-64 overflow-auto bg-psv-offWhite p-2 text-xs leading-relaxed">{u.structuur}</pre>}
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
