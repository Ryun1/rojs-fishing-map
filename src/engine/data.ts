import spotsFile from '../../data/spots.json' with { type: 'json' };
import speciesFile from '../../data/species.json' with { type: 'json' };
import sstFile from '../../data/sst-normal.json' with { type: 'json' };
import type { Limits, Species, Spot } from './types';

/* The JSON imports infer number[] for tuples and string for unions, so each is narrowed once here. */
export const SPOTS: Spot[] = spotsFile.spots as unknown as Spot[];
export const SPECIES: Species[] = speciesFile as unknown as Species[];
export const LIMITS: Limits = spotsFile.limits as unknown as Limits;
export const SSTN: number[] = sstFile.days;
/** Added to the normal so it matches the forecast model's own sea temperature (measured by tools/sst_bias.py); 0 when none was found. */
export const SST_OFFSET: number = (sstFile as { offset?: number }).offset ?? 0;
