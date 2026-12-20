import { targetSize, shrinkImageForUpload } from './imageResize';

test('Handyfotos werden auf höchstens 1600 px verkleinert, kleine Bilder bleiben unverändert', () => {
  expect(targetSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
  expect(targetSize(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
});

test('Kleine WebP-Bilder werden trotzdem in JPEG umgewandelt, kleine JPEGs bleiben unverändert', async () => {
  global.createImageBitmap = jest.fn(async () => ({ width: 800, height: 600, close: jest.fn() }));
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: jest.fn(), drawImage: jest.fn() });
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['x'.repeat(5000)], { type: 'image/jpeg' })));
  try {
    const webp = new File(['x'.repeat(1000)], 'schale.webp', { type: 'image/webp' });
    const ergebnis = await shrinkImageForUpload(webp);
    expect(ergebnis.type).toBe('image/jpeg');
    expect(ergebnis.name).toBe('schale.jpg');

    const jpeg = new File(['x'.repeat(1000)], 'schale.jpg', { type: 'image/jpeg' });
    expect(await shrinkImageForUpload(jpeg)).toBe(jpeg);
  } finally {
    delete global.createImageBitmap;
    jest.restoreAllMocks();
  }
});