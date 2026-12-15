import { controleerAlles, type ControleUitslag } from "./controle";
import { meetBlob, type OpslagMeting } from "./meting";
import type { PakketRapport } from "./pakketten";
import type { Env } from "./status";
import type { ArchitectuurStore } from "./store";

/**
 * Meten en controleren, voor de nachtelijke cron en de knoppen in Beheer.
 * Een fout in het ene stopt het andere niet. Pakketten controleren kan alleen
 * met `deps.pakketten` (de routes geven `controleerDezeBuild` mee).
 */
export async function voerUit(
  store: ArchitectuurStore,
  env: Env,
  wat: { meten?: boolean; controleren?: boolean; pakketten?: boolean },
  deps: {
    meet?: () => Promise<OpslagMeting>;
    controleer?: typeof controleerAlles;
    pakketten?: () => Promise<PakketRapport>;
  } = {}
): Promise<{ meting?: OpslagMeting; controle?: ControleUitslag; pakketten?: PakketRapport; fouten: string[] }> {
  const fouten: string[] = [];
  const uit: { meting?: OpslagMeting; controle?: ControleUitslag; pakketten?: PakketRapport; fouten: string[] } = { fouten };

  if (wat.controleren) {
    try {
      const vorig = await store.leesControle().catch(() => ({}));
      uit.controle = await (deps.controleer ?? controleerAlles)(env, vorig);
      await store.bewaarControle(uit.controle);
    } catch (err) {
      fouten.push(`Controleren mislukt: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (wat.meten) {
    try {
      uit.meting = await (deps.meet ?? (() => meetBlob()))();
      await store.bewaarMeting(uit.meting);
    } catch (err) {
      fouten.push(`Meten mislukt: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (wat.pakketten) {
    try {
      if (!deps.pakketten) throw new Error("geen bron voor de pakketten");
      uit.pakketten = await deps.pakketten();
      await store.bewaarPakketten(uit.pakketten);
      fouten.push(...uit.pakketten.fouten);
    } catch (err) {
      fouten.push(`Pakketten controleren mislukt: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return uit;
}
