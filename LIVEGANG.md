# halora.ch live schalten (Cloudflare, gratis)

Die Website läuft als Cloudflare Worker (Gratis-Plan): Seiten, Formulare, Rechner-Meldungen,
Statistik und das interne Dashboard /intern/. Daten liegen in der D1-Datenbank «halora-daten» (Speicherort EU).
Jeder Push auf `main` wird automatisch gebaut und veröffentlicht.

## 1. Cloudflare-Konto und Projekt
1. Konto auf dash.cloudflare.com anlegen (gratis, keine Kreditkarte).
2. Workers & Pages > Create > «Import a repository» > GitHub verbinden > `Chrizyboy/halora-website`.
3. Einstellungen: Branch `main`, Build command `npm run build`, Deploy command `npx cf deploy --prebuilt`.
4. Speichern und deployen. Die Datenbank wird dabei automatisch angelegt.

## 2. Geheimnisse
Workers > halora-website > Settings > Variables and Secrets, jeweils Typ «Secret»:
- `DASH_PASS` (Passwort fürs Dashboard), `LEAD_SECRET` (32+ zufällige Zeichen)
- `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_SENDER` = noreply@halora.ch (Microsoft 365, App mit Mail.Send; Antworten gehen per Reply-To an info@halora.ch)
- optional `CRM_WEBHOOK_URL`, `CRM_WEBHOOK_TOKEN`
Ohne Mail-Werte antworten die Formulare «nicht verfügbar» (nichts geht verloren, weil nichts angenommen wird).

## 3. Domain
1. Cloudflare > Add a domain > `halora.ch` (Free). Cloudflare liest die bestehenden DNS-Einträge ein:
   MX, SPF/TXT, autodiscover usw. für die Mail unbedingt behalten.
2. Bei Swizzonic die Nameserver auf die zwei von Cloudflare angezeigten Nameserver ändern.
3. Workers > halora-website > Settings > Domains & Routes: `halora.ch` und `www.halora.ch` als Custom Domain.

## 4. Prüfen
Startseite, /rechner/, Formular /offerte/ (Testanfrage), /intern/ (Login, Anfrage sichtbar), Mail an info@halora.ch.
Danach Google Search Console mit Sitemap `https://www.halora.ch/sitemap-index.xml`.

## Lokal testen
`cp .dev.vars.example .dev.vars`, Werte eintragen, `npm run build && npx astro preview`.
