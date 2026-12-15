import pkg from "@/package.json";
import lock from "@/package-lock.json";

import { controleerPakketten, type Lockfile, type PackageJson, type PakketRapport } from "./pakketten";

/**
 * De pakketten van deze build: `package.json` en `package-lock.json` gaan mee in
 * de server-bundel, zodat de controle op Vercel weet wat er echt live draait.
 * Alleen voor de routes; de tests geven zelf een lockfile mee.
 */
export function controleerDezeBuild(): Promise<PakketRapport> {
  return controleerPakketten(pkg as PackageJson, lock as unknown as Lockfile);
}
