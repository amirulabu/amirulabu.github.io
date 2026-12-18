export type Point = { x: number; y: number };
export const full = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
export function valid(q: Point[]) {
  return q.every((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4]) > 0.002);
}

// Convex hull, simplified by removing the least significant triangle first.
function outline(points: Point[]) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  function chain() {
    const line: Point[] = [];
    for (const p of points) {
      while (line.length > 1 && cross(line.at(-2)!, line.at(-1)!, p) <= 0)
        line.pop();
      line.push(p);
    }
    line.pop();
    return line;
  }
  const hull = chain();
  points.reverse();
  hull.push(...chain());
  while (hull.length > 4) {
    const areas = hull.map((p, i) =>
      cross(hull.at(i - 1)!, p, hull[(i + 1) % hull.length]),
    );
    hull.splice(areas.indexOf(Math.min(...areas)), 1);
  }
  const scores = hull.map((p) => p.x + p.y);
  const start = scores.indexOf(Math.min(...scores));
  return hull.slice(start).concat(hull.slice(0, start));
}

// Search connected light and dark regions at multiple exposures.
export function detect(canvas: HTMLCanvasElement) {
  const small = document.createElement("canvas");
  const scale = 320 / Math.max(canvas.width, canvas.height);
  const w = (small.width = Math.max(1, Math.round(canvas.width * scale)));
  const h = (small.height = Math.max(1, Math.round(canvas.height * scale)));
  const ctx = small.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const gray = Uint8Array.from(
    { length: w * h },
    (_, i) => (pixels[i * 4] + 2 * pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 4,
  );
  return findDocument(gray, w, h);
}
export function findDocument(gray: Uint8Array, w: number, h: number) {
  if (w < 3 || h < 3) return full;
  let best = full,
    score = 0;
  const queue = new Int32Array(w * h);
  for (const threshold of [60, 100, 135, 165, 190, 210, 230, 245]) {
    const seen = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) {
      if (seen[i]) continue;
      const light = gray[i] >= threshold;
      let count = 1,
        touch = 0;
      queue[0] = i;
      seen[i] = 1;
      const boundary: Point[] = [];
      for (let j = 0; j < count; j++) {
        const index = queue[j],
          x = index % w,
          y = Math.floor(index / w);
        if (!x || !y || x === w - 1 || y === h - 1) touch++;
        let edge = false;
        for (const n of [
          x ? index - 1 : -1,
          x < w - 1 ? index + 1 : -1,
          index - w,
          index + w,
        ]) {
          if (n < 0 || n >= gray.length || gray[n] >= threshold !== light) {
            edge = true;
            continue;
          }
          if (!seen[n]) {
            seen[n] = 1;
            queue[count++] = n;
          }
        }
        if (edge) boundary.push({ x: x / (w - 1), y: y / (h - 1) });
      }
      if (count < w * h * 0.065 || touch > (w + h) * 0.35) continue;
      const q = outline(boundary);
      if (q.length !== 4 || !valid(q)) continue;
      const area = (cross(q[0], q[1], q[2]) + cross(q[0], q[2], q[3])) / 2;
      const fill = count / (w * h * area);
      if (fill < 0.6 || fill > 1.12 || area > 0.985) continue;
      const quality = area * Math.min(fill, 1 / fill) ** 3 * (light ? 1 : 0.85);
      if (quality > score) {
        score = quality;
        best = q;
      }
    }
  }
  return best;
}

export const looks = ["Original", "Colour", "Grayscale", "Black & white"];
export type Scan = {
  original: string;
  src: string;
  corners: Point[];
  turn: number;
  look: string;
  auto: boolean;
};
export async function load(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext("2d")!.drawImage(img, 0, 0);
  return canvas;
}

// Map the unit square to the source quadrilateral with a projective transform.
export function flatten(
  source: HTMLCanvasElement,
  corners: Point[],
  turn: number,
  look: string,
) {
  const [a, b, c, d] = corners.map((p) => ({
    x: p.x * (source.width - 1),
    y: p.y * (source.height - 1),
  }));
  const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const w = Math.max(2, Math.round(Math.max(length(a, b), length(c, d))) + 1);
  const h = Math.max(2, Math.round(Math.max(length(a, d), length(b, c))) + 1);
  const dx = a.x - b.x + c.x - d.x,
    dy = a.y - b.y + c.y - d.y;
  const det = cross(c, b, d);
  const g = (dx * (d.y - c.y) - dy * (d.x - c.x)) / det;
  const k = ((b.x - c.x) * dy - (b.y - c.y) * dx) / det;
  const canvas = document.createElement("canvas");
  canvas.width = turn % 2 ? h : w;
  canvas.height = turn % 2 ? w : h;
  const ctx = canvas.getContext("2d")!;
  const out = ctx.createImageData(canvas.width, canvas.height);
  const stride = source.width * 4;
  const data = source
    .getContext("2d")!
    .getImageData(0, 0, source.width, source.height).data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1),
        v = y / (h - 1),
        den = 1 + g * u + k * v;
      const sx = Math.max(
        0,
        Math.min(
          source.width - 1,
          (a.x + ((1 + g) * b.x - a.x) * u + ((1 + k) * d.x - a.x) * v) / den,
        ),
      );
      const sy = Math.max(
        0,
        Math.min(
          source.height - 1,
          (a.y + ((1 + g) * b.y - a.y) * u + ((1 + k) * d.y - a.y) * v) / den,
        ),
      );
      const ix = Math.min(source.width - 2, Math.floor(sx)),
        iy = Math.min(source.height - 2, Math.floor(sy));
      const fx = sx - ix,
        fy = sy - iy;
      const index = iy * stride + ix * 4;
      const pos =
        4 *
        (turn === 0
          ? y * w + x
          : turn === 1
            ? x * h + h - 1 - y
            : turn === 2
              ? w * h - 1 - y * w - x
              : (w - 1 - x) * h + y);
      for (let channel = 0; channel < 3; channel++) {
        const i = index + channel;
        const value =
          (1 - fy) * ((1 - fx) * data[i] + fx * data[i + 4]) +
          fy * ((1 - fx) * data[i + stride] + fx * data[i + stride + 4]);
        out.data[pos + channel] =
          look === "Colour" ? (value - 100) * 1.28 + 100 : value;
      }
      if (look === looks[2] || look === looks[3]) {
        const l =
          (out.data[pos] + 2 * out.data[pos + 1] + out.data[pos + 2]) / 4;
        out.data[pos] =
          out.data[pos + 1] =
          out.data[pos + 2] =
            look === looks[2] ? (l - 128) * 1.25 + 128 : l > 150 ? 255 : 0;
      }
      out.data[pos + 3] = 255;
    }
  ctx.putImageData(out, 0, 0);
  return canvas;
}
