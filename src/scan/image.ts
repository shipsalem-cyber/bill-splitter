export class NotAnImageError extends Error {}

const LONGEST_SIDE = 3000;

export function fitWithin(width: number, height: number, longest: number) {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Letters in small images, such as saved screenshots, are too small to read until they are enlarged. */
export function readingSize(width: number, height: number) {
  const scale = Math.min(3, Math.max(1, Math.sqrt(4_000_000 / (width * height))));
  return fitWithin(width * scale, height * scale, LONGEST_SIDE);
}

/** Whitens the thin, long lines of a printed table, which the reader otherwise mixes up with the numbers beside them. */
export function removeTableLines(pixels: Uint8ClampedArray, width: number, height: number): void {
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = pixels[i * 4] < 160 ? 1 : 0;
  const line = new Uint8Array(width * height);
  const thickest = Math.max(4, Math.round(Math.max(width, height) / 250));
  // Steps are 1 along a row and `width` down a column.
  const find = (rows: number, length: number, across: number, along: number, shortest: number) => {
    for (let row = 0; row < rows; row++) {
      const at = (r: number, k: number) => r * across + k * along;
      for (let start = 0; start < length; start++) {
        if (!dark[at(row, start)]) continue;
        let end = start;
        while (end < length && dark[at(row, end)]) end++;
        for (let k = start; end - start >= shortest && k < end; k++) {
          let thickness = 1;
          for (let r = row - 1; r >= 0 && thickness <= thickest && dark[at(r, k)]; r--) thickness++;
          for (let r = row + 1; r < rows && thickness <= thickest && dark[at(r, k)]; r++) thickness++;
          if (thickness <= thickest) line[at(row, k)] = 1;
        }
        start = end;
      }
    }
  };
  // Longer than any letter is tall, even when the picture is only a few lines high.
  const shortest = Math.max(width, height) / 15;
  find(height, width, width, 1, shortest);
  find(width, height, 1, width, shortest);
  // One pixel more on each side takes away the line's gray edge.
  for (let i = 0; i < line.length; i++) {
    if (!line[i]) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    for (let r = Math.max(0, y - 1); r <= Math.min(height - 1, y + 1); r++) {
      for (let c = Math.max(0, x - 1); c <= Math.min(width - 1, x + 1); c++) pixels.fill(255, (r * width + c) * 4, (r * width + c) * 4 + 3);
    }
  }
}

/** Turns RGBA pixels gray and spreads the 1st to 99th percentile over the full range. */
export function stretchContrast(pixels: Uint8ClampedArray): void {
  const histogram = new Uint32Array(256);
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
    pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
    histogram[gray]++;
  }
  const percentile = (share: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += histogram[v];
      if (seen > share * count) return v;
    }
    return 255;
  };
  const low = percentile(0.01);
  const high = percentile(0.99);
  if (high <= low) return;
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = pixels[i + 1] = pixels[i + 2] = ((pixels[i] - low) * 255) / (high - low);
  }
}

const BLOCK = 32;

/**
 * Evens out shadows: estimates how bright the paper is around each spot, then divides by it.
 * Makes the pixels gray.
 */
export function evenLight(pixels: Uint8ClampedArray, width: number, height: number): void {
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const paper = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      histogram.fill(0);
      let count = 0;
      for (let y = r * BLOCK; y < Math.min(height, (r + 1) * BLOCK); y++) {
        for (let x = c * BLOCK; x < Math.min(width, (c + 1) * BLOCK); x++) {
          const i = (y * width + x) * 4;
          histogram[Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2])]++;
          count++;
        }
      }
      // Print is darker than paper, so the 90th percentile is paper even in a dense line.
      let level = 255;
      for (let left = count * 0.1; level > 0 && (left -= histogram[level]) > 0;) level--;
      paper[r * columns + c] = Math.max(1, level);
    }
  }
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  for (let y = 0; y < height; y++) {
    const fy = clamp((y + 0.5) / BLOCK - 0.5, rows - 1);
    const top = Math.floor(fy) * columns;
    const bottom = Math.ceil(fy) * columns;
    const down = fy - Math.floor(fy);
    for (let x = 0; x < width; x++) {
      const fx = clamp((x + 0.5) / BLOCK - 0.5, columns - 1);
      const left = Math.floor(fx);
      const right = Math.ceil(fx);
      const across = fx - left;
      const light =
        (paper[top + left] * (1 - across) + paper[top + right] * across) * (1 - down) +
        (paper[bottom + left] * (1 - across) + paper[bottom + right] * across) * down;
      const i = (y * width + x) * 4;
      const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.min(255, (gray / light) * 255);
    }
  }
}

async function draw(file: Blob, size: (width: number, height: number) => { width: number; height: number }): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new NotAnImageError();
    }
    if (!image.naturalWidth || !image.naturalHeight) throw new NotAnImageError();
    const { width, height } = size(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A smaller copy to keep: still readable when zoomed, and without the original's location data. */
export async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  const canvas = await draw(file, (w, h) => fitWithin(w, h, 2000));
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.7));
  canvas.width = canvas.height = 0;
  return small;
}

/** Decodes a photo the right way up and makes the print easier to read, optionally removing shadows. */
export async function prepareImage(file: Blob, { enlarge = false, removeShadows = false } = {}): Promise<HTMLCanvasElement> {
  const canvas = await draw(file, enlarge ? readingSize : (w, h) => fitWithin(w, h, LONGEST_SIDE));
  const context = canvas.getContext('2d')!;
  const data = context.getImageData(0, 0, canvas.width, canvas.height);
  if (removeShadows) evenLight(data.data, canvas.width, canvas.height);
  stretchContrast(data.data);
  removeTableLines(data.data, canvas.width, canvas.height);
  context.putImageData(data, 0, 0);
  return canvas;
}
