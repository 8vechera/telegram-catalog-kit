import { describe, expect, it } from 'vitest';
import { findScriptWords, visibleScriptWords } from './testing';

describe('findScriptWords', () => {
  it('слова с буквами нужной письменности (целиком, со знаками рядом)', () => {
    const text = 'Front end · передняя часть, Texas (Техас) — ვაკე 2 rooms';
    expect(findScriptWords(text, 'Cyrillic')).toEqual(['передняя', 'часть,', '(Техас)']);
    expect(findScriptWords(text, 'Georgian')).toEqual(['ვაკე']);
    expect(findScriptWords(text, ['Cyrillic', 'Georgian'])).toHaveLength(4);
    expect(findScriptWords('Only English, $9,900', 'Cyrillic')).toEqual([]);
  });

  it('кириллица целиком, а не только русский алфавит', () => {
    expect(findScriptWords('Київ Ёлка', 'Cyrillic')).toEqual(['Київ', 'Ёлка']);
  });
});

describe('visibleScriptWords', () => {
  it('текст body со страницы', async () => {
    const page = { locator: (sel: string) => ({ innerText: () => Promise.resolve(sel === 'body' ? 'Hi Привет' : '') }) };
    expect(await visibleScriptWords(page, 'Cyrillic')).toEqual(['Привет']);
  });
});
