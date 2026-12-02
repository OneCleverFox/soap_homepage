function parseDate(value, label) {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) {
    throw new Error(`Bitte ein gültiges ${label} zwischen 2000 und 2100 angeben.`);
  }
  return date;
}

function decimal(value, wholeDigits, decimals, label) {
  const text = String(value ?? '').replace(',', '.');
  if (!new RegExp(`^\\d{1,${wholeDigits}}(?:\\.\\d{1,${decimals}})?$`).test(text) || Number(text) <= 0) {
    throw new Error(`Bitte ${label} als positive Zahl mit höchstens ${decimals} Nachkommastellen angeben.`);
  }
  const [whole, fraction = ''] = text.split('.');
  return { number: Number(text), scaled: BigInt(whole + fraction.padEnd(decimals, '0')) };
}

function prepareStromkosten(body) {
  const datum = parseDate(body.datum, 'Zahlungs-/Belegdatum');
  const von = parseDate(body.von, 'Startdatum');
  const bis = parseDate(body.bis, 'Enddatum');
  if (von > bis) throw new Error('Das Enddatum darf nicht vor dem Startdatum liegen.');
  const geraet = typeof body.geraet === 'string' ? body.geraet.trim() : '';
  if (body.beleg != null && typeof body.beleg !== 'string') throw new Error('Der Beleg-Hinweis muss Text sein.');
  const beleg = typeof body.beleg === 'string' ? body.beleg.trim() : '';
  if (!geraet || geraet.length > 120 || beleg.length > 200) {
    throw new Error('Bitte ein Gerät mit höchstens 120 Zeichen und einen Beleg-Hinweis mit höchstens 200 Zeichen angeben.');
  }
  const methode = body.methode || 'messung';
  let verbrauch;
  let stunden = null;
  let leistung = null;
  if (methode === 'berechnet') {
    stunden = decimal(body.stunden, 6, 2, 'die Betriebsstunden im Zeitraum');
    leistung = decimal(body.leistung, 5, 2, 'die durchschnittliche Leistung in Watt');
    const scaled = (stunden.scaled * leistung.scaled + 500n) / 1000n;
    if (scaled <= 0n || scaled > 9999999999n) throw new Error('Der berechnete Verbrauch muss zwischen 0,0001 und 999999,9999 kWh liegen.');
    verbrauch = { number: Number(scaled) / 10000, scaled };
  } else if (methode === 'messung') {
    verbrauch = decimal(body.verbrauch, 6, 4, 'den Verbrauch in kWh');
  } else {
    throw new Error('Bitte eine gültige Verbrauchsermittlung wählen.');
  }
  const preis = decimal(body.preis, 3, 6, 'den Preis pro kWh');
  const betrag = Number((verbrauch.scaled * preis.scaled + 50000000n) / 100000000n) / 100;
  if (betrag <= 0) throw new Error('Der berechnete Stromkostenbetrag muss mindestens 0,01 EUR betragen.');
  const format = (value, digits) => value.toLocaleString('de-DE', { maximumFractionDigits: digits });
  return {
    datum,
    geschaeftsjahr: datum.getUTCFullYear(),
    typ: 'sonstiges',
    steuerKategorie: 'stromkosten',
    steuerAbzug: null,
    betrag,
    beschreibung: `Strom: ${geraet}; ${body.von} bis ${body.bis}; ${format(verbrauch.number, 4)} kWh x ${format(preis.number, 6)} EUR/kWh${methode === 'berechnet' ? `; geschätzt: ${format(stunden.number, 2)} h x ${format(leistung.number, 2)} W` : ''}${beleg ? `; Beleg: ${beleg}` : ''}`,
    strom: { geraet, von, bis, verbrauch: verbrauch.number, preis: preis.number, beleg, methode, stunden: stunden?.number ?? null, leistung: leistung?.number ?? null }
  };
}

module.exports = { prepareStromkosten };
