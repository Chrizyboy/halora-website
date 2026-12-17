// Startdatei für den Live-Server (Infomaniak Node.js-Site): lädt .env, baut bei Bedarf, startet die Website
// und holt alle 2 Minuten neue Änderungen aus GitHub (main). AUTO_DEPLOY=off schaltet das Nachladen ab.
import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const dir = new URL('.', import.meta.url).pathname;
const sh = (c) => execSync(c, { cwd: dir, stdio: 'pipe' }).toString().trim();
function ladeEnv() {
  if (!existsSync(dir + '.env')) return;
  for (const z of readFileSync(dir + '.env', 'utf8').split('\n')) {
    const m = z.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
ladeEnv();
process.env.NODE_ENV ||= 'production';
process.env.HOST ||= '0.0.0.0';
const log = (...a) => console.log(new Date().toISOString(), '[halora]', ...a);

function bauen(lockGeaendert) {
  if (lockGeaendert || !existsSync(dir + 'node_modules')) { log('npm ci'); sh('npm ci --no-audit --no-fund'); }
  log('Build'); sh('npm run build');
}

let app, abstuerze = 0;
function starte() {
  app = spawn(process.execPath, ['dist/server/entry.mjs'], { cwd: dir, stdio: 'inherit', env: process.env });
  const start = Date.now();
  app.on('exit', (code) => {
    if (app?.killed) return;
    abstuerze = Date.now() - start < 60_000 ? abstuerze + 1 : 0;
    log('Website beendet, Code', code, abstuerze >= 3 ? '(3 Abstürze, warte 5 Min.)' : '');
    setTimeout(starte, abstuerze >= 3 ? 300_000 : 2000);
  });
}
function neustart() { if (app) { app.killed = true; app.kill(); } app = null; starte(); }

if (!existsSync(dir + 'dist/server/entry.mjs')) bauen(false);
starte();
log('Website läuft auf Port', process.env.PORT || 4321);

if (process.env.AUTO_DEPLOY !== 'off' && existsSync(dir + '.git')) {
  log('Automatisches Deploy aktiv (alle 2 Min. origin/main)');
  setInterval(() => {
    try {
      sh('git fetch -q origin main');
      const alt = sh('git rev-parse HEAD'), neu = sh('git rev-parse origin/main');
      if (alt === neu) return;
      const lock = sh(`git diff --name-only ${alt} ${neu}`).split('\n').includes('package-lock.json');
      sh('git merge -q --ff-only origin/main');
      try { bauen(lock); neustart(); log('Aktualisiert auf', neu.slice(0, 7)); }
      catch (e) { log('Build fehlgeschlagen, zurück auf', alt.slice(0, 7), String(e.stderr || e).slice(0, 400)); sh(`git reset -q --hard ${alt}`); bauen(lock); }
    } catch (e) { log('Deploy-Prüfung fehlgeschlagen', String(e.stderr || e).slice(0, 300)); }
  }, 120_000);
}
