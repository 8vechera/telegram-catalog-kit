/**
 * Название и аватар в шапке. Спек-работа: имени и контактов риелтора в демо нет — по умолчанию нейтральное название
 * и монограмма. Своё название/аватар — через VITE_BRAND_NAME / VITE_BRAND_AVATAR (см. env.d.ts).
 */
const name = import.meta.env.VITE_BRAND_NAME?.trim();
const avatar = import.meta.env.VITE_BRAND_AVATAR?.trim();

export const BRAND_NAME = name ? name : 'Tbilisi Rentals';
export const BRAND_AVATAR: string | null = avatar ? avatar : null;
