/** Shared engine types. Modelled on data/spots.json and data/species.json. */

/** The chosen date and time as local parts plus UTC milliseconds (legacy readWhen shape). */
export type When = { y: number; month: number; d: number; t: number; utc: number; local: string };

export type TideState = 'rising' | 'falling' | 'high' | 'low';
export type TideExtreme = { t: number; h: number };
export type Tide = { state: TideState; next: { high: TideExtreme | null; low: TideExtreme | null }; level: number; /** Horta's rate of change of level at the lag-shifted time, m/h (rising > 0). */ rate: number };

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';

/** Direction sector [from, to], degrees clockwise. */
export type Sector = [number, number];
export type LatLon = { lat: number; lon: number };

/** Fishability limits (waves in metres, wind and gusts as Beaufort forces). */
export type Limits = {
  unsafeWave: number;
  unsafeWind: number;
  unsafeGust: number;
  poorWave: number;
  poorWind: number;
  poorOnshoreWind: number;
  poorGust: number;
  fairWave: number;
  fairWind: number;
  fairOnshoreWind: number;
  fairGust: number;
  nightWaveCut: number;
  /* Wave heights are multiplied by period / surgeRefPeriod (at least 1, at most surgeMax). */
  surgeRefPeriod: number;
  surgeMax: number;
};

export type SpotType = 'harbour' | 'rock' | (string & {});

export type Spot = {
  id: string;
  name: string;
  short: string;
  place: string;
  coast: string;
  type: SpotType;
  lat: number;
  lon: number;
  /** Bearing the open water lies toward. */
  face: number;
  open: Sector[];
  channel: Sector[];
  /** Offshore [lat, lon] sent to the marine service. */
  wavePt: [number, number];
  /** Minutes after Horta. */
  tideLag: number;
  /** Distances offshore in metres to three depth marks; null when unknown. */
  d: [number | null, number | null, number | null];
  dSure: boolean;
  depth: string;
  note: string;
  hazard: string | null;
  /** Map label offset from the marker; `at` moves the marker itself off a crowded stretch of coast (map units). */
  label: { dx: number; dy: number; anchor: 'start' | 'middle' | 'end'; at?: [number, number] };
  /** Per-spot overrides of the global limits. */
  limits?: Partial<Limits>;
};

export type Species = {
  id: string;
  name: string;
  /** Portuguese name. */
  pt: string;
  /** [min, max, soft] effective wave height in metres. */
  wave: [number, number, number];
  /** Twelve monthly season weights, January first. */
  season: number[];
  time: Record<Phase, number>;
  tide: { move: number; slack: number };
  kind: { rock: number; harbour: number };
  seasonSrc: string;
  base: number;
  deep: number;
  warm: number;
  /** Evidence quality notes, e.g. { time: 'measured' }; season is only set when it is not measured (lizardfish: 'estimated'). */
  ev: { time: string; season?: string };
};
