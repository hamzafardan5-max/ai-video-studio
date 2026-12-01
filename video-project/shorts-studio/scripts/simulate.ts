import {parseArgs, requireCompId, simulateComp} from './lib/pipeline';

await simulateComp(requireCompId(parseArgs()));
