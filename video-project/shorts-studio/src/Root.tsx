import {Composition, Folder} from 'remotion';
import {COMPOSITIONS} from './compositions/registry';
import {resolveResolution, type ShortsProps} from './engine/resolution';
import {GpuProbe, probeWebGL, type GpuProbeProps} from './probe/GpuProbe';

export const RemotionRoot: React.FC = () => (
  <>
    <Folder name="Shorts">
      {COMPOSITIONS.map((c) => (
        <Composition
          key={c.id}
          id={c.id}
          component={c.Component}
          fps={c.fps}
          durationInFrames={c.durationInFrames}
          width={1080}
          height={1920}
          defaultProps={{res: '1080p'} satisfies ShortsProps}
          calculateMetadata={({props}) => resolveResolution(props.res)}
        />
      ))}
    </Folder>
    <Folder name="Tools">
      <Composition
        id="GpuProbe"
        component={GpuProbe}
        fps={30}
        durationInFrames={1}
        width={1080}
        height={1920}
        defaultProps={{renderer: '', vendor: '', version: ''} satisfies GpuProbeProps}
        calculateMetadata={async () => ({props: probeWebGL()})}
      />
    </Folder>
  </>
);
