import { describe, expect, it } from 'vitest';
import { canSplit, clusterByOverlap, groupKey, PIN_BOX, type ScreenPoint } from './cluster';

const p = (id: number, x: number, y: number): ScreenPoint => ({ id, x, y });
const ids = (groups: ScreenPoint[][]) => groups.map((g) => g.map((q) => q.id));

describe('кластеры меток', () => {
  it('перекрываются — одна группа, нет — отдельно', () => {
    expect(ids(clusterByOverlap([p(1, 100, 100), p(2, 130, 110), p(3, 400, 100)]))).toEqual([[1, 2], [3]]);
    // ровно на ширину метки — уже не перекрываются
    expect(ids(clusterByOverlap([p(1, 100, 100), p(2, 100 + PIN_BOX.w, 100)]))).toEqual([[1], [2]]);
    expect(ids(clusterByOverlap([p(1, 100, 100), p(2, 100, 100 + PIN_BOX.h)]))).toEqual([[1], [2]]);
  });

  it('группа держится за затравку: цепочка не склеивается в одну колбасу', () => {
    // 1–2 перекрываются, 2–3 перекрываются, 1–3 — нет: 3 начинает свою группу
    expect(ids(clusterByOverlap([p(1, 0, 0), p(2, 60, 0), p(3, 120, 0)]))).toEqual([[1, 2], [3]]);
  });

  it('выбранная квартира — всегда своей меткой, к ней никто не прилипает', () => {
    const solo = new Set([2]);
    expect(ids(clusterByOverlap([p(1, 100, 100), p(2, 110, 100), p(3, 120, 100)], PIN_BOX, solo))).toEqual([[1, 3], [2]]);
  });

  it('соседние ячейки сетки тоже проверяются (точки по разные стороны границы)', () => {
    const a = p(1, PIN_BOX.w - 1, PIN_BOX.h - 1);
    const b = p(2, PIN_BOX.w + 1, PIN_BOX.h + 1);
    expect(ids(clusterByOverlap([a, b]))).toEqual([[1, 2]]);
  });

  it('разделит ли приближение: одна точка — нет, рядом — да, предельный зум — нет', () => {
    expect(canSplit([p(1, 200, 200), p(2, 200, 200)], 12, 18)).toBe(false);
    expect(canSplit([p(1, 200, 200), p(2, 210, 200)], 12, 18)).toBe(true); // 10 px × 64 = 640 px
    expect(canSplit([p(1, 200, 200), p(2, 200.5, 200)], 17, 18)).toBe(false); // 1 px на пределе
    expect(canSplit([p(1, 200, 200), p(2, 260, 200)], 18, 18)).toBe(false);
    expect(canSplit([p(1, 200, 200)], 12, 18)).toBe(false);
  });

  it('ключ группы не зависит от порядка', () => {
    expect(groupKey([7])).toBe('p7');
    expect(groupKey([12, 3, 7])).toBe('c3-7-12');
    expect(groupKey([3, 7, 12])).toBe(groupKey([12, 7, 3]));
  });
});
