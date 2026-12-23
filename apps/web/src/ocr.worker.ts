import { PaddleOCR } from '@paddleocr/paddleocr-js';
import cvModule from '@techstark/opencv-js';
import engine from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

/**
 * Reads the text in a photo, on the phone itself: PaddleOCR's small PP-OCRv6 models (Apache-2.0) in a worker, so the
 * page stays responsive. Nothing is sent anywhere. Everything heavy is loaded the first time a photo is read.
 */
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

let ready: ReturnType<typeof start> | null = null;

async function start(base: string) {
  const model = (n: string) => ({ url: new URL(`ocr/${n}.tar`, base).href });
  return PaddleOCR.create({
    textDetectionModelName: 'PP-OCRv6_tiny_det',
    textDetectionModelAsset: model('PP-OCRv6_tiny_det'),
    textRecognitionModelName: 'PP-OCRv6_tiny_rec',
    textRecognitionModelAsset: model('PP-OCRv6_tiny_rec'),
    // one thread: more need response headers a plain web host cannot send
    ortOptions: { backend: 'wasm', numThreads: 1, simd: true, wasmPaths: { wasm: new URL(engine, self.location.href).href } as unknown as string },
  });
}

self.onmessage = async (e: MessageEvent<{ image: ImageData; base: string }>) => {
  try {
    ready ??= start(e.data.base);
    const ocr = await ready;
    post({ stage: 'read' });
    // set up by create(). Never await this module: it has a `then` that gives itself back, for ever
    const mat = cvModule.matFromImageData(e.data.image);
    try {
      const [r] = await ocr.predict(mat as never, { textDetLimitSideLen: 64, textDetLimitType: 'min', textDetMaxSideLimit: 4000 });
      post({ boxes: r.items.map((i) => ({ text: i.text, poly: i.poly })) });
    } finally {
      mat.delete();
    }
  } catch (err) {
    ready = null; // a failed download can be tried again
    post({ error: String((err as Error)?.message ?? err) });
  }
};
