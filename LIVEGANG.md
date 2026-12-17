# halora.ch live schalten (Infomaniak Node.js)

## 1. Hosting (Chris)
1. Bei Infomaniak ein Webhosting mit Node.js für die Voltavia GmbH bestellen (eigenes Konto, getrennt von Dimension).
2. Im Manager: Websites → Neue Website → Node.js → Domain `www.halora.ch` (und `halora.ch` als Alias mit Weiterleitung auf www).
   - Node-Version: 22 LTS · Startbefehl: `node server.mjs` · Port: 4321 (oder was Infomaniak vorgibt, dann in .env PORT anpassen).
3. SSL (Let's Encrypt) für beide Domains einschalten.

## 2. Code holen (SSH-Konsole im Manager)
```
cd ~/sites/www.halora.ch
git clone https://github.com/Chrizyboy/halora-website.git .
cp .env.example .env   # Werte eintragen (siehe unten)
npm ci && npm run build
```
Ist das Repo privat: Deploy-Key wie bei Dimension (ssh-keygen, öffentlichen Schlüssel in GitHub → Settings → Deploy keys, nur lesen).
Danach die Website im Manager neu starten. `server.mjs` holt ab dann alle 2 Minuten neue Änderungen aus GitHub, baut und startet neu.

## 3. .env
- `LEAD_SECRET`, `STATS_SECRET`: je 40 zufällige Zeichen.
- `DASH_PASS`: Passwort für /intern/.
- Microsoft 365: App-Registrierung mit Berechtigung Mail.Send für info@halora.ch (gleich wie bei Dimension, eigener Tenant/Postfach Halora).
- `CRM_WEBHOOK_URL`/`TOKEN`: sobald die CRM-Eingangsfunktion steht.

## 4. DNS bei Swizzonic (Domain halora.ch → Verwalten → DNS)
- `A` für `halora.ch` und `www` auf die IP, die Infomaniak beim Hinzufügen der Domain anzeigt (oder `CNAME www` laut Infomaniak).
- MX- und SPF/DKIM-Einträge für die E-Mail NICHT löschen (Microsoft 365).
- Nach 1–24 h ist halora.ch erreichbar; dann SSL prüfen.

## 5. Prüfen
- https://www.halora.ch lädt, Rechner lädt das Dach, Testanfrage kommt an info@ an, /intern/ mit Passwort.
- Google Search Console: Domain bestätigen, Sitemap `https://www.halora.ch/sitemap-index.xml` einreichen.
