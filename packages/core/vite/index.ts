// Сборка приложений каталога (Vite): общий конфиг + плагины. Импортирует только vite.config.ts приложения;
// Node грузит эти файлы напрямую — относительные импорты с расширением `.ts`.
export * from './config.ts';
export * from './html-i18n.ts';
export * from './plugins.ts';
