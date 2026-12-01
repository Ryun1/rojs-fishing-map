import { expect, test } from 'vitest';
import { parse, tabOf } from '../../src/ui/router.svelte';

test('hash routes parse to screens', () => {
  expect(parse('')).toEqual({ name: 'home' });
  expect(parse('#/')).toEqual({ name: 'home' });
  expect(parse('#/spot/madalena')).toEqual({ name: 'spot', id: 'madalena' });
  expect(parse('#/fish')).toEqual({ name: 'fish' });
  expect(parse('#/fish/sargo')).toEqual({ name: 'fish', id: 'sargo' });
  expect(parse('#/week')).toEqual({ name: 'week' });
  expect(parse('#/about')).toEqual({ name: 'about' });
  expect(parse('#/nowhere')).toEqual({ name: 'home' });
  expect(parse('#/spot')).toEqual({ name: 'home' });
});

test('legacy tab hashes still work', () => {
  expect(parse('#about')).toEqual({ name: 'about' });
  expect(parse('#seasons')).toEqual({ name: 'fish' });
  expect(parse('#forecast')).toEqual({ name: 'home' });
});

test('a spot belongs to the Forecast tab', () => {
  expect(tabOf({ name: 'spot', id: 'madalena' })).toBe('home');
  expect(tabOf({ name: 'fish', id: 'sargo' })).toBe('fish');
});

test('Week and About belong to no tab', () => {
  expect(tabOf({ name: 'home' })).toBe('home');
  expect(tabOf({ name: 'week' })).toBeNull();
  expect(tabOf({ name: 'about' })).toBeNull();
});
