import { describe, expect, it } from 'vitest';
import {
  areaFromBox,
  boxFromArea,
  boxOfPoints,
  circleBox,
  circleRing,
  distanceM,
  TBILISI_CENTER,
  type GeoBox,
} from './geo';

describe('география карты', () => {
  it('прямоугольник вокруг точек; точек нет — null', () => {
    expect(boxOfPoints([])).toBeNull();
    expect(
      boxOfPoints([
        { lng: 44.79, lat: 41.72 },
        { lng: 44.74, lat: 41.75 },
        { lng: 44.81, lat: 41.69 },
      ]),
    ).toEqual({ west: 44.74, south: 41.69, east: 44.81, north: 41.75 });
  });

  it('«эта область» для URL: 4 знака, края наружу', () => {
    expect(areaFromBox({ west: 44.12345, south: 41.70001, east: 44.80009, north: 41.79999 })).toEqual({
      lat: { min: 41.7, max: 41.8 },
      lng: { min: 44.1234, max: 44.8001 },
    });
  });

  it('область из URL всегда накрывает видимый прямоугольник (квартира у края не выпадает)', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 500; i++) {
      const west = 44.6 + rnd() * 0.3;
      const south = 41.6 + rnd() * 0.2;
      const box: GeoBox = { west, south, east: west + rnd() * 0.1, north: south + rnd() * 0.1 };
      const a = areaFromBox(box);
      expect(a.lng.min).toBeLessThanOrEqual(box.west);
      expect(a.lng.max).toBeGreaterThanOrEqual(box.east);
      expect(a.lat.min).toBeLessThanOrEqual(box.south);
      expect(a.lat.max).toBeGreaterThanOrEqual(box.north);
      // и не шире, чем на шаг округления с запасом
      expect(box.west - a.lng.min).toBeLessThan(2e-4);
      expect(a.lat.max - box.north).toBeLessThan(2e-4);
    }
  });

  it('прямоугольник из фильтров URL — только когда заданы обе стороны обеих координат', () => {
    expect(boxFromArea({ min: 41.7, max: 41.8 }, { min: 44.7, max: 44.8 })).toEqual({
      west: 44.7,
      south: 41.7,
      east: 44.8,
      north: 41.8,
    });
    expect(boxFromArea({ min: 41.7 }, { min: 44.7, max: 44.8 })).toBeNull();
    expect(boxFromArea(null, { min: 44.7, max: 44.8 })).toBeNull();
  });

  it('круг «примерного» адреса: замкнут, все точки — на радиусе', () => {
    const center = { lng: 44.7393, lat: 41.7202 };
    const ring = circleRing(center, 150, 48);
    expect(ring).toHaveLength(49);
    expect(ring[0]).toEqual(ring[48]);
    for (const [lng, lat] of ring) {
      expect(Math.abs(distanceM(center, { lng, lat }) - 150)).toBeLessThan(0.5);
    }
    const box = circleBox(center, 150);
    for (const [lng, lat] of ring) {
      expect(lng).toBeGreaterThanOrEqual(box.west - 1e-12);
      expect(lng).toBeLessThanOrEqual(box.east + 1e-12);
      expect(lat).toBeGreaterThanOrEqual(box.south - 1e-12);
      expect(lat).toBeLessThanOrEqual(box.north + 1e-12);
    }
  });

  it('расстояние: Тбилиси — Ереван ≈ 172 км', () => {
    expect(distanceM(TBILISI_CENTER, TBILISI_CENTER)).toBe(0);
    const yerevan = { lng: 44.5152, lat: 40.1872 };
    const d = distanceM(TBILISI_CENTER, yerevan);
    expect(d).toBeGreaterThan(168_000);
    expect(d).toBeLessThan(176_000);
  });
});
