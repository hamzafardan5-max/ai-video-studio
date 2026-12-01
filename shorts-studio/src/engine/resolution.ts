export const RESOLUTIONS = {
  '1080p': {width: 1080, height: 1920},
  '2k': {width: 1440, height: 2560},
  preview: {width: 360, height: 640},
} as const;

export type Resolution = keyof typeof RESOLUTIONS;

export type ShortsProps = {res: Resolution};

export const resolveResolution = (res: string | undefined) =>
  RESOLUTIONS[(res as Resolution) in RESOLUTIONS ? (res as Resolution) : '1080p'];
