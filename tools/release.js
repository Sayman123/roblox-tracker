// After `electron-builder`: publish the new installer as a GitHub release (the in-app updater reads it),
// and keep a copy in ../updates for sending it by hand. Run via: npm run release
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const { version, updateRepo } = require(path.join(root, 'package.json'));
const name = `Roblox-Tracker-Setup-${version}.exe`;
const src = path.join(root, 'dist', name);
if (!fs.existsSync(src)) throw new Error(`${src} fehlt, erst bauen`);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
const info = path.join(root, 'dist', 'latest.json');
fs.writeFileSync(info, JSON.stringify({ version, file: name, sha256, date: new Date().toISOString() }, null, 2));

// copy for sending by hand; keep the two newest installers
const dir = path.join(root, '..', 'updates');
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, path.join(dir, name));
fs.copyFileSync(info, path.join(dir, 'latest.json')); // versions before 1.18 still look here for updates
for (const f of fs.readdirSync(dir).filter((f) => /^Roblox-Tracker-Setup-.*\.exe$/.test(f) && f !== name)
  .sort((a, b) => fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs).slice(1)) fs.unlinkSync(path.join(dir, f));

// GitHub release: tag vX.Y.Z with the installer and latest.json (sha256 for the check before installing)
if (!updateRepo) { console.log('updateRepo fehlt in package.json: nur lokal kopiert nach', dir); process.exit(0); }
// release page = README (what the app does) + what is new in English, then in German.
// The app's update banner picks its language part (logic.js releaseNotes); the German heading stays last for apps before 1.21.
const news = (process.env.RELEASE_NOTES || '').replace(/^Neu in [\d.]+:\s*/i, '').trim() || 'Kleine Verbesserungen.';
const newsEn = (process.env.RELEASE_NOTES_EN || '').trim() || 'Small improvements.';
const notes = `${fs.readFileSync(path.join(root, 'README.md'), 'utf8').trim()}

---

## 🆕 New in version ${version}

${newsEn}

## 🆕 Neu in Version ${version}

${news}
`;
execFileSync('gh', ['release', 'create', `v${version}`, src, info, '--repo', updateRepo, '--title', `Version ${version}`, '--notes', notes], { stdio: 'inherit' });
console.log(`Update ${version} veröffentlicht auf github.com/${updateRepo}/releases`);
