import { leesTijd } from "./codering";
import type {
  AnalyseInstellingen,
  AnalyseInvoer,
  AnalyseResultaat,
  BVariant,
  Dekking,
  Headline,
  ModelUitkomst,
  Populatie,
  Regressie,
  RijA,
  RijB,
  RijD,
  TabelB2,
} from "./types";

/**
 * Stap 3: de analyse, een port van `cmd_analyze` uit de referentie-
 * implementatie (`enquete_moeheid.py` in de bouwbrief). Puur: de data komt
 * binnen, aggregaten gaan eruit. Geen contact-ID's in het resultaat.
 *
 * Waarom niet gewoon "wie meer enquêtes krijgt, klikt minder"? Dat vergelijkt
 * verschillende mensen: wie veel enquêtes krijgt is betrokkener (selectie), en
 * wie afhaakt meldt zich af en krijgt er geen meer (uitval). De headline komt
 * daarom uit model 2: dezelfde persoon vergeleken met zichzelf, gecorrigeerd
 * per mailing. Tabel A (de naïeve vergelijking) staat er alleen ter
 * vergelijking bij.
 *
 * Werkt met getypte arrays, zodat miljoenen ontvangers in één serverless run
 * passen.
 */

export const DEKKING_GRENS = 0.8;
export const RESTVARIANTIE_GRENS = 0.02;
const TOL = 1e-8;
const MAX_ITER = 2000;
const Z = 1.96;

/* ---------- Opmaak voor de headline ---------- */

function nl(n: number, decimalen = 2): string {
  return n
    .toLocaleString("nl-NL", { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen })
    .replace("-", "−");
}

export function maakHeadline(regressie: Regressie | null): Headline {
  if (!regressie || regressie.rijen === 0) {
    return { soort: "te-weinig-data", tekst: "Te weinig contacten met 2 of meer enquêtemails voor een regressie." };
  }
  if (regressie.restvariantie < RESTVARIANTIE_GRENS || !regressie.model2) {
    return {
      soort: "niet-betrouwbaar",
      tekst:
        "Niet betrouwbaar te bepalen: vrijwel iedereen kreeg dezelfde enquêtes in dezelfde volgorde, " +
        "waardoor het volgnummer samenvalt met welke mailing het was en wanneer iemand instroomde.",
    };
  }
  const m = regressie.model2;
  const bi = `(95%-BI ${nl(m.laagPp)} tot ${nl(m.hoogPp)})`;
  if (m.hoogPp < 0) {
    return { soort: "daling", tekst: `Per extra eerder ontvangen enquêtemail daalt de click-kans met ${nl(-m.pp)} pp ${bi}.` };
  }
  if (m.laagPp > 0) {
    return { soort: "stijging", tekst: `Per extra eerder ontvangen enquêtemail stijgt de click-kans met ${nl(m.pp)} pp ${bi}.` };
  }
  return { soort: "geen-effect", tekst: `Geen significant effect: ${nl(m.pp)} pp per extra eerder ontvangen enquêtemail ${bi}.` };
}

/* ---------- Dekking (§6.1) ---------- */

export function berekenDekking(invoer: AnalyseInvoer): Dekking {
  const metaPer = new Map(invoer.metas.map((m) => [m.mailingId, m]));
  const perMailing = invoer.mailings.map((m) => {
    const meta = metaPer.get(m.mailingId);
    const deel = (a: number | null | undefined, b: number | null | undefined) => (a != null && b ? a / b : null);
    return {
      mailingId: m.mailingId,
      scheduleTime: m.scheduleTime,
      name: m.name,
      subject: m.subject,
      opgehaald: Boolean(meta),
      recipientsApiCount: meta?.recipientsApiCount ?? null,
      recipientsWithId: meta?.recipientsWithId ?? null,
      uniqueClickersAll: meta?.uniqueClickersAll ?? null,
      clickersWithId: meta?.clickersWithId ?? null,
      ctrIdentificeerbaar: deel(meta?.clickersWithId, meta?.recipientsWithId),
      ctrTotaal: deel(meta?.uniqueClickersAll, meta?.recipientsApiCount),
    };
  });

  // Zoals pandas' sum: ontbrekende waarden tellen als 0.
  const som = (veld: "recipientsApiCount" | "recipientsWithId" | "uniqueClickersAll" | "clickersWithId") =>
    perMailing.reduce((acc, m) => acc + (m[veld] ?? 0), 0);
  const recApi = som("recipientsApiCount");
  const recId = som("recipientsWithId");
  const clkAll = som("uniqueClickersAll");
  const clkId = som("clickersWithId");

  let ontvangersMetId: number | null = null;
  let clickersMetId: number | null = null;
  let ratio: number | null = null;
  if (recApi && clkAll) {
    ontvangersMetId = recId / recApi;
    clickersMetId = clkId / clkAll;
    ratio = recId ? clkId / recId / (clkAll / recApi) : null;
  }
  return {
    perMailing,
    ontvangersMetId,
    clickersMetId,
    ratio,
    totaalOntvangers: recApi,
    totaalClickers: clkAll,
    waarschuwing: ratio !== null && ratio < DEKKING_GRENS,
  };
}

/* ---------- Regressie (§6.6) ---------- */

function aantallen(groep: Int32Array, n: number): Float64Array {
  const cnt = new Float64Array(n);
  for (let i = 0; i < groep.length; i++) cnt[groep[i]] += 1;
  return cnt;
}

/** x min het groepsgemiddelde. */
export function demeanEenRichting(v: Float64Array, groep: Int32Array, n: number): Float64Array {
  const cnt = aantallen(groep, n);
  const som = new Float64Array(n);
  for (let i = 0; i < v.length; i++) som[groep[i]] += v[i];
  const uit = new Float64Array(v.length);
  for (let i = 0; i < v.length; i++) uit[i] = v[i] - som[groep[i]] / cnt[groep[i]];
  return uit;
}

/**
 * Alternating projections: afwisselend het contactgemiddelde en het
 * mailinggemiddelde eraf, tot beide kleiner zijn dan `tol`.
 */
export function demeanTweeRichtingen(
  v: Float64Array,
  c1: Int32Array,
  n1: number,
  c2: Int32Array,
  n2: number,
  tol = TOL,
  maxIter = MAX_ITER
): { uit: Float64Array; iteraties: number } {
  const cnt1 = aantallen(c1, n1);
  const cnt2 = aantallen(c2, n2);
  const m1 = new Float64Array(n1);
  const m2 = new Float64Array(n2);
  const uit = Float64Array.from(v);
  const len = uit.length;
  for (let iter = 0; iter < maxIter; iter++) {
    m1.fill(0);
    for (let i = 0; i < len; i++) m1[c1[i]] += uit[i];
    let max1 = 0;
    for (let g = 0; g < n1; g++) {
      m1[g] /= cnt1[g];
      const a = Math.abs(m1[g]);
      if (a > max1) max1 = a;
    }
    for (let i = 0; i < len; i++) uit[i] -= m1[c1[i]];

    m2.fill(0);
    for (let i = 0; i < len; i++) m2[c2[i]] += uit[i];
    let max2 = 0;
    for (let g = 0; g < n2; g++) {
      m2[g] /= cnt2[g];
      const a = Math.abs(m2[g]);
      if (a > max2) max2 = a;
    }
    for (let i = 0; i < len; i++) uit[i] -= m2[c2[i]];

    if (Math.max(max1, max2) < tol) return { uit, iteraties: iter + 1 };
  }
  return { uit, iteraties: maxIter };
}

/** β = Σx̃ỹ / Σx̃², met een standaardfout geclusterd per contact. */
export function helling(xt: Float64Array, yt: Float64Array, clusters: Int32Array, nClusters: number): { beta: number; se: number } | null {
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < xt.length; i++) {
    sxx += xt[i] * xt[i];
    sxy += xt[i] * yt[i];
  }
  if (sxx <= 1e-12) return null;
  const beta = sxy / sxx;
  const g = new Float64Array(nClusters);
  for (let i = 0; i < xt.length; i++) g[clusters[i]] += xt[i] * (yt[i] - beta * xt[i]);
  let gg = 0;
  for (let i = 0; i < nClusters; i++) gg += g[i] * g[i];
  const variantie = ((gg / (sxx * sxx)) * nClusters) / Math.max(nClusters - 1, 1);
  return { beta, se: Math.sqrt(variantie) };
}

function variantie(v: Float64Array): number {
  if (v.length === 0) return 0;
  let som = 0;
  for (let i = 0; i < v.length; i++) som += v[i];
  const gem = som / v.length;
  let kw = 0;
  for (let i = 0; i < v.length; i++) kw += (v[i] - gem) ** 2;
  return kw / v.length;
}

function alsModel(r: { beta: number; se: number } | null): ModelUitkomst | null {
  if (!r) return null;
  return { pp: r.beta * 100, sePp: r.se * 100, laagPp: (r.beta - Z * r.se) * 100, hoogPp: (r.beta + Z * r.se) * 100 };
}

/**
 * Lineair kansmodel: klik (0/1) op volgnummer k, alleen contacten met 2+
 * enquêtemails. Model 1 met mailing-vaste effecten, model 2 (de headline) met
 * contact- én mailing-vaste effecten.
 */
export function regressie(
  rijen: { contact: Int32Array; mailing: Int32Array; k: Int32Array; clicked: Uint8Array },
  selectie: Int32Array
): Regressie | null {
  const n = selectie.length;
  if (n === 0) return null;

  // Groepen opnieuw nummeren in volgorde van voorkomen (zoals pandas.factorize).
  const hernummer = (bron: Int32Array) => {
    const codes = new Int32Array(n);
    const nieuw = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const oud = bron[selectie[i]];
      let c = nieuw.get(oud);
      if (c === undefined) {
        c = nieuw.size;
        nieuw.set(oud, c);
      }
      codes[i] = c;
    }
    return { codes, aantal: nieuw.size };
  };
  const contact = hernummer(rijen.contact);
  const mailing = hernummer(rijen.mailing);

  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = rijen.k[selectie[i]];
    y[i] = rijen.clicked[selectie[i]];
  }

  const r1 = helling(
    demeanEenRichting(x, mailing.codes, mailing.aantal),
    demeanEenRichting(y, mailing.codes, mailing.aantal),
    contact.codes,
    contact.aantal
  );
  const dx = demeanTweeRichtingen(x, contact.codes, contact.aantal, mailing.codes, mailing.aantal);
  const dy = demeanTweeRichtingen(y, contact.codes, contact.aantal, mailing.codes, mailing.aantal);
  const r2 = helling(dx.uit, dy.uit, contact.codes, contact.aantal);
  const varX = variantie(x);

  return {
    rijen: n,
    contacten: contact.aantal,
    model1: alsModel(r1),
    model2: alsModel(r2),
    iteraties: Math.max(dx.iteraties, dy.iteraties),
    restvariantie: varX > 0 ? variantie(dx.uit) / varX : 0,
  };
}

/* ---------- Basisdataset en tabellen (§6.2–6.5) ---------- */

function mediaan(waarden: number[]): number | null {
  if (waarden.length === 0) return null;
  const s = [...waarden].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function analyseer(invoer: AnalyseInvoer, instellingen: AnalyseInstellingen, nu = new Date()): AnalyseResultaat {
  const start = Date.now();
  const { cohortMin, maxK } = instellingen;
  const dekking = berekenDekking(invoer);

  // Alleen aangevinkte mailings met data, in de volgorde van de lijst.
  const gekozen = new Map(invoer.mailings.map((m) => [m.mailingId, m]));
  const data = invoer.data.filter((d) => gekozen.has(d.mailingId));

  // 1–5: ontvangers per mailing, ontdubbeld, met tijd, klik en afmelding.
  let totaal = 0;
  for (const d of data) totaal += d.contacts.length;
  const rContact = new Int32Array(totaal);
  const rMailing = new Int32Array(totaal);
  const rTs = new Float64Array(totaal);
  const rClicked = new Uint8Array(totaal);
  const rUnsub = new Uint8Array(totaal);
  const mailingIds: number[] = [];
  const contactIndex = new Map<number, number>();
  const contactIds: number[] = [];
  let contactenVoorTracking = 0;
  const voorTracking = invoer.tracking ? new Set<number>() : null;

  let n = 0;
  data.forEach((d, mi) => {
    mailingIds.push(d.mailingId);
    const sched = leesTijd(gekozen.get(d.mailingId)!.scheduleTime);
    let eerste = Infinity;
    for (let i = 0; i < d.ts.length; i++) if (d.ts[i] < eerste) eerste = d.ts[i];
    const klik = new Set(Array.from(d.clicks));
    const afm = new Set(Array.from(d.unsubs));
    const gezien = new Set<number>();
    for (let i = 0; i < d.contacts.length; i++) {
      const id = d.contacts[i];
      if (gezien.has(id)) continue;
      gezien.add(id);
      if (invoer.tracking) {
        voorTracking!.add(id);
        if (!invoer.tracking.has(id)) continue;
      }
      let ci = contactIndex.get(id);
      if (ci === undefined) {
        ci = contactIds.length;
        contactIndex.set(id, ci);
        contactIds.push(id);
      }
      let t = d.ts[i];
      if (Number.isNaN(t)) t = Number.isNaN(sched) ? (Number.isFinite(eerste) ? eerste : Infinity) : sched;
      rContact[n] = ci;
      rMailing[n] = mi;
      rTs[n] = t;
      rClicked[n] = klik.has(id) ? 1 : 0;
      rUnsub[n] = afm.has(id) ? 1 : 0;
      n++;
    }
  });
  contactenVoorTracking = voorTracking ? voorTracking.size : contactIds.length;
  const nContacten = contactIds.length;

  // 6: per contact sorteren op tijd en mailing-ID; volgnummer k en totaal n_total.
  const perContact = new Int32Array(nContacten + 1);
  for (let i = 0; i < n; i++) perContact[rContact[i] + 1] += 1;
  for (let c = 0; c < nContacten; c++) perContact[c + 1] += perContact[c];
  const volgorde = new Int32Array(n);
  const vul = perContact.slice(0, nContacten);
  for (let i = 0; i < n; i++) volgorde[vul[rContact[i]]++] = i;

  const k = new Int32Array(n);
  const nTotal = new Int32Array(n);
  const dagenTussen: number[] = [];
  for (let c = 0; c < nContacten; c++) {
    const van = perContact[c];
    const tot = perContact[c + 1];
    // Insertion sort: een contact heeft maar een handvol enquêtemails.
    for (let a = van + 1; a < tot; a++) {
      const rij = volgorde[a];
      let b = a - 1;
      while (
        b >= van &&
        (rTs[volgorde[b]] > rTs[rij] || (rTs[volgorde[b]] === rTs[rij] && mailingIds[rMailing[volgorde[b]]] > mailingIds[rMailing[rij]]))
      ) {
        volgorde[b + 1] = volgorde[b];
        b--;
      }
      volgorde[b + 1] = rij;
    }
    for (let a = van; a < tot; a++) {
      k[volgorde[a]] = a - van + 1;
      nTotal[volgorde[a]] = tot - van;
      if (a > van) {
        const verschil = rTs[volgorde[a]] - rTs[volgorde[a - 1]];
        if (Number.isFinite(verschil)) dagenTussen.push(Math.floor(verschil / 86_400_000));
      }
    }
  }
  const kCap = (i: number) => Math.min(k[i], maxK);
  const nCap = (i: number) => Math.min(nTotal[i], maxK);

  // Tabel D: afmeldingen per volgnummer, op de volledige populatie.
  const dPer = new Map<number, { ontvangen: number; afmeldingen: number }>();
  for (let i = 0; i < n; i++) {
    const r = dPer.get(kCap(i)) ?? { ontvangen: 0, afmeldingen: 0 };
    r.ontvangen += 1;
    r.afmeldingen += rUnsub[i];
    dPer.set(kCap(i), r);
  }
  const tabelD: RijD[] = [...dPer.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([kc, r]) => ({ kCap: kc, ...r, afmeldratioPct: (r.afmeldingen / r.ontvangen) * 100 }));

  // §6.4: populatie voor de click-analyse.
  const uitsluiten = new Uint8Array(nContacten);
  let uitgesloten = 0;
  if (instellingen.afmeldersUitsluiten) {
    const markeer = (id: number) => {
      const ci = contactIndex.get(id);
      if (ci !== undefined && !uitsluiten[ci]) {
        uitsluiten[ci] = 1;
        uitgesloten++;
      }
    };
    for (let i = 0; i < invoer.unsubsAll.length; i++) markeer(invoer.unsubsAll[i]);
    for (const d of data) for (let i = 0; i < d.unsubs.length; i++) markeer(d.unsubs[i]);
  }
  // In de volgorde contact, tijd, mailing — zoals de gesorteerde tabel in Python.
  const inD: number[] = [];
  for (let a = 0; a < n; a++) if (!uitsluiten[rContact[volgorde[a]]]) inD.push(volgorde[a]);
  const dRijen = Int32Array.from(inD);
  const nMailings = mailingIds.length;

  const mKlik = new Float64Array(nMailings);
  const mAantal = new Float64Array(nMailings);
  for (const i of dRijen) {
    mKlik[rMailing[i]] += rClicked[i];
    mAantal[rMailing[i]] += 1;
  }
  const afwijking = (i: number) => (rClicked[i] - mKlik[rMailing[i]] / mAantal[rMailing[i]]) * 100;
  const mailingsInD = mAantal.reduce((acc, a) => acc + (a > 0 ? 1 : 0), 0);

  // Tabel A (naïef): eerst per contact, dan per totaal aantal ontvangen.
  const cKlik = new Float64Array(nContacten);
  const cOntv = new Float64Array(nContacten);
  const cNCap = new Int32Array(nContacten);
  for (const i of dRijen) {
    cKlik[rContact[i]] += rClicked[i];
    cOntv[rContact[i]] += 1;
    cNCap[rContact[i]] = nCap(i);
  }
  const aPer = new Map<number, { contacten: number; ontvangen: number; clicks: number; somCtr: number }>();
  let contactenInD = 0;
  for (let c = 0; c < nContacten; c++) {
    if (cOntv[c] === 0) continue;
    contactenInD++;
    const r = aPer.get(cNCap[c]) ?? { contacten: 0, ontvangen: 0, clicks: 0, somCtr: 0 };
    r.contacten += 1;
    r.ontvangen += cOntv[c];
    r.clicks += cKlik[c];
    r.somCtr += cKlik[c] / cOntv[c];
    aPer.set(cNCap[c], r);
  }
  const tabelA: RijA[] = [...aPer.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([nc, r]) => ({
      nCap: nc,
      contacten: r.contacten,
      ontvangen: r.ontvangen,
      clicks: r.clicks,
      gemCtrPerContactPct: (r.somCtr / r.contacten) * 100,
      ctrGepooldPct: (r.clicks / r.ontvangen) * 100,
    }));

  // Tabel B: per volgnummer, alle contacten en het cohort.
  type Som = { ontvangen: number; klik: number; afw: number };
  const telOp = (m: Map<number, Som>, sleutel: number, i: number) => {
    const r = m.get(sleutel) ?? { ontvangen: 0, klik: 0, afw: 0 };
    r.ontvangen += 1;
    r.klik += rClicked[i];
    r.afw += afwijking(i);
    m.set(sleutel, r);
  };
  const bAlle = new Map<number, Som>();
  const bCohort = new Map<number, Som>();
  for (const i of dRijen) {
    telOp(bAlle, kCap(i), i);
    if (nTotal[i] >= cohortMin && k[i] <= cohortMin) telOp(bCohort, k[i], i);
  }
  const variant = (r: Som): BVariant => ({ ontvangen: r.ontvangen, ctrPct: (r.klik / r.ontvangen) * 100, afwijkingPp: r.afw / r.ontvangen });
  const tabelB: RijB[] = [...bAlle.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([kc, r]) => ({ kCap: kc, alle: variant(r), cohort: bCohort.has(kc) ? variant(bCohort.get(kc)!) : null }));

  // Tabel B2: rij = totaal ontvangen, kolom = volgnummer.
  const b2 = new Map<string, { klik: number; aantal: number }>();
  const rijSet = new Set<number>();
  const kolomSet = new Set<number>();
  for (const i of dRijen) {
    const sleutel = `${nCap(i)}:${kCap(i)}`;
    const r = b2.get(sleutel) ?? { klik: 0, aantal: 0 };
    r.klik += rClicked[i];
    r.aantal += 1;
    b2.set(sleutel, r);
    rijSet.add(nCap(i));
    kolomSet.add(kCap(i));
  }
  const rijenB2 = [...rijSet].sort((a, b) => a - b);
  const kolommenB2 = [...kolomSet].sort((a, b) => a - b);
  const tabelB2: TabelB2 = {
    rijen: rijenB2,
    kolommen: kolommenB2,
    waarden: rijenB2.map((nc) =>
      kolommenB2.map((kc) => {
        const r = b2.get(`${nc}:${kc}`);
        return r ? (r.klik / r.aantal) * 100 : null;
      })
    ),
  };

  // Regressie: alleen contacten met 2+ enquêtemails.
  const selectie = Int32Array.from(inD.filter((i) => nTotal[i] >= 2));
  const reg = regressie({ contact: rContact, mailing: rMailing, k, clicked: rClicked }, selectie);

  const populatie: Populatie = {
    mailingsMetData: data.length,
    mailingsZonderData: invoer.mailings.length - data.length,
    contactenVolledig: nContacten,
    ontvangenVolledig: n,
    tracking: invoer.tracking ? { voor: contactenVoorTracking, na: nContacten } : null,
    afmeldersUitgesloten: uitgesloten,
    contacten: contactenInD,
    ontvangen: dRijen.length,
    mailings: mailingsInD,
    mediaanDagenTussen: mediaan(dagenTussen),
  };

  return {
    berekendOp: nu.toISOString(),
    instellingen,
    dekking,
    populatie,
    tabelA,
    tabelB,
    tabelB2,
    tabelD,
    regressie: reg,
    headline: maakHeadline(reg),
    duurMs: Date.now() - start,
  };
}

/** Instellingen uit een verzoek, binnen redelijke grenzen. */
export function leesInstellingen(invoer: unknown): AnalyseInstellingen {
  const i = (invoer && typeof invoer === "object" ? invoer : {}) as Record<string, unknown>;
  const geheel = (v: unknown, standaard: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : standaard;
  };
  return {
    cohortMin: geheel(i.cohortMin, 3, 2, 30),
    maxK: geheel(i.maxK, 10, 2, 50),
    afmeldersUitsluiten: i.afmeldersUitsluiten === undefined ? true : Boolean(i.afmeldersUitsluiten),
  };
}
