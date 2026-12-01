// Exit 0 when the composition's timeline.json + WAV match its current config and engine sources.
// Exit 3 when they are stale (the render script rebuilds them automatically).
import {parseArgs, requireCompId, staleReason} from './lib/pipeline';

const id = requireCompId(parseArgs());
const reason = staleReason(id);
if (reason) {
  console.log(`[check] ${id} is stale: ${reason}`);
  process.exit(3);
}
console.log(`[check] ${id} timeline and audio are up to date.`);
