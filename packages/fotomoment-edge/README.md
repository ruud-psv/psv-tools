# Fotomoment: het script op Bunny

Het publieke deel van het fotomoment (zie `docs/fotomoment.md`). De Playable-pagina
praat alleen met dit script; het script leest en schrijft in de privé storage zone
waar PSV Tools de foto's zet.

## Routes

Alles onder `/fotomoment/<event>/`:

| Route | Wat |
|---|---|
| `POST open` | `{ code, akkoord: true }` → `{ sessie, code, fotos: [{ id, breedte, hoogte }], promotie }`. Schrijft eerst "bekeken" in het logboek |
| `GET foto/<sessie>/<id>` | de foto (JPEG); ophalen met `fetch()`, zonder `Origin` weigert het script |
| `POST promotie` | `{ sessie, aan, bevestig }` → `{ promotie }`; aanzetten alleen met `bevestig: true` |
| `POST verwijder` | `{ sessie, bevestig: true }` → `{ verwijderd: true }` |

Een fout is `{ code, melding }`, met een melding voor de fan. Codes: `onbekend`,
`gesloten`, `akkoord`, `code`, `teVaak`, `nogNiet`, `verwijderd`, `verlopen`,
`sessie`, `foto`, `bevestig`, `ongeldig`, `storing`.

- Een sessie is 2 uur geldig (AES-GCM, zelfde tickets als de groepsfoto).
- Max. 10 foute codes per IP per kwartier, per instantie. Zet er een rate limit
  in Bunny Shield naast.
- **Uit** (in PSV Tools) stopt `open` en `foto` binnen 30 s; promotie intrekken en
  verwijderen blijven werken.
- Na de einddatum kan een code die nooit is geopend niet meer open.

## In de opslag

```
fotomoment/<event>/config.json             instellingen (PSV Tools)
fotomoment/<event>/geldig.json             hashes van alle codes (PSV Tools)
fotomoment/<event>/codes/<hash>.json       foto's bij een code (PSV Tools; script bij verwijderen)
fotomoment/<event>/fotos/<hash>/<id>.jpg   de foto's
fotomoment/<event>/toestemming/<hash>.json logboek (alleen het script schrijft)
```

`<hash>` = eerste 32 hextekens van SHA-256 van `fotomoment:<event>:<code>`.

## Bouwen en inrichten

```bash
npm run edge:check
npm test
npm run edge:build:fotomoment   # → dist/fotomoment.js (staat in de repo)
```

1. Storage zone zonder pull zone (mag dezelfde privé zone zijn als die van de
   groepsfoto). Naam en password ook in Vercel (`FOTOMOMENT_BUNNY_STORAGE_*`).
2. Edge Script, type standalone: plak `dist/fotomoment.js`.
3. Omgeving: `STORAGE_ZONE`, `STORAGE_KEY` (secret), optioneel `STORAGE_HOST`,
   `SESSIE_SLEUTEL` (secret, `openssl rand -base64 32`), optioneel `IP_HEADER`
   (standaard `x-real-ip`).
4. Zet het adres van het script bovenaan `widget/pagina.js` (`PSVK_KF.script`).

## De pagina in Playable

`widget/pagina.html`, `pagina.css` en `pagina.js` gaan in de Playable loader (of
onder de Campaign Kit in de drie velden). Bovenaan de JS: `script`, `event` en
`bestandsnaam`. Getest in Chromium (desktop en iPhone-formaat) tegen `handler.ts`
met nagebootste opslag: code uit de QR-link, akkoord, foto's, download, promotie
aan/uit, verwijderen, foute en verwijderde codes.
