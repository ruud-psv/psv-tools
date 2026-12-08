"use client";

import { useState } from "react";
import { AlertCircle, Loader2, Play, Square, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Voortgang } from "@/lib/enquete-moeheid/ophalen";
import { datum, getal, tijdstip, vraag } from "./opmaak";

/**
 * Stap 2: de data ophalen. De job loopt op de server door, ook als deze
 * pagina dicht is; de pagina toont alleen de voortgang.
 */

const FASE: Record<string, string> = {
  ontvangers: "ontvangers",
  klikken: "unieke clickers",
  afmeldingen: "afmeldingen",
  afronden: "samenvoegen en dekking tellen",
};

const STATUS: Record<Voortgang["status"], { tekst: string; klasse: string }> = {
  leeg: { tekst: "Nog niet gestart", klasse: "tag tag--outlined" },
  bezig: { tekst: "Bezig", klasse: "tag" },
  klaar: { tekst: "Klaar", klasse: "tag tag--black" },
  gestopt: { tekst: "Gestopt", klasse: "tag tag--gold" },
  fout: { tekst: "Fout", klasse: "tag" },
};

export function StapOphalen({
  voortgang: v,
  nogNietOpgehaald,
  heeftLijst,
  onVoortgang,
  verversen,
}: {
  voortgang: Voortgang;
  /** Aangevinkt, maar nog niet opgehaald. */
  nogNietOpgehaald: number;
  heeftLijst: boolean;
  onVoortgang: () => void;
  verversen: () => Promise<void>;
}) {
  const [bezig, setBezig] = useState<"start" | "stop" | "wis" | null>(null);
  const [fout, setFout] = useState<string | null>(null);

  async function actie(soort: "start" | "stop") {
    setBezig(soort);
    setFout(null);
    try {
      await vraag("/api/marnix/enquete-moeheid/ophalen", { method: "POST", body: JSON.stringify({ actie: soort }) });
      onVoortgang();
      await verversen();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(null);
    }
  }

  async function wis() {
    if (!window.confirm("Alle ruwe data (contact-ID's van ontvangers, clickers, afmeldingen en de tracking-lijst) wissen? De gevonden mailings, je keuzes en de laatste uitkomst blijven staan.")) return;
    setBezig("wis");
    setFout(null);
    try {
      await vraag("/api/marnix/enquete-moeheid/ruwe-data", { method: "DELETE" });
      await verversen();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(null);
    }
  }

  const deel = v.huidig?.paginas ? Math.min(1, v.huidig.pagina / v.huidig.paginas) : 0;
  const totaal = v.mailingsTotaal + 1;
  const klaar = v.mailingsKlaar + (v.afmeldingenTotaal ? 1 : 0);
  const percentage = v.status === "klaar" ? 100 : Math.round(((klaar + (v.huidig ? deel / 3 : 0)) / Math.max(totaal, 1)) * 100);
  const kanStarten = v.status !== "bezig" || v.vastgelopen;
  const status = STATUS[v.status];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className={status.klasse}>{v.vastgelopen ? "Lijkt vastgelopen" : status.tekst}</span>
        {v.status !== "leeg" && (
          <span className="text-sm text-muted-foreground">
            {getal(v.mailingsKlaar)} van {getal(v.mailingsTotaal)} mailings opgehaald
            {v.afmeldingenTotaal ? ` · ${getal(v.afmeldingenTotaal.aantal)} afmeldingen sinds ${v.afmeldingenTotaal.vanaf}` : ""}
          </span>
        )}
      </div>

      {v.status !== "leeg" && <Progress value={percentage} aria-label="Voortgang ophalen" />}

      {v.huidig && v.status === "bezig" && (
        <p className="text-sm">
          {v.huidig.doel === "totaal" ? (
            <>Alle afmeldingen sinds de startdatum</>
          ) : (
            <>
              Mailing <b>{v.huidig.nummer}</b> van {v.mailingsTotaal} (ID {v.huidig.doel})
            </>
          )}{" "}
          · {FASE[v.huidig.fase]}
          {v.huidig.fase !== "afronden" && (
            <>
              {" "}
              · pagina <b>{getal(v.huidig.pagina)}</b> van {v.huidig.paginas ? getal(v.huidig.paginas) : "?"}
            </>
          )}
        </p>
      )}

      {v.status !== "leeg" && (
        <p className="text-xs text-muted-foreground">
          Gestart {tijdstip(v.gestartOp)} · laatste teken van leven {tijdstip(v.bijgewerkt)} · {getal(v.runs)} runs ·{" "}
          {getal(v.verzoeken)} API-calls · {getal(v.teVeel)} keer &ldquo;te veel verzoeken&rdquo; (429) · {getal(v.opnieuw)} keer
          opnieuw geprobeerd
        </p>
      )}

      {v.vastgelopen && (
        <p className="alert alert--warning mb-0 text-sm">
          Er is al een paar minuten geen run actief. Klik op Hervat om verder te gaan waar hij was; afgeronde mailings worden
          overgeslagen.
        </p>
      )}
      {v.status === "fout" && v.fout && (
        <div className="alert alert--error mb-0 flex items-start gap-2 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {v.fout} Hervat gaat verder waar hij was.
          </p>
        </div>
      )}
      {v.status === "klaar" && nogNietOpgehaald > 0 && (
        <p className="alert alert--info mb-0 text-sm">
          {nogNietOpgehaald} aangevinkte {nogNietOpgehaald === 1 ? "mailing is" : "mailings zijn"} nog niet opgehaald. Start het
          ophalen opnieuw om ze erbij te halen.
        </p>
      )}
      {fout && <p className="alert alert--error mb-0 text-sm">{fout}</p>}

      <div className="flex flex-wrap gap-2">
        {kanStarten && (
          <Button onClick={() => actie("start")} disabled={bezig !== null || !heeftLijst}>
            {bezig === "start" ? <Loader2 className="animate-spin" /> : <Play />}
            {v.status === "leeg" ? "Start ophalen" : v.status === "klaar" ? "Ophalen bijwerken" : "Hervat"}
          </Button>
        )}
        {v.status === "bezig" && !v.vastgelopen && (
          <Button variant="secondary" onClick={() => actie("stop")} disabled={bezig !== null}>
            {bezig === "stop" ? <Loader2 className="animate-spin" /> : <Square />} Stop
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Het ophalen loopt op de server door, ook als je deze pagina sluit. Per mailing: alle ontvangers, de unieke clickers zonder
        anonieme clicks en de afmeldingen, plus de totalen voor de dekking. Daarna één keer alle afmeldingen sinds de startdatum.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">
          {v.ruwVanaf
            ? `Ruwe data (gepseudonimiseerde contact-ID's) staat er sinds ${datum(v.ruwVanaf)} en wordt op ${datum(v.wistOp)} vanzelf gewist.`
            : "Er staat geen ruwe data."}{" "}
          E-mailadressen worden nooit opgeslagen.
        </p>
        <Button variant="ghost" size="sm" onClick={wis} disabled={bezig !== null || !v.ruwVanaf || (v.loopt && v.status === "bezig")}>
          {bezig === "wis" ? <Loader2 className="animate-spin" /> : <Trash2 />} Wis ruwe data
        </Button>
      </div>
    </div>
  );
}
