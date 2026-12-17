import React from 'react';
import type { AvatarState, AvatarStyle } from '../types';

interface HolographicAvatarProps {
  state: AvatarState;
  style?: AvatarStyle;
  compact?: boolean;
  label?: string;
}

const STATE_META: Record<
  AvatarState,
  { title: string; ringColor: string; coreColor: string; glow: string }
> = {
  idle: {
    title: 'Ready',
    ringColor: '#38bdf8',
    coreColor: '#2563eb',
    glow: 'rgba(37, 99, 235, 0.28)',
  },
  listening: {
    title: 'Listening',
    ringColor: '#22d3ee',
    coreColor: '#06b6d4',
    glow: 'rgba(6, 182, 212, 0.42)',
  },
  thinking: {
    title: 'Thinking',
    ringColor: '#60a5fa',
    coreColor: '#3b82f6',
    glow: 'rgba(59, 130, 246, 0.38)',
  },
  researching: {
    title: 'Researching',
    ringColor: '#38bdf8',
    coreColor: '#0284c7',
    glow: 'rgba(2, 132, 199, 0.38)',
  },
  coding: {
    title: 'Coding',
    ringColor: '#818cf8',
    coreColor: '#4f46e5',
    glow: 'rgba(79, 70, 229, 0.38)',
  },
  generating_video: {
    title: 'Rendering Media',
    ringColor: '#38bdf8',
    coreColor: '#2563eb',
    glow: 'rgba(56, 189, 248, 0.38)',
  },
  executing: {
    title: 'Executing Task',
    ringColor: '#34d399',
    coreColor: '#059669',
    glow: 'rgba(16, 185, 129, 0.35)',
  },
  completed: {
    title: 'Completed',
    ringColor: '#34d399',
    coreColor: '#10b981',
    glow: 'rgba(16, 185, 129, 0.32)',
  },
  error: {
    title: 'Attention Needed',
    ringColor: '#fb7185',
    coreColor: '#e11d48',
    glow: 'rgba(225, 29, 72, 0.35)',
  },
};

export const HolographicAvatar: React.FC<HolographicAvatarProps> = ({
  state,
  style = 'orbital',
  compact = false,
  label,
}) => {
  const meta = STATE_META[state] || STATE_META.idle;
  const isBusy =
    state === 'listening' ||
    state === 'thinking' ||
    state === 'researching' ||
    state === 'coding' ||
    state === 'executing' ||
    state === 'generating_video';

  const sizeClass = compact ? 'w-14 h-14' : 'w-36 h-36 sm:w-44 sm:h-44';

  return (
    <div className="flex flex-col items-center gap-3 select-none">
      <div
        className={`relative flex items-center justify-center ${sizeClass}`}
        style={{
          filter: `drop-shadow(0 0 ${compact ? '12px' : '28px'} ${meta.glow})`,
        }}
        aria-label={`FURQUAN AI core state: ${meta.title}`}
      >
        <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible">
          <defs>
            <radialGradient id="furquanCoreGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={meta.ringColor} stopOpacity="0.95" />
              <stop offset="55%" stopColor={meta.coreColor} stopOpacity="0.55" />
              <stop offset="100%" stopColor="#030508" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="furquanRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={meta.ringColor} stopOpacity="0.9" />
              <stop offset="50%" stopColor={meta.coreColor} stopOpacity="0.25" />
              <stop offset="100%" stopColor={meta.ringColor} stopOpacity="0.9" />
            </linearGradient>
          </defs>

          {/* Ambient inner glow */}
          <circle cx="100" cy="100" r="68" fill="url(#furquanCoreGrad)" opacity="0.4" />

          {/* Outer segmented holographic ring */}
          <g className={isBusy ? 'animate-holo-spin-fast origin-center' : 'animate-holo-spin origin-center'} style={{ transformOrigin: '100px 100px' }}>
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              stroke="url(#furquanRingGrad)"
              strokeWidth={compact ? '2.5' : '1.75'}
              strokeDasharray="44 16 14 16"
              opacity="0.85"
            />
          </g>

          {/* Counter-rotating telemetry ring */}
          <g className="animate-holo-reverse" style={{ transformOrigin: '100px 100px' }}>
            <circle
              cx="100"
              cy="100"
              r="72"
              fill="none"
              stroke={meta.ringColor}
              strokeWidth={compact ? '2' : '1.25'}
              strokeDasharray="8 12"
              opacity="0.6"
            />
          </g>

          {/* Configurable core geometry */}
          <g className="animate-holo-breathe" style={{ transformOrigin: '100px 100px' }}>
            {style === 'prisma' ? (
              <>
                <polygon
                  points="100,48 145,100 100,152 55,100"
                  fill="rgba(15, 23, 42, 0.72)"
                  stroke={meta.ringColor}
                  strokeWidth="2"
                />
                <polygon
                  points="100,66 128,100 100,134 72,100"
                  fill="url(#furquanCoreGrad)"
                  stroke="#e0f2fe"
                  strokeWidth="1.2"
                  opacity="0.9"
                />
              </>
            ) : style === 'neural' ? (
              <>
                <polygon
                  points="100,48 145,74 145,126 100,152 55,126 55,74"
                  fill="rgba(15, 23, 42, 0.75)"
                  stroke={meta.ringColor}
                  strokeWidth="2"
                />
                <circle cx="100" cy="100" r="22" fill="url(#furquanCoreGrad)" stroke={meta.ringColor} strokeWidth="1.5" />
                <line x1="100" y1="48" x2="100" y2="78" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
                <line x1="100" y1="122" x2="100" y2="152" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
                <line x1="55" y1="74" x2="81" y2="89" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
                <line x1="145" y1="126" x2="119" y2="111" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
                <line x1="145" y1="74" x2="119" y2="89" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
                <line x1="55" y1="126" x2="81" y2="111" stroke={meta.ringColor} strokeWidth="1.2" opacity="0.7" />
              </>
            ) : (
              <>
                <circle
                  cx="100"
                  cy="100"
                  r="50"
                  fill="rgba(10, 16, 29, 0.85)"
                  stroke={meta.ringColor}
                  strokeWidth="2"
                />
                <ellipse
                  cx="100"
                  cy="100"
                  rx="44"
                  ry="18"
                  fill="none"
                  stroke={meta.ringColor}
                  strokeWidth="1.25"
                  opacity="0.75"
                  transform="rotate(-24 100 100)"
                />
                <ellipse
                  cx="100"
                  cy="100"
                  rx="44"
                  ry="18"
                  fill="none"
                  stroke={meta.coreColor}
                  strokeWidth="1.25"
                  opacity="0.75"
                  transform="rotate(24 100 100)"
                />
                <circle cx="100" cy="100" r="16" fill="url(#furquanCoreGrad)" stroke="#bae6fd" strokeWidth="1.5" />
              </>
            )}
          </g>

          {/* Voice waveform indicator when listening */}
          {state === 'listening' && (
            <g>
              {[-24, -12, 0, 12, 24].map((offset, idx) => (
                <rect
                  key={offset}
                  x={98 + offset}
                  y={88 - (idx % 2 === 0 ? 4 : 10)}
                  width="4"
                  height={idx % 2 === 0 ? 24 : 36}
                  rx="2"
                  fill="#67e8f9"
                  style={{
                    transformOrigin: `${100 + offset}px 100px`,
                    animation: `holo-wave ${0.65 + idx * 0.1}s ease-in-out infinite`,
                  }}
                />
              ))}
            </g>
          )}
        </svg>
      </div>

      {!compact && (
        <div className="text-center space-y-1">
          <div className="text-xs font-medium tracking-wide text-sky-300/90">
            {label || meta.title}
          </div>
          <div className="text-[11px] text-slate-400">
            FURQUAN AI Synthetic Core · Multilingual Agent
          </div>
        </div>
      )}
    </div>
  );
};
