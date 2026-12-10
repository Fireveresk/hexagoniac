export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Axial {
  readonly q: number;
  readonly r: number;
}

export interface HexLayout {
  readonly size: number;
}

export const DEFAULT_HEX_SIZE = 32;
export const DEFAULT_LAYOUT: HexLayout = { size: DEFAULT_HEX_SIZE };

/** Pointy-top: центр гекса в пикселях. */
export function axialToPixel(coord: Axial, layout: HexLayout = DEFAULT_LAYOUT): Point {
  return {
    x: layout.size * Math.sqrt(3) * (coord.q + coord.r / 2),
    y: layout.size * 1.5 * coord.r,
  };
}

/** Обратное преобразование с округлением кубических координат. */
export function pixelToAxial(point: Point, layout: HexLayout = DEFAULT_LAYOUT): Axial {
  const q = ((Math.sqrt(3) / 3) * point.x - point.y / 3) / layout.size;
  const r = ((2 / 3) * point.y) / layout.size;
  return roundAxial(q, r);
}

function roundAxial(qf: number, rf: number): Axial {
  const xf = qf;
  const zf = rf;
  const yf = -xf - zf;

  let x = Math.round(xf);
  let y = Math.round(yf);
  let z = Math.round(zf);

  const dx = Math.abs(x - xf);
  const dy = Math.abs(y - yf);
  const dz = Math.abs(z - zf);

  if (dx > dy && dx > dz) x = -y - z;
  else if (dy > dz) y = -x - z;
  else z = -x - y;

  return { q: x, r: z };
}

/** Шесть вершин pointy-top гекса. */
export function hexCorners(center: Point, size: number): Point[] {
  const corners: Point[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i + 30);
    corners.push({
      x: center.x + size * Math.cos(angle),
      y: center.y + size * Math.sin(angle),
    });
  }
  return corners;
}

export function hexKey(coord: Axial): string {
  return `${coord.q},${coord.r}`;
}
