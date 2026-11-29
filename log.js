// Small rotating log file for "Problem melden". Secrets are scrubbed before anything is written.
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 512 * 1024;
const SECRETS = [
  [/https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\S+/gi, '[webhook]'],
  [/_\|WARNING:-DO-NOT-SHARE-THIS[^\s"']*/g, '[cookie]'],
  [/\.ROBLOSECURITY=[^\s;"']+/gi, '.ROBLOSECURITY=[cookie]'],
];
const scrub = (text) => SECRETS.reduce((t, [re, r]) => t.replace(re, r), String(text));

let file = null;
let last = { msg: '', t: 0 };

function init(dir) {
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'app.log');
}

const fmt = (p) => (p instanceof Error ? p.message : typeof p === 'string' ? p : JSON.stringify(p));

function log(level, ...parts) {
  if (!file) return;
  const msg = scrub(parts.map(fmt).join(' '));
  if (msg === last.msg && Date.now() - last.t < 10 * 60 * 1000) return; // same error every minute (offline) once is enough
  last = { msg, t: Date.now() };
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, file.replace(/\.log$/, '.old.log'));
    fs.appendFileSync(file, `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${msg}\n`);
  } catch { /* logging must never break the app */ }
}

/** Last n lines (old + current file), scrubbed again for safety. */
function tail(n = 200) {
  if (!file) return '';
  const files = [file.replace(/\.log$/, '.old.log'), file].filter((f) => fs.existsSync(f));
  return scrub(files.map((f) => fs.readFileSync(f, 'utf8')).join('').trim().split('\n').slice(-n).join('\n'));
}

module.exports = { init, log, tail, scrub, dir: () => file && path.dirname(file) };
