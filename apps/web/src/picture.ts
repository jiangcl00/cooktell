/** what one attached picture may weigh, as JPEG bytes */
const MAX_BYTES = 220_000;
const MAX_SIDE = 1600;

/**
 * Shrink a picture to a small JPEG and return it as base64. Drawing it anew also drops everything
 * hidden in the file, such as where a photo was taken.
 */
export async function shrinkPicture(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (let side = MAX_SIDE; ; side *= 0.75) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
      ctx.fillStyle = '#fff'; // JPEG has no transparency
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.8, 0.65, 0.5]) {
        const b64 = canvas.toDataURL('image/jpeg', q).split(',')[1] ?? '';
        if (b64 && (b64.length * 3) / 4 <= MAX_BYTES) return b64;
      }
      if (side < 200) throw new Error('picture cannot be made small enough');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
