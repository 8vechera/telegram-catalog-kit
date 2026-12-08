/**
 * Декларативный конфиг фильтров каталога (без «машинной» специфики).
 *
 * Конфиг ссылается на поля записи по имени/пути (`make`, `source.date`) — так один и тот же конфиг
 * работает и для фильтрации в памяти (dev, фикстуры), и для будущей SQL-функции поиска (P2):
 * ключ конфига → колонка таблицы.
 */

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

/** Пути к полям записи: `make`, `source.date`, `media.video.w`. Массивы — лист (без индексов). */
export type FieldPath<T> = {
  [K in keyof T & string]: NonNullable<T[K]> extends readonly unknown[]
    ? K
    : NonNullable<T[K]> extends Primitive
      ? K
      : NonNullable<T[K]> extends object
        ? K | `${K}.${FieldPath<NonNullable<T[K]>>}`
        : K;
}[keyof T & string];

interface FilterBase {
  /** Ключ фильтра в URL и в состоянии: `make`, `price`. */
  readonly id: string;
  /** Ключ словаря i18n для подписи. */
  readonly label: string;
}

/** Полнотекстовый поиск по нескольким полям (все слова запроса должны встретиться). */
export interface TextFilterDef<T> extends FilterBase {
  readonly kind: 'text';
  readonly fields: readonly FieldPath<T>[];
}

/** Множественный выбор значений поля (поле-строка или поле-массив строк) с фасетами. */
export interface MultiFilterDef<T> extends FilterBase {
  readonly kind: 'multi';
  readonly field: FieldPath<T>;
  /** Показывать только после выбора в фильтре-родителе (модель зависит от марки). */
  readonly dependsOn?: string;
  /** Порядок вариантов: по числу машин (по умолчанию) или по алфавиту (с `optionLabels` панель сортирует по подписи). */
  readonly optionsSort?: 'count' | 'alpha';
  /** Префикс ключей i18n для подписей значений (`enums.fuel` → `enums.fuel.diesel`). */
  readonly optionLabels?: string;
  /**
   * Группы вариантов под общими ярлыками («Повреждения кузова»: передняя часть, левая сторона, …).
   * Значения вне групп попадают в группу OTHER_GROUP с подписью `otherGroupLabel`. В панели группа —
   * строка с галочкой «выбрать всю группу» и счётчиком (машины хотя бы с одним значением группы).
   */
  readonly groups?: readonly OptionGroup[];
  /** Ключ словаря подписи для значений вне групп (обязателен, если есть groups). */
  readonly otherGroupLabel?: string;
}

/** Группа вариантов multi-фильтра. */
export interface OptionGroup {
  readonly id: string;
  /** Ключ словаря подписи группы. */
  readonly label: string;
  readonly values: readonly string[];
}

/** id группы для значений, не попавших ни в одну группу конфига. */
export const OTHER_GROUP = '__other';

/** Альтернативная единица для подсказки (мили → км). */
export interface AltUnit {
  readonly factor: number;
  readonly unit: string;
  /** Округление подсказки (100 → до сотен). */
  readonly round?: number;
}

/** Диапазон «от–до» по числовому полю. */
export interface RangeFilterDef<T> extends FilterBase {
  readonly kind: 'range';
  readonly field: FieldPath<T>;
  /** Ключ единицы измерения в словаре (`units.usd`). */
  readonly unit?: string;
  readonly alt?: AltUnit;
  /** Как показывать число: деньги/пробег с разделителями, год — без. */
  readonly format?: 'number' | 'plain';
}

export type BoolMatch =
  | { readonly op: 'eq'; readonly value: string | number | boolean }
  /** Дата YYYY-MM-DD в поле не раньше сегодняшней (локальная дата пользователя). */
  | { readonly op: 'date_gte_today' };

/** Переключатель «да/нет»: включён → оставляем записи, где поле совпало с условием. */
export interface BoolFilterDef<T> extends FilterBase {
  readonly kind: 'bool';
  readonly field: FieldPath<T>;
  readonly match: BoolMatch;
}

export type FilterDef<T> = TextFilterDef<T> | MultiFilterDef<T> | RangeFilterDef<T> | BoolFilterDef<T>;
export type FilterKind = FilterDef<unknown>['kind'];

/** Сортировка по полю. Пустые значения (null) — всегда в конце. */
export interface SortDef<T> {
  readonly id: string;
  readonly field: FieldPath<T>;
  readonly dir: 'asc' | 'desc';
  /**
   * Поле-дата YYYY-MM-DD, разделённое «сегодня»: сначала даты ≥ сегодня (в порядке `dir`),
   * затем прошедшие — в обратном порядке (самые свежие первыми). «Ближайший аукцион»:
   * `{ field: 'auction_date', dir: 'asc', split: 'today' }`. SQL (P2):
   * `ORDER BY (d < current_date), CASE WHEN d >= current_date THEN d END ASC, d DESC, NULLS LAST`.
   */
  readonly split?: 'today';
  /** Ключ словаря i18n. */
  readonly label: string;
}

/* ------------------------------------------------------------------------------------------------
 * Состояние фильтров (оно же — разобранные search-параметры URL)
 * --------------------------------------------------------------------------------------------- */

export interface RangeValue {
  min?: number;
  max?: number;
}

export type FilterValue = string | readonly string[] | RangeValue | true;

/** Значение фильтра по его виду. */
export type FilterValueOf<D> = D extends { kind: 'text' }
  ? string
  : D extends { kind: 'multi' }
    ? string[]
    : D extends { kind: 'range' }
      ? RangeValue
      : D extends { kind: 'bool' }
        ? true
        : never;

/** Типизированное состояние по конкретному конфигу: `{ make?: string[]; year?: RangeValue; … }`. */
export type FilterState<C extends readonly { id: string; kind: FilterKind }[]> = {
  [D in C[number] as D['id']]?: FilterValueOf<D>;
};

/** Нетипизированное состояние — для generic-кода ядра. */
export type AnyFilterState = Readonly<Record<string, unknown>>;

/* ------------------------------------------------------------------------------------------------
 * Фасеты
 * --------------------------------------------------------------------------------------------- */

export interface FacetValue {
  value: string;
  count: number;
}

export interface RangeBounds {
  min: number | null;
  max: number | null;
}

/**
 * «Честные» фасеты: для каждого фильтра считаем по записям, прошедшим ВСЕ ОСТАЛЬНЫЕ фильтры
 * (кроме него самого) — иначе выбор Toyota обнулял бы счётчики других марок.
 */
export interface Facets {
  /** Сколько записей проходят все фильтры. */
  total: number;
  multi: Record<string, FacetValue[]>;
  /**
   * Для multi-фильтров с группами: id фильтра → id группы → сколько записей имеют хотя бы одно значение
   * группы (честно, с учётом остальных фильтров). Не сумма счётчиков: у записи бывает несколько значений.
   */
  groups: Record<string, Record<string, number>>;
  /** Сколько записей станет, если включить переключатель. */
  bool: Record<string, number>;
  range: Record<string, RangeBounds>;
}

export interface PageRequest {
  offset: number;
  limit: number;
}

export interface SearchResult<T> {
  items: T[];
  total: number;
}

export interface FilterContext {
  /** Сегодняшняя дата YYYY-MM-DD (для `date_gte_today`). */
  today: string;
}

/* ------------------------------------------------------------------------------------------------
 * Помощники объявления (сохраняют литеральные типы id для FilterState)
 * --------------------------------------------------------------------------------------------- */

/** `defineFilters<Car>()([...])` — проверяет поля по типу записи и сохраняет литералы id. */
export function defineFilters<T>() {
  return <const C extends readonly FilterDef<T>[]>(defs: C): C => defs;
}

export function defineSorts<T>() {
  return <const S extends readonly SortDef<T>[]>(sorts: S): S => sorts;
}
