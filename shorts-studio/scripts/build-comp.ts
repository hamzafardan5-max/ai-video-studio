import {parseArgs, renderAudio, requireCompId, simulateComp} from './lib/pipeline';

const args = parseArgs();
const id = requireCompId(args);
const timeline = await simulateComp(id);
if (args.strict === 'true' && timeline.warnings.length > 0) {
  console.error(`[build] --strict: ${timeline.warnings.length} warning(s) for ${id}. Fix the cues/geometry or try: npm run seeds -- --comp=${id}`);
  process.exit(1);
}
await renderAudio(id);
console.log(`[build] ${id} ready. Preview with: npm run studio`);
