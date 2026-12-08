import { describe, expect, it } from 'vitest';
import { flightTransform } from './flight';

describe('flightTransform: логотип заставки → логотип в шапке', () => {
  // логотип заставки 252×121.6 px в центре экрана, в шапке — 91×44 px (пропорции те же)
  const from = { left: 89, top: 330, width: 252 };
  const to = { left: 169.5, top: 6, width: 91 };

  it('левый верхний угол и ширина совпадают с логотипом в шапке (transform-origin 0 0)', () => {
    const f = flightTransform(from, to);
    expect(from.left + f.tx).toBeCloseTo(to.left, 6);
    expect(from.top + f.ty).toBeCloseTo(to.top, 6);
    expect(from.width * f.scale).toBeCloseTo(to.width, 6);
    // правый край тоже на месте (масштаб — от левого верхнего угла)
    expect(from.left + f.tx + from.width * f.scale).toBeCloseTo(to.left + to.width, 6);
  });

  it('уже на месте — без сдвига и масштаба', () => {
    expect(flightTransform(from, from)).toEqual({ tx: 0, ty: 0, scale: 1 });
  });
});
