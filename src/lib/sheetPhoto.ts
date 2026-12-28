// A photo of the pool's sheet for the writer (docs/DEVELOPMENT.md §9.93): the bracket on the fridge, the office's grid.
// Shrunk on the phone to a JPEG the model can read and the request can carry (about a megabyte at most), and handed
// over as a data URL. It is sent with the host's words and kept nowhere, so nothing is uploaded to storage.
import { thisDevice } from './platform';

const MAX = 1_400_000; // characters; the function refuses past 1.5 million

export async function sheetPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture');
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error(`This ${thisDevice()} can’t read that picture. Take a screenshot of it and choose that.`);
  // words on a sheet need the pixels, so start large and step down only if the picture is still too heavy
  for (const [side, q] of [[1800, 0.85], [1400, 0.8], [1100, 0.72], [800, 0.65]] as const) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d');
    if (!g) break;
    // a see-through screenshot would turn black as a JPEG
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.startsWith('data:image/jpeg') && url.length <= MAX) return url;
  }
  throw new Error('That picture is too big to send. Crop it to the sheet and try again.');
}
