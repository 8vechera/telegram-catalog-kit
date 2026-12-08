/**
 * Копирование в буфер: Clipboard API, а где его нет (старый WebView, http) — скрытое поле +
 * execCommand. Никогда не бросает исключение: false — скопировать не удалось.
 */
export async function copyText(text: string): Promise<boolean> {
  // в старых WebView navigator.clipboard нет вовсе — типы DOM этого не знают
  const clipboard = typeof navigator === 'undefined' ? undefined : (navigator as Partial<Navigator>).clipboard;
  if (clipboard) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      /* нет разрешения / не тот контекст — пробуем запасной путь */
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- запасной путь для WebView без Clipboard API
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
