import {parseArgs, renderAudio, requireCompId} from './lib/pipeline';

await renderAudio(requireCompId(parseArgs()));
