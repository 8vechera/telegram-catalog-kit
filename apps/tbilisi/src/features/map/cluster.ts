/**
 * Кластеры меток-цен на экране (чистые функции, без MapLibre). Метки собираются в кружок с числом, только когда
 * ПЕРЕКРЫВАЮТСЯ на экране (`box` — размер «пилюли» цены), а не по сетке тайлов: на большом зуме метки по отдельности,
 * на мелком — кластеры. Считается заново после каждого сдвига / зума карты (moveend); 1000 точек — доли миллисекунды.
 */

export interface ScreenPoint {
  id: number;
  /** Пиксели экрана (map.project). */
  x: number;
  y: number;
}

/** Метки перекрываются, если центры ближе `w` по горизонтали И ближе `h` по вертикали. */
export interface PixelBox {
  w: number;
  h: number;
}

/** Пилюля цены «$1 200»: ~70×32 px + зазор. */
export const PIN_BOX: PixelBox = { w: 76, h: 36 };

/**
 * Жадная группировка: точка присоединяется к первой группе, чья ПЕРВАЯ точка (затравка) перекрывается с ней; иначе
 * начинает свою. Порядок входа = приоритет (затравки — первые). `solo` — точки, которые всегда отдельно (выбранная
 * квартира не прячется в кластер) и к которым никто не присоединяется. Поиск соседей — по ячейкам сетки размером box.
 */
export function clusterByOverlap(
  points: readonly ScreenPoint[],
  box: PixelBox = PIN_BOX,
  solo: ReadonlySet<number> = new Set(),
): ScreenPoint[][] {
  const groups: ScreenPoint[][] = [];
  const cells = new Map<string, number[]>(); // ячейка → индексы групп, чья затравка в ней
  const cellOf = (p: ScreenPoint) => [Math.floor(p.x / box.w), Math.floor(p.y / box.h)] as const;

  for (const p of points) {
    if (solo.has(p.id)) {
      groups.push([p]);
      continue;
    }
    const [cx, cy] = cellOf(p);
    let joined = -1;
    for (let dx = -1; dx <= 1 && joined === -1; dx++) {
      for (let dy = -1; dy <= 1 && joined === -1; dy++) {
        for (const gi of cells.get(`${String(cx + dx)}:${String(cy + dy)}`) ?? []) {
          const seed = groups[gi]?.[0];
          if (seed && Math.abs(seed.x - p.x) < box.w && Math.abs(seed.y - p.y) < box.h) {
            joined = gi;
            break;
          }
        }
      }
    }
    if (joined !== -1) {
      groups[joined]?.push(p);
    } else {
      const key = `${String(cx)}:${String(cy)}`;
      const list = cells.get(key) ?? [];
      list.push(groups.length);
      cells.set(key, list);
      groups.push([p]);
    }
  }
  return groups;
}

/**
 * Разделит ли кластер приближение до `maxZoom`. Расстояния на экране растут в 2^(maxZoom − zoom) раз; кластер
 * распадётся, если на пределе его точки разойдутся хотя бы по одной оси на размер метки. Точки в одном месте
 * (один дом, два объявления) или зум уже предельный — false: вместо приближения показываем список квартир.
 */
export function canSplit(points: readonly ScreenPoint[], zoom: number, maxZoom: number, box: PixelBox = PIN_BOX): boolean {
  if (points.length < 2 || zoom >= maxZoom - 0.01) return false;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const scale = 2 ** (maxZoom - zoom);
  const spanX = (Math.max(...xs) - Math.min(...xs)) * scale;
  const spanY = (Math.max(...ys) - Math.min(...ys)) * scale;
  return spanX >= box.w || spanY >= box.h;
}

/** Стабильный ключ группы (метка карты переиспользуется, пока состав тот же). */
export function groupKey(ids: readonly number[]): string {
  return ids.length === 1 ? `p${String(ids[0])}` : `c${[...ids].sort((a, b) => a - b).join('-')}`;
}
