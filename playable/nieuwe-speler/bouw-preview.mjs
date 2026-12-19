// Bouwt de drie Playable-velden en een losse preview.
import fs from 'node:fs';
import path from 'node:path';

const [kitDir, pageDir, repo] = process.argv.slice(2);
const rd = (p) => fs.readFileSync(p, 'utf8');
const b64 = (p) => fs.readFileSync(p).toString('base64');

const fwCss = rd(path.join(kitDir, 'psv-framework.css'));
const fwJs = rd(path.join(kitDir, 'psv-framework.js'));
const html = rd(path.join(pageDir, 'pagina.html'));
const css = rd(path.join(pageDir, 'pagina.css'));
const js = rd(path.join(pageDir, 'pagina.js'));

const veldCss = fwCss.trimEnd() + '\n\n\n' + css;
const veldJs = fwJs.trimEnd() + '\n\n\n' + js;
fs.writeFileSync(path.join(pageDir, 'veld-1-html.html'), html);
fs.writeFileSync(path.join(pageDir, 'veld-2-css.css'), veldCss);
fs.writeFileSync(path.join(pageDir, 'veld-3-js.js'), veldJs);

// ---------- Stand-ins voor de fotografie (alleen in de preview) ----------
const svg = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);

const speler = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 820">
<defs>
 <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2a2a"/><stop offset=".55" stop-color="#0D0D0D"/><stop offset="1" stop-color="#000"/></linearGradient>
 <linearGradient id="r" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#EE2523" stop-opacity=".55"/><stop offset=".2" stop-color="#EE2523" stop-opacity="0"/></linearGradient>
</defs>
<g>
 <path d="M300 92c52 0 88 42 88 102 0 44-16 80-40 100l-4 34c58 10 118 26 150 58 34 34 46 96 56 180l14 254H36l14-254c10-84 22-146 56-180 32-32 92-48 150-58l-4-34c-24-20-40-56-40-100 0-60 36-102 88-102z" fill="url(#g)"/>
 <path d="M300 92c52 0 88 42 88 102 0 44-16 80-40 100l-4 34c58 10 118 26 150 58 34 34 46 96 56 180l14 254H36l14-254c10-84 22-146 56-180 32-32 92-48 150-58l-4-34c-24-20-40-56-40-100 0-60 36-102 88-102z" fill="url(#r)"/>
 <path d="M262 340l38 52 38-52" fill="none" stroke="#EE2523" stroke-width="6"/>
 <text x="300" y="610" text-anchor="middle" font-family="Arial Narrow,Arial,sans-serif" font-weight="700" font-size="22" letter-spacing="4" fill="#fff" fill-opacity=".55">UITGESNEDEN FOTO SPELER</text>
 <text x="300" y="640" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" fill="#fff" fill-opacity=".4">PNG · transparant · ±1400×1800</text>
</g></svg>`);

const handtekening = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 150">
<g fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
<path d="M18 96c18-50 44-78 58-70 16 9-6 64-22 86 26-34 52-66 66-60 12 6-10 44 2 46 14 2 30-40 44-38 12 2 2 30 14 32 16 2 26-30 40-28 10 2 0 26 12 28 18 2 34-48 52-62 14-11 18 8 8 34-10 26-26 52-20 54 12 4 40-34 58-34 12 0 8 20 22 18 16-2 30-22 44-22"/>
<path d="M40 128c90-14 220-20 360-10"/>
</g></svg>`);

const shirt = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EE2523"/><stop offset="1" stop-color="#C41A18"/></linearGradient>
<linearGradient id="sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".18" stop-color="#000" stop-opacity="0"/><stop offset=".82" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
<path d="M200 58l64-22c20 26 92 26 112 0l64 22 150 92-56 120-66-34v384H172V236l-66 34-56-120z" fill="url(#s)"/>
<path d="M200 58l64-22c20 26 92 26 112 0l64 22 150 92-56 120-66-34v384H172V236l-66 34-56-120z" fill="url(#sh)"/>
<path d="M264 36c20 26 92 26 112 0" fill="none" stroke="#fff" stroke-width="10"/>
<path d="M50 150l56 120M590 150l-56 120" stroke="#fff" stroke-width="10"/>
<text x="320" y="190" text-anchor="middle" font-family="Arial Narrow,Arial,sans-serif" font-weight="700" font-size="44" letter-spacing="3" fill="#fff">ACHTERNAAM</text>
<text x="320" y="470" text-anchor="middle" font-family="Arial Narrow,Arial,sans-serif" font-weight="700" font-size="290" fill="#fff">9</text>
<g fill="none" stroke="#0D0D0D" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" transform="rotate(-12 320 330) translate(110 270)">
<path d="M18 96c18-50 44-78 58-70 16 9-6 64-22 86 26-34 52-66 66-60 12 6-10 44 2 46 14 2 30-40 44-38 12 2 2 30 14 32 16 2 26-30 40-28 10 2 0 26 12 28 18 2 34-48 52-62 14-11 18 8 8 34-10 26-26 52-20 54 12 4 40-34 58-34 12 0 8 20 22 18 16-2 30-22 44-22"/>
<path d="M40 128c90-14 220-20 360-10"/></g>
</svg>`);

function foto(nr, titel, regie, w, h) {
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a0a0a"/><stop offset=".6" stop-color="#1A1A1A"/><stop offset="1" stop-color="#0D0D0D"/></linearGradient>
<pattern id="p" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)"><rect width="1.5" height="26" fill="#fff" fill-opacity=".05"/></pattern></defs>
<rect width="100%" height="100%" fill="url(#f)"/><rect width="100%" height="100%" fill="url(#p)"/>
<g fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"><path d="M30 70V30h40M${w - 70} 30h40v40M${w - 30} ${h - 70}v40h-40M70 ${h - 30}H30v-40"/></g>
<text x="50%" y="46%" text-anchor="middle" font-family="Arial Narrow,Arial,sans-serif" font-weight="700" font-size="${Math.round(Math.min(w, h) / 9)}" fill="#EE2523">FOTO ${nr}</text>
<text x="50%" y="55%" text-anchor="middle" font-family="Arial,sans-serif" font-size="${Math.round(Math.min(w, h) / 24)}" fill="#fff" fill-opacity=".75">${titel}</text>
<text x="50%" y="61%" text-anchor="middle" font-family="Arial,sans-serif" font-size="${Math.round(Math.min(w, h) / 32)}" fill="#fff" fill-opacity=".45">${regie}</text>
</svg>`);
}

const beelden = {
  'FOTO-hero-uitgesneden.png': speler,
  'FOTO-handtekening-wit.png': handtekening,
  'FOTO-shirt-gesigneerd.png': shirt,
  'FOTO-01-handtekening.jpg': foto('01', 'Handtekening onder het contract', 'staand · close-up pen en hand', 800, 1000),
  'FOTO-02-stadion.jpg': foto('02', 'Alleen op de middenstip', 'liggend · groothoek, lege tribunes', 1400, 800),
  'FOTO-03-shirt.jpg': foto('03', 'Eerste keer in het shirt', 'liggend · kleedkamer, tegenlicht', 900, 450),
  'FOTO-04-rugnummer.jpg': foto('04', 'Rugnummer 9', 'detail · naam en nummer', 700, 450),
  'FOTO-05-training.jpg': foto('05', 'Eerste training op De Herdgang', 'liggend · actie, lage hoek', 1400, 700),
};

let previewHtml = html;
for (const [k, v] of Object.entries(beelden)) previewHtml = previewHtml.split(`src="${k}"`).join(`src="${v}"`);
previewHtml = previewHtml.replace(
  /src="\/files\/4075\/uploads\/16747a71[^"]+"/,
  `src="data:image/png;base64,${b64(path.join(repo, 'public/images/psv-logo.png'))}"`
);

const fonts = `
@font-face{font-family:'PSV Condensed';font-weight:700;font-style:normal;src:url(data:font/otf;base64,${b64(path.join(repo, 'public/fonts/PSVCondensed-Bold.otf'))}) format('opentype');}
@font-face{font-family:'PSV Sans';font-weight:400;font-style:normal;src:url(data:font/ttf;base64,${b64(path.join(repo, 'public/fonts/PSVText-Regular.ttf'))}) format('truetype');}
@font-face{font-family:'PSV Sans';font-weight:700;font-style:normal;src:url(data:font/ttf;base64,${b64(path.join(repo, 'public/fonts/PSVText-Bold.ttf'))}) format('truetype');}
html,body{margin:0;padding:0;}`;

const preview = `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Preview — nieuwe speler + gesigneerd shirt</title>
<style>${fonts}</style>
<style>${veldCss}</style>
</head><body>
${previewHtml}
<script>${veldJs}</script>
</body></html>`;
fs.writeFileSync(path.join(pageDir, 'preview.html'), preview);
console.log('ok', Math.round(preview.length / 1024) + 'KB', 'css', veldCss.length, 'js', veldJs.length, 'html', html.length);
