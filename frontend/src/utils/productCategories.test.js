import {
  BILD_GLAS_HINWEISE,
  applyBildRahmen,
  bildDetailsRows,
  bildGpsrDefaults,
  LEBENSMITTEL_HINWEIS,
  composeDekoWarnhinweise,
  DEKO_BELEUCHTUNG_HINWEISE,
  applyDekoBeleuchtung,
  dekoDetailsRows,
  DRUCK3D,
  DRUCK_MATERIAL_PROFILES,
  KINDER_HINWEISE,
  applyDruckMaterial,
  applyNichtFuerKinder,
  composeWarnhinweise,
  druckDetailsRows,
  druckDetailsSummary,
  druckDetailsToForm,
  druckGpsrDefaults,
  emptyDruckDetails,
  formatAbmessungen
} from './productCategories';

const leeresFormular = () => ({
  druckDetails: emptyDruckDetails(),
  beschreibung: { kurz: '', lang: '', inhaltsstoffe: '', anwendung: '' },
  gpsr: { verwendungszweck: '', zielgruppe: '', warnhinweise: '' }
});

test('Materialwahl belegt Temperatur, Beschreibung, Pflege und Warnhinweise vor', () => {
  const form = applyDruckMaterial(leeresFormular(), 'PETG');
  expect(form.druckDetails.material).toBe('PETG');
  expect(form.druckDetails.temperaturbestaendigkeit).toBe('70');
  expect(form.beschreibung.lang).toBe(DRUCK_MATERIAL_PROFILES.PETG.beschreibung);
  expect(form.beschreibung.anwendung).toBe(DRUCK_MATERIAL_PROFILES.PETG.pflege);
  const lines = form.gpsr.warnhinweise.split('\n');
  expect(lines).toEqual(expect.arrayContaining([...KINDER_HINWEISE, 'Nicht Temperaturen über ca. 70 °C aussetzen (Verformungsgefahr).']));
});

test('Materialwechsel ersetzt nur die automatischen Texte und behält eigene Eingaben', () => {
  let form = leeresFormular();
  form.beschreibung.lang = 'Handbemalter Drache.';
  form.gpsr.warnhinweise = 'Scharfe Kanten möglich.';
  form = applyDruckMaterial(form, 'PLA');
  form = applyDruckMaterial(form, 'ABS');
  expect(form.beschreibung.lang).toBe(`Handbemalter Drache.\n\n${DRUCK_MATERIAL_PROFILES.ABS.beschreibung}`);
  expect(form.beschreibung.lang).not.toContain('Polylactid');
  expect(form.druckDetails.temperaturbestaendigkeit).toBe('90');
  expect(form.gpsr.warnhinweise).toContain('über ca. 90 °C');
  expect(form.gpsr.warnhinweise).not.toContain('55 °C');
  expect(form.gpsr.warnhinweise).toContain('Scharfe Kanten möglich.');
  form = applyDruckMaterial(form, 'Sonstiges');
  expect(form.beschreibung.lang).toBe('Handbemalter Drache.');
  expect(form.druckDetails.temperaturbestaendigkeit).toBe('90');
});

test('Die Kinder-Option steuert Zielgruppe und Hinweise', () => {
  let form = applyDruckMaterial(leeresFormular(), 'PLA');
  form = { ...form, gpsr: { ...form.gpsr, ...druckGpsrDefaults(form.gpsr, form.druckDetails) } };
  expect(form.gpsr.zielgruppe).toBe('Nicht geeignet für Kinder unter 14 Jahren.');
  expect(form.gpsr.verwendungszweck).toContain('3D-Druck');
  form = applyNichtFuerKinder(form, false);
  expect(form.druckDetails.nichtFuerKinder).toBe(false);
  expect(form.gpsr.zielgruppe).toBe('');
  expect(form.gpsr.warnhinweise).not.toContain('Kein Spielzeug');
  expect(form.gpsr.warnhinweise).toContain('über ca. 55 °C');
  form = applyNichtFuerKinder(form, true);
  expect(form.gpsr.warnhinweise.split('\n')).toEqual(expect.arrayContaining(KINDER_HINWEISE));
  expect(composeWarnhinweise('', { material: 'Resin', nichtFuerKinder: false })).toContain('Nicht in den Mund nehmen');
});

test('Kurzform und Detailzeilen zeigen nur ausgefüllte 3D-Druck-Angaben', () => {
  expect(DRUCK3D).toBe('druck3d');
  const details = { material: 'PLA', farbe: 'Schwarz', schichthoehe: 0.2, nachbearbeitung: '', temperaturbestaendigkeit: 55 };
  expect(druckDetailsSummary(details)).toBe('PLA · Schwarz');
  expect(druckDetailsSummary({ material: 'PETG' })).toBe('PETG');
  expect(druckDetailsSummary(undefined)).toBe('');
  expect(druckDetailsRows(details, { laenge: 12, breite: 8, hoehe: 20, einheit: 'cm' })).toEqual([
    { label: 'Material', value: 'PLA' },
    { label: 'Farbe', value: 'Schwarz' },
    { label: 'Abmessungen (L x B x H)', value: '12 x 8 x 20 cm' },
    { label: 'Schichthöhe', value: '0.2 mm' },
    { label: 'Hitzebeständig bis', value: 'ca. 55 °C' },
    { label: 'Altersempfehlung', value: 'Nicht für Kinder unter 14 Jahren' }
  ]);
  expect(druckDetailsRows({ nichtFuerKinder: false }, { laenge: 0, breite: 0, hoehe: 0 })).toEqual([]);
});

test('Abmessungen und Formularwerte behandeln fehlende Angaben', () => {
  expect(formatAbmessungen({ laenge: 0, breite: 0, hoehe: 0 })).toBe('');
  expect(formatAbmessungen({ laenge: 5, breite: 0, hoehe: 2 })).toBe('5 x 0 x 2 cm');
  expect(druckDetailsToForm({ material: 'ABS', schichthoehe: 0, temperaturbestaendigkeit: 90, nichtFuerKinder: false })).toEqual({
    material: 'ABS', farbe: '', schichthoehe: '', nachbearbeitung: '', temperaturbestaendigkeit: '90', nichtFuerKinder: false
  });
  expect(emptyDruckDetails()).toEqual(druckDetailsToForm(undefined));
});

test('Lichterkette aus entfernt Batterieangaben und -hinweise, eigene Hinweise bleiben erhalten', () => {
  const form = {
    dekoDetails: { material: 'Holz', mitBeleuchtung: true, beleuchtung: 'LED warmweiß', batterietyp: '2 × AA', batterienEnthalten: true },
    gpsr: { warnhinweise: ['Eigener Hinweis', ...DEKO_BELEUCHTUNG_HINWEISE].join('\n') }
  };
  const ohne = applyDekoBeleuchtung(form, false);
  expect(ohne.dekoDetails).toEqual({ material: 'Holz', mitBeleuchtung: false, beleuchtung: '', batterietyp: '', batterienEnthalten: false });
  expect(ohne.gpsr.warnhinweise).toContain('Eigener Hinweis');
  expect(ohne.gpsr.warnhinweise).not.toContain('Batterien');
  expect(applyDekoBeleuchtung(ohne, true).gpsr.warnhinweise).toContain(DEKO_BELEUCHTUNG_HINWEISE[0]);
});

test('Die Detailseite zeigt Lichterkette und Batterien nur bei Deko-Unikaten mit Beleuchtung', () => {
  expect(dekoDetailsRows({ material: 'Holz', mitBeleuchtung: true, batterietyp: '2 × AA', batterienEnthalten: false }, { laenge: 20, breite: 5, hoehe: 30 }))
    .toEqual([
      { label: 'Material', value: 'Holz' },
      { label: 'Abmessungen (L x B x H)', value: '20 x 5 x 30 cm' },
      { label: 'Beleuchtung', value: 'Batteriebetriebene Lichterkette' },
      { label: 'Batterien', value: '2 × AA – nicht im Lieferumfang enthalten' }
    ]);
  expect(dekoDetailsRows({ material: 'Holz', mitBeleuchtung: false, batterietyp: 'AA' }).map((row) => row.label)).toEqual(['Material']);
});

test('Jede Kategorie-Vorbelegung enthält den Lebensmittel-Hinweis genau einmal – auch wenn noch die alte Formulierung gespeichert ist', () => {
  const alt = 'Kein Spielzeug. Nicht geeignet für Kinder unter 14 Jahren.\nNicht für den Kontakt mit Lebensmitteln bestimmt.\nEigener Hinweis';
  const druck = composeWarnhinweise(alt, { material: 'PLA', nichtFuerKinder: true }).split('\n');
  expect(druck.filter((zeile) => /Lebensmittel/.test(zeile))).toEqual([LEBENSMITTEL_HINWEIS]);
  expect(druck).toContain('Eigener Hinweis');
  const deko = composeDekoWarnhinweise(alt, { mitBeleuchtung: false }).split('\n');
  expect(deko.filter((zeile) => /Lebensmittel/.test(zeile))).toEqual([LEBENSMITTEL_HINWEIS]);
});

test('Bilder: Vorbelegung ersetzt Hinweise anderer Kategorien, Glas-Hinweis nur bei Rahmen mit Glas', () => {
  const vonDeko = bildGpsrDefaults({ warnhinweise: [...KINDER_HINWEISE, LEBENSMITTEL_HINWEIS, 'Eigener Hinweis'].join('\n') }, { gerahmt: false });
  expect(vonDeko.warnhinweise).not.toContain(LEBENSMITTEL_HINWEIS);
  expect(vonDeko.warnhinweise).not.toContain(KINDER_HINWEISE[1]);
  expect(vonDeko.warnhinweise).toContain('Eigener Hinweis');

  const form = { bildDetails: { gerahmt: true, rahmen: 'Eiche', mitGlas: false }, gpsr: { warnhinweise: vonDeko.warnhinweise } };
  const mitGlas = applyBildRahmen(form, { mitGlas: true });
  expect(mitGlas.gpsr.warnhinweise).toContain(BILD_GLAS_HINWEISE[0]);
  const ohneRahmen = applyBildRahmen(mitGlas, { gerahmt: false });
  expect(ohneRahmen.bildDetails).toEqual({ gerahmt: false, rahmen: '', mitGlas: false });
  expect(ohneRahmen.gpsr.warnhinweise).not.toContain(BILD_GLAS_HINWEISE[0]);
});

test('Bilder: Detailseite zeigt Art, Maße als Breite x Höhe und den Farbhinweis', () => {
  const rows = bildDetailsRows(
    { bildart: 'druck', auflage: '3/20', technik: 'Fine-Art-Druck', gerahmt: true, rahmen: 'Eiche natur', mitGlas: true, signiert: true },
    { breite: 40, hoehe: 50, laenge: 0 }
  );
  expect(rows).toEqual(expect.arrayContaining([
    { label: 'Art', value: 'Druck (3/20)' },
    { label: 'Maße (B x H)', value: '40 x 50 cm' },
    { label: 'Rahmen', value: 'Eiche natur, mit Glas' },
    { label: 'Signiert', value: 'Ja, vom Künstler signiert' },
    { label: 'Hinweis', value: 'Farben können je nach Bildschirm leicht vom Original abweichen.' }
  ]));
  expect(bildDetailsRows({ bildart: 'original' }, { breite: 30, hoehe: 40, laenge: 2 }).find((row) => row.label.startsWith('Maße')))
    .toEqual({ label: 'Maße (B x H x T)', value: '30 x 40 x 2 cm' });
});
