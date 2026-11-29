import spotsFile from '../../data/spots.json';
import speciesFile from '../../data/species.json';
import sstFile from '../../data/sst-normal.json';
import type { Limits, Species, Spot } from './types';

/* The JSON imports infer number[] for tuples and string for unions, so each is narrowed once here. */
export const SPOTS: Spot[] = spotsFile.spots as unknown as Spot[];
export const SPECIES: Species[] = speciesFile as unknown as Species[];
export const LIMITS: Limits = spotsFile.limits as unknown as Limits;
export const SSTN: number[] = sstFile.days;
