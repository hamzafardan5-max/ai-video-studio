import {Config} from '@remotion/cli/config';

Config.setEntryPoint('src/index.ts');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
// CPU-safe default for Codespaces test renders. The T4 script always overrides
// this with --gl=<backend verified on the NVIDIA GPU> and --chrome-mode=chrome-for-testing.
Config.setChromiumOpenGlRenderer('swangle');
