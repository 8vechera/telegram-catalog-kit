import { useId, useState } from 'react';
import { useDebouncedCallback } from './hooks';
import { useCoreT } from './i18n';
import { SearchIcon, XIcon } from './icons';

export interface SearchInputProps {
  /** Текущее значение из URL. */
  value: string;
  /** Применить запрос (после паузы в наборе, по Enter или по крестику). */
  onCommit: (value: string) => void;
  placeholder: string;
  label: string;
  debounceMs?: number;
  className?: string;
}

/** Поле поиска: применяет запрос с задержкой, подтягивает внешние изменения (сброс, «назад»). */
export function SearchInput({ value, onCommit, placeholder, label, debounceMs = 400, className }: SearchInputProps) {
  const t = useCoreT();
  const id = useId();
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setText(value);
  }
  const debounced = useDebouncedCallback((v: string) => {
    if (v.trim() !== value.trim()) onCommit(v.trim());
  }, debounceMs);

  return (
    <div className={`relative ${className ?? ''}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-hint" />
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          debounced.run(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            debounced.flush(text);
            e.currentTarget.blur();
          }
        }}
        className={`h-11 w-full rounded-xl border border-line bg-field pl-10 text-base outline-none placeholder:text-hint focus:border-focus [&::-webkit-search-cancel-button]:hidden ${text ? 'pr-10' : 'pr-3'}`}
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText('');
            debounced.cancel();
            if (value) onCommit('');
          }}
          className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-hint hover:bg-field-strong"
          aria-label={t('core.clearSearch')}
        >
          <XIcon size={16} />
        </button>
      )}
    </div>
  );
}
