import { boxesToLines, looksLikeReceipt, parseReceipt, type TextBox } from '@cooktell/core';

export type OcrStage = 'load' | 'read';

/** enough for the small print of a long receipt, and not too much for a phone's memory */
const MAX_SIDE = 2800;

const PATIENCE = 150_000;

let worker: Worker | null = null;

function readBoxes(image: ImageData, onStage: (s: OcrStage) => void): Promise<TextBox[]> {
  worker ??= new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((resolve, reject) => {
    const fail = (why: string) => {
      window.clearTimeout(timer);
      w.terminate();
      if (worker === w) worker = null;
      reject(new Error(why));
    };
    // a slow phone or line gets its time, but a stuck one must not leave people waiting
    let timer = window.setTimeout(() => fail('timeout'), PATIENCE);
    w.onmessage = (e: MessageEvent<{ stage?: OcrStage; boxes?: TextBox[]; error?: string }>) => {
      window.clearTimeout(timer);
      if (e.data.stage) {
        onStage(e.data.stage);
        timer = window.setTimeout(() => fail('timeout'), PATIENCE);
      } else if (e.data.boxes) resolve(e.data.boxes);
      else fail(e.data.error ?? 'unknown');
    };
    w.onerror = (e) => fail(e.message || 'worker');
    w.postMessage({ image, base: document.baseURI });
  });
}

function draw(src: CanvasImageSource, w: number, h: number, turn: 0 | 90 | 180 | 270): ImageData {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const side = turn % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = Math.round((side ? h : w) * k);
  c.height = Math.round((side ? w : h) * k);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.translate(c.width / 2, c.height / 2);
  g.rotate((turn * Math.PI) / 180);
  g.drawImage(src, (-w * k) / 2, (-h * k) / 2, w * k, h * k);
  return g.getImageData(0, 0, c.width, c.height);
}

async function open(file: Blob): Promise<HTMLImageElement> {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode(); // an <img> turns the picture the way the phone was held
    return img;
  } finally {
    // the decoded picture stays usable
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

/** The text of a receipt in a photo, line by line. Tries other ways up when the photo lies on its side. */
export async function readReceipt(file: Blob, onStage: (s: OcrStage) => void): Promise<string> {
  onStage('load');
  const img = await open(file);
  const at = async (turn: 0 | 90 | 180 | 270) => {
    const boxes = await readBoxes(draw(img, img.naturalWidth, img.naturalHeight, turn), onStage);
    const text = boxesToLines(boxes).join('\n');
    const tall = boxes.filter((b) => {
      const xs = b.poly.map((p) => p[0]);
      const ys = b.poly.map((p) => p[1]);
      return Math.max(...ys) - Math.min(...ys) > 1.5 * (Math.max(...xs) - Math.min(...xs));
    }).length;
    return { text, sideways: tall > boxes.length / 2, found: looksLikeReceipt(text) ? parseReceipt(text).length : 0 };
  };
  let best = await at(0);
  if (best.sideways || best.found < 2) {
    for (const turn of best.sideways ? ([90, 270] as const) : ([180] as const)) {
      const other = await at(turn);
      if (other.found > best.found || best.sideways) best = other;
      if (best.found >= 2) break;
    }
  }
  return best.text;
}
