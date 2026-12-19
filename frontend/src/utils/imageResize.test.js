import { targetSize } from './imageResize';

test('Handyfotos werden auf höchstens 1600 px verkleinert, kleine Bilder bleiben unverändert', () => {
  expect(targetSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
  expect(targetSize(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
});
