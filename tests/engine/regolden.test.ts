import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { buildCondGolden, buildForecastGolden, buildScoreGolden } from './golden-build';

/* `npm run golden` rewrites tests/golden/*.json from the current engine. Review the diff before committing. */
const file = (n: string): URL => new URL('../golden/' + n + '.json', import.meta.url);
const write = (n: string, x: unknown): void => writeFileSync(file(n), JSON.stringify(x, null, 1) + '\n');

test.runIf(process.env.REGOLDEN)('recapture', () => {
  const old = JSON.parse(readFileSync(file('cond'), 'utf8')) as Record<string, unknown>;
  write('cond', { ...buildCondGolden(), _tide: old._tide });
  write('score', buildScoreGolden());
  write('forecast', buildForecastGolden());
});
