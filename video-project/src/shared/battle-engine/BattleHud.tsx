import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { calculateArmyStrengthAtFrame, HistoricalBattleData } from './battleData';

const GOLD = '#e7c873';
const INK = '#f4eee1';
const MUTED = '#b9b2a4';

/**
 * Documentary HUD for 1080x1920 — cinematic v2 style.
 * Safe zone: top >= 150, bottom >= 380, left >= 60, right >= 140.
 *
 * Timeline:
 *   0–82    opening title card (kicker -> big title -> versus crests), then fades out
 *   76+     compact badge + win-probability meter dock in at the top
 *   100+    phase captions slide in at the bottom-left corner
 *   92%     outcome card replaces the captions
 */
export const BattleHud: React.FC<{ battle: HistoricalBattleData }> = ({ battle }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const attacker = battle.factions.attacker;
  const defender = battle.factions.defender;

  const attStr = calculateArmyStrengthAtFrame(battle.units, 'attacker', frame);
  const defStr = calculateArmyStrengthAtFrame(battle.units, 'defender', frame);
  const total = attStr + defStr || 1;
  const attShare = (attStr / total) * 100;
  const defShare = (defStr / total) * 100;

  // Opening title card: rise in, hold, fade out.
  const titleOpacity = interpolate(frame, [0, 12, 60, 82], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const titleRise = interpolate(frame, [0, 60], [36, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Top badge + win-probability meter dock in as the title leaves.
  const badgeOpacity = interpolate(frame, [76, 96], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const outcomeStart = Math.round(durationInFrames * 0.92);
  const outcomeOpacity = interpolate(frame, [outcomeStart, outcomeStart + 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const outcomeRise = interpolate(frame, [outcomeStart, outcomeStart + 32], [28, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const shortTitle = (battle.shortTitle ?? battle.title).toUpperCase();
  const kicker = battle.introKicker ?? battle.date;

  const phase = battle.phases.find((p) => frame >= p.startFrame && frame <= p.endFrame);
  const showPhase = Boolean(phase) && frame >= 100 && frame < outcomeStart;
  const phaseFadeIn = phase
    ? interpolate(frame, [phase.startFrame, phase.startFrame + 14], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const phaseFadeOut = phase
    ? interpolate(frame, [phase.endFrame - 12, phase.endFrame], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const phaseOpacity = showPhase ? Math.min(phaseFadeIn, phaseFadeOut) : 0;
  const phaseSlide = phase
    ? interpolate(frame, [phase.startFrame, phase.startFrame + 18], [26, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const phaseAccent = phase ? (phase.startFrame >= durationInFrames * 0.6 ? defender.color : attacker.color) : attacker.color;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        fontFamily: 'Inter, Arial, sans-serif',
        color: INK,
      }}
    >
      {/* cinematic edge falloff (drawn first so it never dims the cards) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(6,8,12,0.55) 0%, rgba(6,8,12,0) 24%, rgba(6,8,12,0) 66%, rgba(6,8,12,0.62) 100%)',
        }}
      />

      {/* ------------------------------------------------ opening title card */}
      <div
        style={{
          position: 'absolute',
          top: 250,
          left: 60,
          right: 140,
          opacity: titleOpacity,
          transform: `translateY(${titleRise}px)`,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontSize: 22,
            letterSpacing: 7,
            color: GOLD,
            fontWeight: 700,
            textTransform: 'uppercase',
          }}
        >
          {kicker}
        </div>
        <div
          style={{
            fontSize: 138,
            fontWeight: 900,
            letterSpacing: 6,
            lineHeight: 1.02,
            marginTop: 10,
            textShadow: '0 8px 40px rgba(0,0,0,0.55)',
          }}
        >
          {shortTitle}
        </div>
        <div
          style={{
            width: 210,
            height: 3,
            margin: '26px auto 24px',
            background: `linear-gradient(90deg, transparent, ${GOLD}, transparent)`,
          }}
        />
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 34,
            alignItems: 'flex-start',
          }}
        >
          <FactionCrest
            name={attacker.name}
            commander={attacker.commander}
            strength={attacker.strength}
            color={attacker.color}
            align="right"
          />
          <div style={{ fontSize: 30, fontWeight: 800, color: MUTED, paddingTop: 6 }}>VS</div>
          <FactionCrest
            name={defender.name}
            commander={defender.commander}
            strength={defender.strength}
            color={defender.color}
            align="left"
          />
        </div>
      </div>

      {/* ------------------------------------------------------ compact badge */}
      <div
        style={{
          position: 'absolute',
          top: 150,
          left: 60,
          right: 140,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          opacity: badgeOpacity,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '10px 20px',
            borderRadius: 999,
            background: 'rgba(8,10,15,0.62)',
            border: '1px solid rgba(231,200,115,0.35)',
          }}
        >
          <span style={{ color: GOLD, fontSize: 20, fontWeight: 800, letterSpacing: 4 }}>
            {shortTitle}
          </span>
          <span style={{ color: MUTED, fontSize: 18, letterSpacing: 3 }}>{battle.date}</span>
        </div>
        <div style={{ fontSize: 17, letterSpacing: 4, color: MUTED, fontWeight: 600 }}>
          {battle.location.toUpperCase()}
        </div>
      </div>

      {/* --------------------------------------- win-probability strength meter */}
      <div
        style={{
          position: 'absolute',
          top: 208,
          left: 60,
          right: 140,
          opacity: badgeOpacity,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 18,
            letterSpacing: 2.5,
            fontWeight: 700,
            marginBottom: 8,
          }}
        >
          <span style={{ color: '#e79a90' }}>
            {attacker.name.toUpperCase()} · {Math.round(attStr * 100)}%
          </span>
          <span style={{ color: '#bdb2f2' }}>
            {defender.name.toUpperCase()} · {Math.round(defStr * 100)}%
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            height: 11,
            borderRadius: 6,
            overflow: 'hidden',
            background: 'rgba(255,255,255,0.09)',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <div
            style={{
              width: `${attShare}%`,
              background: `linear-gradient(90deg, #8e2c25, ${attacker.color})`,
            }}
          />
          <div
            style={{
              width: `${defShare}%`,
              background: `linear-gradient(90deg, ${defender.color}, #a99cf0)`,
            }}
          />
        </div>
      </div>

      {/* ------------------------------------------------------ phase captions */}
      {showPhase && phase && (
        <div
          style={{
            position: 'absolute',
            bottom: 400,
            left: 60,
            right: 140,
            opacity: phaseOpacity,
            transform: `translateX(${phaseSlide}px)`,
            borderLeft: `6px solid ${phaseAccent}`,
            padding: '18px 22px 20px',
            background:
              'linear-gradient(90deg, rgba(8,10,15,0.9) 0%, rgba(8,10,15,0.55) 78%, rgba(8,10,15,0) 100%)',
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: 3, lineHeight: 1.1 }}>
            {phase.title}
          </div>
          <div
            style={{
              fontSize: 25,
              fontWeight: 500,
              color: MUTED,
              marginTop: 8,
              letterSpacing: 0.4,
            }}
          >
            {phase.subtitle}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- outcome card */}
      <div
        style={{
          position: 'absolute',
          bottom: 400,
          left: 60,
          right: 140,
          opacity: outcomeOpacity,
          transform: `translateY(${outcomeRise}px)`,
          padding: '26px 26px 24px',
          borderRadius: 4,
          background: 'rgba(8,10,15,0.9)',
          border: '1px solid rgba(231,200,115,0.4)',
          borderLeft: `8px solid ${GOLD}`,
        }}
      >
        <div style={{ fontSize: 20, letterSpacing: 5, color: GOLD, fontWeight: 800 }}>
          OUTCOME
        </div>
        <div style={{ fontSize: 52, fontWeight: 900, letterSpacing: 2, marginTop: 6 }}>
          {battle.outcome.winner.toUpperCase()} WINS
        </div>
        <div style={{ fontSize: 24, lineHeight: 1.42, color: '#ddd5c6', marginTop: 10 }}>
          {battle.outcome.summary}
        </div>
        <div style={{ fontSize: 19, color: MUTED, marginTop: 14, letterSpacing: 0.5 }}>
          {battle.outcome.casualties}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const FactionCrest: React.FC<{
  name: string;
  commander: string;
  strength: string;
  color: string;
  align: 'left' | 'right';
}> = ({ name, commander, strength, color, align }) => (
  <div style={{ textAlign: align, minWidth: 250 }}>
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
        gap: 10,
      }}
    >
      <span
        style={{
          width: 14,
          height: 14,
          borderRadius: 3,
          background: color,
          boxShadow: `0 0 14px ${color}`,
        }}
      />
      <span style={{ fontSize: 27, fontWeight: 800, letterSpacing: 3 }}>{name.toUpperCase()}</span>
    </div>
    <div style={{ fontSize: 19, color: MUTED, marginTop: 6, letterSpacing: 1.5 }}>
      {commander}
    </div>
    <div style={{ fontSize: 22, color: GOLD, fontWeight: 700, marginTop: 2 }}>
      {strength} men
    </div>
  </div>
);
