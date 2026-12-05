export type SportKey = 'tennis' | 'default';

export interface SportDecoConfig {
  image: ReturnType<typeof require>;
  size: number;
}

const SPORT_DECORATIONS: Record<SportKey, SportDecoConfig> = {
  tennis: {
    image: require('../assets/images/deco-tennis.png'),
    size: 68,
  },
  default: {
    image: require('../assets/images/deco-default.png'),
    size: 64,
  },
};

const SPORT_KEY_MAP: Record<string, SportKey> = {
  '테니스': 'tennis',
  tennis: 'tennis',
};

export function getSportDecoration(sport: string | null | undefined): SportDecoConfig {
  const key = sport ? (SPORT_KEY_MAP[sport] ?? SPORT_KEY_MAP[sport.toLowerCase()]) : undefined;
  return SPORT_DECORATIONS[key ?? 'default'];
}
