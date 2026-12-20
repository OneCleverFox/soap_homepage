import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..');

const alleDateien = (ordner) => fs.readdirSync(ordner, { withFileTypes: true }).flatMap((eintrag) => {
  const voll = path.join(ordner, eintrag.name);
  if (eintrag.isDirectory()) return alleDateien(voll);
  return /\.(js|jsx)$/.test(eintrag.name) && !/\.test\.js$/.test(eintrag.name) ? [voll] : [];
});

// Eine zweite Viewport-Angabe (z. B. per Helmet) überschreibt viewport-fit=cover – dann fehlen die Safe-Area-Abstände
// und Inhalte rutschen am Handy unter Statusleiste bzw. Notch.
test('Nur index.html legt den Viewport fest – mit viewport-fit=cover', () => {
  const index = fs.readFileSync(path.join(SRC, '..', 'public', 'index.html'), 'utf8');
  expect(index).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover/);
  const mitViewport = alleDateien(SRC).filter((datei) => /name=["']viewport["']/.test(fs.readFileSync(datei, 'utf8')));
  expect(mitViewport.map((datei) => path.relative(SRC, datei))).toEqual([]);
});
