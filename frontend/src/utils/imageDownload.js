// Lädt ein Produktbild in Originalqualität vom Server und speichert es auf dem Gerät.
// Handy/Tablet: Teilen-Menü des Systems („Bild sichern“, „In Dateien sichern“ …), sonst normaler Browser-Download.

const ENDUNGEN = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export const bildDateiname = (produktName, zusatz, contentType) => {
  const basis = String(produktName || 'produkt')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'produkt';
  return `${basis}-${zusatz}.${ENDUNGEN[contentType] || 'jpg'}`;
};

const istTouchGeraet = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

export async function downloadProduktbild(url, produktName, zusatz) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Bild konnte nicht geladen werden (HTTP ${response.status})`);
  const blob = await response.blob();
  const type = blob.type || 'image/jpeg';
  const dateiname = bildDateiname(produktName, zusatz, type);
  const datei = new File([blob], dateiname, { type });

  if (istTouchGeraet() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei], title: produktName });
      return 'geteilt';
    } catch (error) {
      if (error?.name === 'AbortError') return 'abgebrochen';
      // Teilen nicht möglich: auf normalen Download ausweichen
    }
  }

  const objectUrl = URL.createObjectURL(datei);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = dateiname;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return 'heruntergeladen';
}
