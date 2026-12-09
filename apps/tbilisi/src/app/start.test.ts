import { describe, expect, it } from 'vitest';
import { listingIdFromStart } from './start';

describe('startapp → квартира', () => {
  it('голый номер и listing_<номер>', () => {
    expect(listingIdFromStart('123')).toBe('123');
    expect(listingIdFromStart('listing_3107')).toBe('3107');
  });

  it('прочее — каталог', () => {
    expect(listingIdFromStart(null)).toBeNull();
    expect(listingIdFromStart('')).toBeNull();
    expect(listingIdFromStart('car_29928')).toBeNull();
    expect(listingIdFromStart('listing_abc')).toBeNull();
    expect(listingIdFromStart('1231234567890')).toBeNull();
  });
});
