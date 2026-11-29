// Renders assets/icon.svg to assets/icon.png (512px, transparent). Run: npx electron tools/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets');

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
  await w.loadURL('data:text/html,' + encodeURIComponent(`<style>html,body{margin:0;background:transparent;overflow:hidden}</style>${svg}`));
  await new Promise((r) => setTimeout(r, 500));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  fs.writeFileSync(path.join(dir, 'icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  console.log('wrote assets/icon.png', img.getSize());
  app.exit(0);
});
