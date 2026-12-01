import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SPECIES } from '../../src/engine/data';
import { fishPhoto } from '../../src/ui/fish';
import { FISH_SVG } from '../../src/ui/fish-drawings';

/* The legacy FISH and PHOTOS tables, read out of the frozen legacy app. */
const html = readFileSync('tests/legacy/index.html', 'utf8');
const a = html.indexOf('var FISH = {'), b = html.indexOf('};', a) + 2;
const FISH = new Function(html.slice(a, b) + ';return FISH;')() as Record<string, string>;
const PHOTOS = new Function('return ' + (html.match(/var PHOTOS = (\{[^}]*\})/) as RegExpMatchArray)[1])() as Record<string, number>;

test('every fish has a photo where legacy has one and the legacy drawing otherwise', () => {
  SPECIES.forEach((sp) => {
    if (PHOTOS[sp.id]) {
      expect(fishPhoto(sp.id), sp.id).toMatch(new RegExp('img/' + sp.id + '\\.jpg$'));
      expect(FISH_SVG[sp.id], sp.id).toBeUndefined();
    } else {
      expect(fishPhoto(sp.id), sp.id).toBeNull();
      expect(FISH_SVG[sp.id], sp.id).toBe(FISH[sp.id]);
    }
  });
  expect(Object.keys(FISH_SVG).sort()).toEqual(Object.keys(FISH).filter((k) => !PHOTOS[k]).sort());
});
