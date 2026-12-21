// Interpolate for the projection only. Selection and readouts always use the source records.
export type Point = [number, number];
export type Project = (x: number, y: number, z?: number) => Point;
export type Window3D = { x0: number; x1: number; y0: number; y1: number };
type RGB = [number, number, number];
type Vertex = [number, number, number, number, number];
const divisions = 80;
const steps = Array.from({ length: divisions + 1 }, (_, i) => i / divisions * 2 - 1);
const index = (x: number) => Math.round((x + 1) * divisions / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const constrain = (t: number) => Math.max(0, Math.min(1, t));

// PCHIP derivatives for three equally spaced control points. A constant
// interval stays constant and the middle derivative vanishes at extrema.
function endpoint(a: number, b: number) {
  const m = (3 * a - b) / 2;
  return a * m <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(m), 3 * Math.abs(a));
}
export function through(a: number, b: number, c: number, p: number) {
  const d = b - a, e = c - b;
  const middle = d * e > 0 ? 2 * d * e / (d + e) : 0;
  const t = p < 0 ? p + 1 : p;
  const start = p < 0 ? endpoint(d, e) : middle;
  const end = p < 0 ? middle : endpoint(e, d);
  return mix(p < 0 ? a : b, p < 0 ? b : c, t * t * (3 - 2 * t))
    + t * (1 - t) * ((1 - t) * start - t * end);
}

const colors: RGB[] = [[43, 87, 185], [29, 159, 219], [47, 218, 195], [151, 232, 174], [255, 204, 106]];
const tint = (raw: number): RGB => {
  const t = constrain(raw) * (colors.length - 1);
  const i = Math.min(Math.floor(t), colors.length - 2);
  return colors[i].map((v, j) => mix(v, colors[i+1][j], t-i)) as RGB;
};

// Values are normalized to the common vertical axis. Keep row-major order,
// varying the travel limit along x and the team count along y.
export function surfaceField(values: number[]) {
  const min = Math.min(...values), max = Math.max(...values);
  const range = Math.max(1e-8, max - min);
  const column = (x: number) => {
    const a = through(values[0], values[1], values[2], x);
    const b = through(values[3], values[4], values[5], x);
    const c = through(values[6], values[7], values[8], x);
    return (y: number) => through(a, b, c, y);
  };
  const columns = steps.map(column);
  const nodes = steps.map(y => steps.map((x, i) => {
    const z = columns[i](y);
    const lo = Math.max(0, i-1), hi = Math.min(divisions, i+1);
    const slope = (columns[hi](y) - columns[lo](y)) / ((steps[hi] - steps[lo]) * range);
    const sheen = Math.exp(-Math.pow((slope - .48) * 4, 2)) * .15;
    const color = tint((z - min) / range).map(c => mix(c, 255, sheen)) as RGB;
    return { x, y, z, color };
  }));
  // The flat projection uses the very same interpolant, quantized into contour bands.
  const floor = document.createElement('canvas');
  const n = 420;
  floor.width = floor.height = n;
  const ctx = floor.getContext('2d')!;
  const image = ctx.createImageData(n, n);
  const bands = Array.from({ length: 12 }, (_, i) => tint(i / 11));
  const prior = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const sample = column(i / (n-1) * 2 - 1);
    let last = -1;
    for (let j = 0; j < n; j++) {
      const z = sample(j / (n-1) * 2 - 1);
      const band = Math.min(11, Math.floor(constrain((z - min) / range) * 12));
      const edge = (i > 0 && prior[j] !== band) || (j > 0 && last !== band);
      const factor = edge ? .98 : .56;
      const off = (j * n + i) * 4;
      image.data[off] = bands[band][0] * factor;
      image.data[off+1] = bands[band][1] * factor;
      image.data[off+2] = bands[band][2] * factor;
      image.data[off+3] = edge ? 238 : 200;
      prior[j] = last = band;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { floor, nodes };
}

// Smooth, per-pixel interpolation of the triangle's vertex colors avoids visible tiles.
function paintFace(img: ImageData, a: Vertex, b: Vertex, c: Vertex) {
  if (a[1] > b[1]) [a, b] = [b, a];
  if (b[1] > c[1]) [b, c] = [c, b];
  if (a[1] > b[1]) [a, b] = [b, a];
  const end = Math.min(img.height, Math.ceil(c[1]));
  const bytes = img.data;
  for (let y = Math.max(0, Math.ceil(a[1])); y < end; y++) {
    const p = y < b[1] ? a : b, q = y < b[1] ? b : c;
    const s = (y - p[1]) / (q[1] - p[1]), t = (y - a[1]) / (c[1] - a[1]);
    const x0 = mix(p[0], q[0], s), x1 = mix(a[0], c[0], t);
    const l = Math.max(0, Math.ceil(Math.min(x0,x1)));
    const r = Math.min(img.width, Math.ceil(Math.max(x0,x1)));
    if (r <= l) continue;
    for (let k = 0; k < 3; k++) {
      const val = mix(p[2+k], q[2+k], s);
      const stride = (mix(a[2+k], c[2+k], t) - val) / (x1 - x0);
      let channel = val + (l - x0) * stride;
      let offset = (y * img.width + l) * 4 + k;
      for (let x = l; x < r; x++, offset += 4, channel += stride) bytes[offset] = channel;
    }
    let offset = (y * img.width + l) * 4 + 3;
    for (let x = l; x < r; x++, offset += 4) bytes[offset] = 246;
  }
}


export function paintSurface(
  canvas: HTMLCanvasElement, field: ReturnType<typeof surfaceField>, project: Project,
  xFront: number, yFront: number, ticks: number[], focusX: number, focusY: number, domain: Window3D,
) {
  const ratio = Math.min(window.devicePixelRatio, 2);
  const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
  if (w < 1 || h < 1) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const mesh = field.nodes.map(row => row.map(({ x, y, z, color }): Vertex => {
    const [u, v] = project(x, y, z);
    return [u * ratio, v * ratio, ...color];
  }));
  const left = index(domain.x0), right = index(domain.x1), back = index(domain.y0), front = index(domain.y1);
  for (let j = back; j < front; j++) {
    const y = yFront > 0 ? j : front + back - j - 1;
    for (let i = left; i < right; i++) {
      const x = xFront > 0 ? i : right + left - i - 1;
      const a = mesh[y][x], b = mesh[y][x+1], c = mesh[y+1][x+1], d = mesh[y+1][x];
      paintFace(image, a, b, c);
      paintFace(image, a, c, d);
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const path = (points: Point[], color: string, width = 1) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'destination-over';
  const o = project(-1,-1), endX = project(1,-1), endY = project(-1,1);
  const { floor } = field;
  const extent = Math.min((right - left), (front - back)) / divisions;
  path([o, endX, project(1,1), endY, o], '#b9ece5ba', 1.25);
  ctx.save();
  ctx.transform((endX[0]-o[0])/floor.width, (endX[1]-o[1])/floor.width,
    (endY[0]-o[0])/floor.height, (endY[1]-o[1])/floor.height, o[0], o[1]);
  ctx.globalAlpha = .18 + .82 * extent;
  ctx.drawImage(floor, 0, 0);
  ctx.restore();
  const grid = '#ccedee5a';
  for (const k of [-1,-.5,0,.5,1]) {
    path([project(k,-yFront), project(k,-yFront,1)], grid);
    path([project(-xFront,k), project(-xFront,k,1)], grid);
    path([project(k,-1), project(k,1)], '#ccedee4d');
    path([project(-1,k), project(1,k)], '#ccedee4d');
  }
  for (const z of ticks) {
    path([project(-xFront,yFront,z),project(-xFront,-yFront,z),project(xFront,-yFront,z)], grid);
  }
  ctx.globalCompositeOperation = 'source-over';
  const skip = canvas.clientWidth > 680 ? 2 : 4;
  const lineX = (i: number) => mesh[i].slice(left,right+1).map(([u,v]): Point => [u/ratio,v/ratio]);
  const lineY = (i: number) => mesh.slice(back,front+1).map(row => [row[i][0]/ratio,row[i][1]/ratio] as Point);
  const curve = (points: Point[], edge: boolean) => {
    if (points.length < 2) return;
    path(points, edge ? '#d1ffef' : '#f1fffc85', edge ? 1.65 : .86);
  };
  for (let i = back; i <= front; i++) {
    const edge = i === back || i === front;
    if (edge || i % skip === 0) curve(lineX(i), edge);
  }
  for (let i = left; i <= right; i++) {
    const edge = i === left || i === right;
    if (edge || i % skip === 0) curve(lineY(i), edge);
  }
  // With one factor fixed, retain only its true cross-section. The translucent
  // curtain joins this profile to the floor and never adds selectable points.
  if (extent < .5) {
    const onX = right-left >= front-back;
    const u = Math.round((left + right) / 2), v = Math.round((front + back) / 2);
    const line = onX ? lineX(v) : lineY(u);
    const bottom = onX ? [project(1,steps[v]),project(-1,steps[v])] : [project(steps[u],1),project(steps[u],-1)];
    const ys = [...line, ...bottom].map(p => p[1]);
    const fade = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    fade.addColorStop(0,'#f8d48cbb');
    fade.addColorStop(.43,'#65e7c6a6');
    fade.addColorStop(1,'#397eae67');
    ctx.save();
    ctx.globalAlpha = 1 - 2 * extent;
    path([...line, ...bottom, line[0]], '#b8f9e2b0');
    ctx.fillStyle = fade;
    ctx.fill();
    for (let i = 0; i < line.length; i += skip) {
      path([line[i], onX ? project(steps[left+i],steps[v]) : project(steps[u],steps[back+i])], '#d4fff8a1', .82);
    }
    ctx.restore();
  }
  for (const line of [lineX(index(focusY)), lineY(index(focusX))]) {
    if (line.length < 2) continue;
    path(line, '#0e4a54ac', 4.3);
    path(line, '#fff2b9', 2);
  }
}

