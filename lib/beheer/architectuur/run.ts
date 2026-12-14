import { controleerAlles, type ControleUitslag } from "./controle";
import { meetBlob, type OpslagMeting } from "./meting";
import type { Env } from "./status";
import type { ArchitectuurStore } from "./store";

/**
 * Meten en controleren, voor de nachtelijke cron en de knoppen in Beheer.
 * Een fout in het ene stopt het andere niet.
 */
export async function voerUit(
  store: ArchitectuurStore,
  env: Env,
  wat: { meten?: boolean; controleren?: boolean },
  deps: { meet?: () => Promise<OpslagMeting>; controleer?: typeof controleerAlles } = {}
): Promise<{ meting?: OpslagMeting; controle?: ControleUitslag; fouten: string[] }> {
  const fouten: string[] = [];
  const uit: { meting?: OpslagMeting; controle?: ControleUitslag; fouten: string[] } = { fouten };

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

  return uit;
}
