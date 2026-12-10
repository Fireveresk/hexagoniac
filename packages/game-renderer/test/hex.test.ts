import { describe, expect, it } from 'vitest';

import { axialToPixel, DEFAULT_HEX_SIZE, hexCorners, hexKey, pixelToAxial } from '../src/hex.js';

describe('hex renderer math', () => {
  it('maps the origin to the origin', () => {
    expect(axialToPixel({ q: 0, r: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('places vertical neighbours at 1.5 size', () => {
    const point = axialToPixel({ q: 0, r: 1 }, { size: 10 });
    expect(point.y).toBeCloseTo(15, 6);
    expect(point.x).toBeCloseTo(10 * Math.sqrt(3) * 0.5, 6);
  });

  it('round-trips coordinates through pixels', () => {
    for (let q = -6; q <= 6; q += 1) {
      for (let r = -6; r <= 6; r += 1) {
        const point = axialToPixel({ q, r });
        expect(pixelToAxial(point)).toEqual({ q, r });
      }
    }
  });

  it('produces six corners around the center', () => {
    const corners = hexCorners({ x: 0, y: 0 }, DEFAULT_HEX_SIZE);
    expect(corners).toHaveLength(6);
    for (const corner of corners) {
      expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(DEFAULT_HEX_SIZE, 6);
    }
  });

  it('uses a stable serialized key', () => {
    expect(hexKey({ q: 2, r: -3 })).toBe('2,-3');
  });
});
