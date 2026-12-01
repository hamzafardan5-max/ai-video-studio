import type {ShortsProps} from '../../engine/resolution';
import type {Timeline} from '../../engine/types';
import {ShortsScene} from '../../scene/ShortsScene';
import {config} from './config';
import timelineJson from './timeline.json';

const timeline = timelineJson as unknown as Timeline;

export const id = config.id;
export const fps = config.fps;
export const durationInFrames = Math.max(1, timeline.durationInFrames || Math.round(config.durationSec * config.fps));

export const Component: React.FC<ShortsProps> = () => <ShortsScene config={config} timeline={timeline} />;
