import { expect, test } from 'vitest';
import { SPECIES, SPOTS } from '../../src/engine/data';

/* Legacy 'spots from catch photos are rounded and complete': positions on a 100 m grid, everything the forecast needs present. */
const PHOTO_SPOTS = ['saomateus', 'coxos', 'saocaetano', 'calhau', 'pocinho', 'smateusw', 'admoiro', 'cachorro'];
test('spots from catch photos are rounded and complete', () => {
  PHOTO_SPOTS.forEach((id) => {
    const s = SPOTS.filter((x) => x.id === id)[0];
    expect(s, id + ' missing').toBeTruthy();
    expect(Math.abs(s.lat * 1000 - Math.round(s.lat * 1000)) < 1e-6 && Math.abs(s.lon * 1000 - Math.round(s.lon * 1000)) < 1e-6, id + ' not on the 100 m grid').toBe(true);
    expect(s.open.length > 0 && s.wavePt.length === 2 && s.d.length === 3 && (s.type === 'rock' || s.type === 'harbour'), id + ' incomplete').toBe(true);
    expect(Math.abs(s.wavePt[0] - s.lat) + Math.abs(s.wavePt[1] - s.lon) > 0.02, id + ' wave point too close to shore').toBe(true);
  });
});

test('spot and fish ids are unique', () => {
  expect(new Set(SPOTS.map((s) => s.id)).size).toBe(SPOTS.length);
  expect(new Set(SPECIES.map((s) => s.id)).size).toBe(SPECIES.length);
  SPECIES.forEach((s) => expect(s.season.length, s.id).toBe(12));
});

/* Diel weights from the Pico shore survey and MEPS Table S3 (task 10). */
test('diel weights follow MEPS Table S3', () => {
  const sp = (id: string) => SPECIES.find((s) => s.id === id)!;
  expect(sp('sargo').time.night).toBe(0.9);
  expect(sp('barracuda').time.day === 0.6 && sp('barracuda').time.night === 0.6 && sp('barracuda').ev.time === 'estimated').toBe(true);
  expect(sp('bluefish').time.night).toBe(0.2);
  expect(sp('jackmackerel').time.night).toBe(0.55);
});

/* Task 17: tideLag (minutes after Horta) for spots at a named Pico port, from the IH Tabela de Marés 2026 Vol. I,
   p. 3-3 "Concordâncias de marés". Madalena do Pico: HW -0:07/+0:04, LW -0:02/+0:07 (neaps/springs), mean +0.5 min,
   which rounds to 0 at the app's resolution. Lajes (Pico): 0. Porto do Cais (Pico, the São Roque port): +0:28.
   Spots not at a named port keep 0. */
test('tideLag matches the IH secondary-port differences for spots at a named Pico port', () => {
  const lag = (id: string) => SPOTS.find((s) => s.id === id)!.tideLag;
  expect(lag('madalena')).toBe(0);
  expect(lag('lajes')).toBe(0);
  expect(lag('saoroque')).toBe(28);
});
