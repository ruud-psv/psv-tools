/**
 * Codes van kaartjes lezen (OCR). De tekstherkenning zelf draait in de
 * browser (Tesseract); hier staat het rekenwerk eromheen, puur en te testen:
 *
 * 1. `lichteGebieden`: waar op de foto zit waarschijnlijk het kaartje? Een
 *    kaartje is een licht vlak; OCR op de hele foto leest vooral ruis, op
 *    een uitsnede van het kaartje wel de code.
 * 2. `zoekCode`: wat de OCR las, vergelijken met de codes van het event.
 *    OCR verwisselt makkelijk O en 0, of Z en 2. Omdat we alle geldige codes
 *    kennen, kiezen we de code die het dichtst bij de gelezen tekst ligt, en
 *    alleen als die duidelijk de beste is.
 *
 * Een gelezen code is altijd een voorstel: de collega bevestigt elk kaartje.
 */

export interface Gebied {
  /** Linkerbovenhoek en maat, als fractie van de foto (0–1). */
  x: number;
  y: number;
  b: number;
  h: number;
}

export interface GelezenCode {
  code: string;
  /** Wat de OCR echt las (alleen letters en cijfers). */
  gelezen: string;
  /** Hoeveel tekens er verschillen; lookalikes (O/0) tellen half. */
  afstand: number;
}

/** Zoveel lichte vlakken proberen we per foto, grootste eerst. */
export const MAX_GEBIEDEN = 3;

/**
 * Lichte, aaneengesloten vlakken in een kleine grijswaardenversie van de
 * foto (zo'n 400 pixels breed), grootste eerst. `grijs` heeft één byte per
 * pixel. Te kleine vlakken (minder dan 0,4% van de foto) en rafelige vlakken
 * (minder dan half gevuld binnen hun rechthoek) vallen af. Elk gebied krijgt
 * een marge, zodat een scheef gehouden kaartje er helemaal in valt.
 */
export function lichteGebieden(grijs: ArrayLike<number>, b: number, h: number, max = MAX_GEBIEDEN): Gebied[] {
  const n = b * h;
  if (n === 0 || grijs.length < n) return [];
  // Licht = bij de lichtste 10% van de foto, maar tussen 170 en 225: zo valt
  // een wit vak niet weg naast een nog lichter (overbelicht) stuk.
  const histogram = new Uint32Array(256);
  for (let i = 0; i < n; i++) histogram[grijs[i]]++;
  let tel = 0;
  let p90 = 255;
  for (let v = 0; v < 256; v++) {
    tel += histogram[v];
    if (tel >= n * 0.9) {
      p90 = v;
      break;
    }
  }
  const drempel = Math.min(225, Math.max(170, p90));

  const gezien = new Uint8Array(n);
  const stapel = new Int32Array(n);
  const vlakken: { n: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let start = 0; start < n; start++) {
    if (gezien[start] || grijs[start] < drempel) continue;
    let top = 0;
    stapel[top++] = start;
    gezien[start] = 1;
    let aantal = 0;
    let x0 = b, y0 = h, x1 = 0, y1 = 0;
    while (top > 0) {
      const j = stapel[--top];
      aantal++;
      const x = j % b;
      const y = (j - x) / b;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const buren = [x > 0 ? j - 1 : -1, x < b - 1 ? j + 1 : -1, y > 0 ? j - b : -1, y < h - 1 ? j + b : -1];
      for (const k of buren) {
        if (k >= 0 && !gezien[k] && grijs[k] >= drempel) {
          gezien[k] = 1;
          stapel[top++] = k;
        }
      }
    }
    const rechthoek = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (aantal >= n * 0.004 && aantal / rechthoek >= 0.5) vlakken.push({ n: aantal, x0, y0, x1, y1 });
  }

  return vlakken
    .sort((a, c) => c.n - a.n)
    .slice(0, max)
    .map((v) => {
      const mx = (v.x1 - v.x0 + 1) * 0.08;
      const my = (v.y1 - v.y0 + 1) * 0.08;
      const x = Math.max(0, v.x0 - mx);
      const y = Math.max(0, v.y0 - my);
      return {
        x: x / b,
        y: y / h,
        b: (Math.min(b, v.x1 + 1 + mx) - x) / b,
        h: (Math.min(h, v.y1 + 1 + my) - y) / h,
      };
    });
}

export interface Punt {
  x: number;
  y: number;
}

/** Hoeken van een QR-code zoals de QR-lezer ze geeft (buitenrand van de symbolen). */
export interface QrHoeken {
  linksBoven: Punt;
  rechtsBoven: Punt;
  linksOnder: Punt;
}

/**
 * Waar het codevak zit, gemeten in "QR-breedtes" vanaf de linkerbovenhoek
 * van de QR-code: s naar rechts, t naar beneden.
 */
export interface Vak {
  s0: number;
  s1: number;
  t0: number;
  t1: number;
}

/**
 * Het kaartje van de kerstfoto 2026: QR-code linksboven, daaronder "Jouw
 * unieke code" en een wit vak met de code, even breed als de tekst ernaast.
 * Het vak begint ruim twee QR-breedtes onder de QR-code en loopt tot ruim
 * drie QR-breedtes naar rechts. De marges zijn ruim: wat er extra in valt,
 * negeert `zoekCode`.
 */
export const CODEVAK: Vak = { s0: -0.3, s1: 3.6, t0: 1.85, t1: 2.85 };

/** Affiene matrix zoals canvas `setTransform(a, b, c, d, e, f)`: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/**
 * Van een pixel in de rechtgezette uitsnede (uitB × uitH) naar de pixel op
 * de foto. Gebruikt de richting en grootte van de QR-code, dus een scheef of
 * klein kaartje komt recht en groot in de uitsnede.
 */
export function vakNaarFoto(qr: QrHoeken, vak: Vak, uitB: number, uitH: number): Matrix {
  const u = { x: qr.rechtsBoven.x - qr.linksBoven.x, y: qr.rechtsBoven.y - qr.linksBoven.y };
  const v = { x: qr.linksOnder.x - qr.linksBoven.x, y: qr.linksOnder.y - qr.linksBoven.y };
  const ds = (vak.s1 - vak.s0) / uitB;
  const dt = (vak.t1 - vak.t0) / uitH;
  return {
    a: u.x * ds,
    b: u.y * ds,
    c: v.x * dt,
    d: v.y * dt,
    e: qr.linksBoven.x + vak.s0 * u.x + vak.t0 * v.x,
    f: qr.linksBoven.y + vak.s0 * u.y + vak.t0 * v.y,
  };
}

export function keerOm(m: Matrix): Matrix {
  const det = m.a * m.d - m.b * m.c;
  if (det === 0) throw new Error("Matrix is niet om te keren.");
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}

/** Uitsnede-maat bij een vak: vaste hoogte, breedte naar verhouding. */
export function vakMaat(vak: Vak, hoogte = 160): { b: number; h: number } {
  return { b: Math.round((hoogte * (vak.s1 - vak.s0)) / (vak.t1 - vak.t0)), h: hoogte };
}

export interface GrijsBeeld {
  data: Uint8Array;
  b: number;
  h: number;
}

/** Drempel tussen donker en licht volgens Otsu: de waarde die de twee groepen het best scheidt. */
export function otsu(data: ArrayLike<number>): number {
  const histogram = new Float64Array(256);
  for (let i = 0; i < data.length; i++) histogram[data[i]]++;
  const totaal = data.length;
  let somAlles = 0;
  for (let v = 0; v < 256; v++) somAlles += v * histogram[v];
  let somDonker = 0;
  let donker = 0;
  let beste = 127;
  let besteScheiding = -1;
  for (let v = 0; v < 256; v++) {
    donker += histogram[v];
    if (donker === 0) continue;
    const licht = totaal - donker;
    if (licht === 0) break;
    somDonker += v * histogram[v];
    const gemDonker = somDonker / donker;
    const gemLicht = (somAlles - somDonker) / licht;
    const scheiding = donker * licht * (gemDonker - gemLicht) ** 2;
    if (scheiding > besteScheiding) {
      besteScheiding = scheiding;
      beste = v;
    }
  }
  return beste;
}

/**
 * Maakt van een uitsnede rond het codevak een beeld waar OCR goed op werkt:
 * alleen het witte vak (zonder de rand), zwart op wit, met een witte marge
 * eromheen. Zonder wit vak geven we `null`: dan staat er geen kaartje.
 */
export function codevakBeeld(bron: GrijsBeeld, marge = 30): GrijsBeeld | null {
  const vak = lichteGebieden(bron.data, bron.b, bron.h, 1)[0];
  if (!vak) return null;
  // Binnenkant van het vak: de rand en wat erbuiten viel eraf.
  const x0 = Math.round((vak.x + vak.b * 0.1) * bron.b);
  const x1 = Math.round((vak.x + vak.b * 0.9) * bron.b);
  const y0 = Math.round((vak.y + vak.h * 0.16) * bron.h);
  const y1 = Math.round((vak.y + vak.h * 0.84) * bron.h);
  const b = x1 - x0;
  const h = y1 - y0;
  if (b < 10 || h < 10) return null;
  const binnen = new Uint8Array(b * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < b; x++) binnen[y * b + x] = bron.data[(y0 + y) * bron.b + x0 + x];
  }
  const drempel = otsu(binnen);
  const uitB = b + 2 * marge;
  const uitH = h + 2 * marge;
  const data = new Uint8Array(uitB * uitH).fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < b; x++) data[(y + marge) * uitB + x + marge] = binnen[y * b + x] > drempel ? 255 : 0;
  }
  return { data, b: uitB, h: uitH };
}

/** Tekens die OCR makkelijk door elkaar haalt; zo'n verwisseling telt half. */
const LOOKALIKES = ["0O", "0D", "OD", "OQ", "0Q", "1I", "1L", "IL", "1T", "2Z", "5S", "8B", "6G", "4A"];
const lijkt = new Set(LOOKALIKES.flatMap(([a, c]) => [a + c, c + a]));

function wisselKosten(a: string, c: string): number {
  if (a === c) return 0;
  return lijkt.has(a + c) ? 0.5 : 1;
}

/** Levenshtein-afstand met halve kosten voor lookalikes; stopt boven `grens`. */
export function afstand(a: string, c: string, grens = Infinity): number {
  if (Math.abs(a.length - c.length) > grens) return Infinity;
  let vorige = Array.from({ length: c.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const rij = [i];
    let minimum = i;
    for (let j = 1; j <= c.length; j++) {
      const waarde = Math.min(vorige[j] + 1, rij[j - 1] + 1, vorige[j - 1] + wisselKosten(a[i - 1], c[j - 1]));
      rij.push(waarde);
      if (waarde < minimum) minimum = waarde;
    }
    if (minimum > grens) return Infinity;
    vorige = rij;
  }
  return vorige[c.length];
}

/** Hoeveel verschil we nog accepteren: 2 bij codes van 8 tekens of meer, anders 1. */
export function maxAfstand(lengte: number): number {
  return lengte >= 8 ? 2 : 1;
}

/**
 * Zoekt in OCR-tekst naar een code uit de lijst. Per regel worden spaties,
 * streepjes en andere tekens weggelaten ("Q2LM 47VD" wordt "Q2LM47VD") en
 * bekijken we elk stuk ter lengte van een code (plus of min één teken).
 * Alleen als één code duidelijk het dichtst bij ligt, geven we die terug.
 */
export function zoekCode(tekst: string, codes: readonly string[]): GelezenCode | null {
  if (codes.length === 0) return null;
  const lengtes = [...new Set(codes.map((c) => c.length))];
  const minLengte = Math.min(...lengtes);
  const losse = tekst
    .toUpperCase()
    .split(/\n+/)
    .map((r) => r.replace(/[^A-Z0-9]/g, ""))
    .filter((r) => r.length > 0);
  // Soms leest de OCR een code als twee regels ("B8WD" en "23HF"): probeer ook twee regels achter elkaar.
  const regels = [...losse, ...losse.slice(1).map((r, i) => losse[i] + r)].filter((r) => r.length >= minLengte - 1);

  // Per code de beste afstand, en welk stuk tekst daarbij hoorde.
  const beste = new Map<string, { afstand: number; gelezen: string }>();
  const stukken = new Set<string>();
  for (const regel of regels) {
    for (const lengte of lengtes) {
      for (let l = Math.max(1, lengte - 1); l <= lengte + 1; l++) {
        for (let i = 0; i + l <= regel.length; i++) stukken.add(regel.slice(i, i + l));
      }
    }
  }
  if (stukken.size === 0) return null;

  for (const stuk of stukken) {
    for (const code of codes) {
      const grens = maxAfstand(code.length);
      const vorige = beste.get(code);
      const d = afstand(stuk, code, Math.min(grens, vorige ? vorige.afstand : grens));
      if (d <= grens && (!vorige || d < vorige.afstand)) beste.set(code, { afstand: d, gelezen: stuk });
    }
  }
  if (beste.size === 0) return null;

  const gesorteerd = [...beste.entries()].sort((a, c) => a[1].afstand - c[1].afstand);
  const [code, { afstand: d, gelezen }] = gesorteerd[0];
  // Twee codes even dichtbij: dan weten we het niet.
  if (gesorteerd.length > 1 && gesorteerd[1][1].afstand <= d) return null;
  return { code, gelezen, afstand: d };
}
