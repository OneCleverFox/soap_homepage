// Verkleinert Fotos vor dem Upload im Browser. Handyfotos sind oft 3–12 MB groß; der Server speichert Bilder
// in der Produktdatenbank (max. 16 MB je Produkt) und kann sie dort nicht zuverlässig selbst verkleinern.

export const MAX_UPLOAD_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;
const KLEIN_GENUG_BYTES = 800 * 1024;
const NICHT_ANFASSEN = ['image/svg+xml', 'image/gif'];

// Zielgröße bei gleichem Seitenverhältnis; nie vergrößern.
export const targetSize = (width, height, maxDimension = MAX_UPLOAD_DIMENSION) => {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

const loadImage = async (file) => {
  if (typeof createImageBitmap === 'function') {
    try {
      // Hochkant-Fotos vom Handy behalten ihre Ausrichtung (EXIF)
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fallback unten
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
};

export async function shrinkImageForUpload(file, { maxDimension = MAX_UPLOAD_DIMENSION, quality = JPEG_QUALITY } = {}) {
  if (!file || !String(file.type).startsWith('image/') || NICHT_ANFASSEN.includes(file.type)) return file;
  try {
    const image = await loadImage(file);
    const sourceWidth = image.width || image.naturalWidth;
    const sourceHeight = image.height || image.naturalHeight;
    const { width, height } = targetSize(sourceWidth, sourceHeight, maxDimension);
    // Nur JPEG und PNG dürfen unverändert bleiben – WebP, HEIC & Co. akzeptiert z. B. der Meta-/WhatsApp-Katalog nicht
    const formatPasst = ['image/jpeg', 'image/png'].includes(file.type);
    if (formatPasst && width === sourceWidth && file.size <= KLEIN_GENUG_BYTES) return file;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; // transparente PNGs bekommen einen weißen Hintergrund (JPEG kennt keine Transparenz)
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    if (typeof image.close === 'function') image.close();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || (formatPasst && blob.size >= file.size)) return file;
    const name = String(file.name || 'bild').replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch (error) {
    console.warn('Bild konnte nicht verkleinert werden, Original wird hochgeladen:', error);
    return file;
  }
}
