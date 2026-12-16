// Builds a minimal valid JPEG containing an APP1 EXIF segment (Make, Model, DateTimeOriginal, ISO, Orientation).
export const buildTestJpegWithExif = (): Uint8Array => {
  const make = "Fujifilm\0";
  const model = "X-T5\0";
  const dateStr = "2026:07:12 14:30:00\0";

  const tiff = new Uint8Array(126);
  const view = new DataView(tiff.buffer);

  tiff[0] = 0x4d;
  tiff[1] = 0x4d;
  view.setUint16(2, 42, false);
  view.setUint32(4, 8, false);
  view.setUint16(8, 4, false);

  const writeEntry = (pos: number, tag: number, type: number, count: number, valueOrOffset: number) => {
    view.setUint16(pos, tag, false);
    view.setUint16(pos + 2, type, false);
    view.setUint32(pos + 4, count, false);
    view.setUint32(pos + 8, valueOrOffset, false);
  };

  const writeAscii = (pos: number, value: string) => {
    for (let index = 0; index < value.length; index++) {
      tiff[pos + index] = value.charCodeAt(index);
    }
  };

  writeEntry(10, 0x010f, 2, make.length, 62);
  writeEntry(22, 0x0110, 2, model.length, 71);
  writeEntry(34, 0x0112, 3, 1, 6 << 16);
  writeEntry(46, 0x8769, 4, 1, 76);
  view.setUint32(58, 0, false);

  writeAscii(62, make);
  writeAscii(71, model);

  view.setUint16(76, 2, false);
  writeEntry(78, 0x8827, 3, 1, 400 << 16);
  writeEntry(90, 0x9003, 2, dateStr.length, 106);
  view.setUint32(102, 0, false);
  writeAscii(106, dateStr);

  const app1Length = 2 + 6 + tiff.byteLength;
  const jpeg = new Uint8Array(2 + 2 + app1Length + 2);
  const jpegView = new DataView(jpeg.buffer);

  jpeg[0] = 0xff;
  jpeg[1] = 0xd8;
  jpeg[2] = 0xff;
  jpeg[3] = 0xe1;
  jpegView.setUint16(4, app1Length, false);
  jpeg[6] = 0x45;
  jpeg[7] = 0x78;
  jpeg[8] = 0x69;
  jpeg[9] = 0x66;
  jpeg[10] = 0x00;
  jpeg[11] = 0x00;
  jpeg.set(tiff, 12);
  jpeg[jpeg.byteLength - 2] = 0xff;
  jpeg[jpeg.byteLength - 1] = 0xd9;

  return jpeg;
};
