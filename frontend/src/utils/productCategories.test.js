import {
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
