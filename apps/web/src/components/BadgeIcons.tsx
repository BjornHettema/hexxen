import { useId } from 'react';
import type { BadgeId } from '@hexxen/engine';

export interface BadgeMedallionProps {
  id: BadgeId;
  unlocked?: boolean;
  size?: number;
  shimmer?: boolean;
  className?: string;
}

const ENAMEL: Record<BadgeId, { center: string; edge: string; accent: string }> = {
  'unlucky-11': { center: '#5c2620', edge: '#2b120e', accent: '#f0b26a' },
  'lucky-32': { center: '#1f533b', edge: '#0f281c', accent: '#f5d27b' },
  'witch-cauldron': { center: '#4c2c6b', edge: '#221332', accent: '#d8b4f8' },
  'centurion-100': { center: '#6b4714', edge: '#2d1c07', accent: '#ffd980' },
  'iron-witch': { center: '#353e4a', edge: '#181c22', accent: '#c9d6e5' },
  'high-roller': { center: '#1a4a44', edge: '#0c2421', accent: '#ffd978' },
  'need-glasses': { center: '#5a3a18', edge: '#261708', accent: '#f3d99b' },
  apprentice: { center: '#24485c', edge: '#10222d', accent: '#f3d078' },
  daredevil: { center: '#7a2f12', edge: '#341106', accent: '#ffc46b' },
};

function Motif({ id, unlocked, accent }: { id: BadgeId; unlocked: boolean; accent: string }) {
  const stroke = unlocked ? accent : '#6e5c45';
  const fill = unlocked ? accent : '#4a3d2d';
  switch (id) {
    case 'unlucky-11':
      return (
        <g stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="11.5" y="16" width="9.5" height="9.5" rx="2" fill={unlocked ? '#2b120e' : '#1e160f'} />
          <rect x="27" y="22.5" width="9.5" height="9.5" rx="2" fill={unlocked ? '#2b120e' : '#1e160f'} />
          <circle cx="16.25" cy="20.75" r="1.4" fill={fill} stroke="none" />
          <circle cx="31.75" cy="27.25" r="1.4" fill={fill} stroke="none" />
          <path d="M22.5 14 L25.5 22 L22 25 L26 34" strokeWidth="1.8" />
        </g>
      );
    case 'lucky-32':
      return (
        <g stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 11 L26.9 18.6 L35 19.1 L28.6 24.1 L30.7 32 L24 27.3 L17.3 32 L19.4 24.1 L13 19.1 L21.1 18.6 Z" fill={unlocked ? 'rgba(245,210,123,0.18)' : 'none'} />
          <text
            x="24"
            y="25.2"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="Georgia, serif"
            fill={fill}
            stroke="none"
          >
            32
          </text>
        </g>
      );
    case 'witch-cauldron':
      return (
        <g stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 23 H34 C34.5 31 30 35.5 24 35.5 C18 35.5 13.5 31 14 23 Z" fill={unlocked ? 'rgba(216,180,248,0.18)' : 'none'} />
          <path d="M12.5 23 H35.5" strokeWidth="2.4" />
          <path d="M17.5 34.5 L15.5 37.5 M30.5 34.5 L32.5 37.5" strokeWidth="2" />
          <circle cx="19" cy="17.5" r="2.2" fill={fill} stroke="none" />
          <circle cx="24.5" cy="14" r="1.8" fill={fill} stroke="none" />
          <circle cx="29" cy="18" r="1.5" fill={fill} stroke="none" />
        </g>
      );
    case 'centurion-100':
      return (
        <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M15.5 33 C12 29 12 20 16 15.5" />
          <path d="M32.5 33 C36 29 36 20 32 15.5" />
          <path d="M19 35 H29" strokeWidth="2" />
          <text
            x="24"
            y="27"
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="800"
            fontFamily="Georgia, serif"
            fill={fill}
            stroke="none"
          >
            100
          </text>
        </g>
      );
    case 'iron-witch':
      return (
        <g stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 11 L16.5 28.5 H31.5 Z" fill={unlocked ? 'rgba(201,214,229,0.16)' : 'none'} />
          <path d="M11 30.5 Q24 34 37 30.5" strokeWidth="2.3" />
          <path d="M19.5 23 H28.5" strokeWidth="1.8" />
          <path d="M24 33 L20 35.5 M24 33 L28 35.5" strokeWidth="1.6" />
        </g>
      );
    case 'high-roller':
      return (
        <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M15.5 21 L14 14 L19.5 18 L24 12 L28.5 18 L34 14 L32.5 21 Z" fill={unlocked ? 'rgba(255,217,120,0.22)' : 'none'} />
          <path d="M15.5 21 H32.5" strokeWidth="2" />
          <path d="M13.5 29.5 L15.2 27.8 L16.9 29.5 L15.2 31.2 Z" fill={fill} stroke="none" />
          <path d="M31.1 29.5 L32.8 27.8 L34.5 29.5 L32.8 31.2 Z" fill={fill} stroke="none" />
          <text
            x="24"
            y="33.5"
            textAnchor="middle"
            fontSize="11.5"
            fontWeight="800"
            fontFamily="Georgia, serif"
            fill={fill}
            stroke="none"
          >
            21
          </text>
        </g>
      );
    case 'need-glasses':
      return (
        <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M12 22 L9.5 20.5" strokeWidth="1.9" />
          <path d="M36 22 L38.5 20.5" strokeWidth="1.9" />
          <path d="M21 23 Q24 20.5 27 23" strokeWidth="2" />
          <rect x="12" y="18.5" width="9" height="12.5" rx="2.5" fill={unlocked ? 'rgba(243,217,155,0.22)' : 'none'} />
          <rect x="27" y="18.5" width="9" height="12.5" rx="2.5" fill={unlocked ? 'rgba(243,217,155,0.22)' : 'none'} />
          <path d="M12.5 21.5 H20.5" strokeWidth="2" />
          <path d="M27.5 21.5 H35.5" strokeWidth="2" />
          <path d="M13 18.5 Q16.5 15.8 20 18.5" fill={unlocked ? fill : 'none'} strokeWidth="1.5" />
          <path d="M28 18.5 Q31.5 15.8 35 18.5" fill={unlocked ? fill : 'none'} strokeWidth="1.5" />
        </g>
      );
    case 'apprentice':
      return (
        <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 21 C20.5 18.8 16.5 18.5 12.5 19.5 V33 C16.5 32 20.5 32.3 24 34.5 C27.5 32.3 31.5 32 35.5 33 V19.5 C31.5 18.5 27.5 18.8 24 21 Z" fill={unlocked ? 'rgba(243,208,120,0.16)' : 'none'} />
          <path d="M24 21 V34.5" strokeWidth="1.6" />
          <path d="M15.8 24 H20.8 M15.8 28 H20.8 M27.2 24 H32.2 M27.2 28 H32.2" strokeWidth="1.4" />
          <path d="M24 11 L25.2 14.3 L28.5 15.5 L25.2 16.7 L24 20 L22.8 16.7 L19.5 15.5 L22.8 14.3 Z" fill={fill} stroke="none" />
        </g>
      );
    case 'daredevil':
      return (
        <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 9.5 C25.5 14.5 32.5 17.5 32.5 26 C32.5 31.8 28.8 36 24 36 C19.2 36 15.5 31.8 15.5 26 C15.5 22.6 17.2 20.3 19 18.4 C19.3 20.6 20.2 21.8 21.4 22.4 C20.9 17.6 22 12.8 24 9.5 Z" fill={unlocked ? 'rgba(255,196,107,0.2)' : 'none'} />
          <text
            x="24"
            y="32"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="Georgia, serif"
            fill={fill}
            stroke="none"
          >
            21
          </text>
        </g>
      );
  }
}

export function BadgeMedallion({
  id,
  unlocked = true,
  size = 48,
  shimmer = false,
  className,
}: BadgeMedallionProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rimId = `rim-${uid}`;
  const enamelId = `enamel-${uid}`;
  const palette = ENAMEL[id];
  const cls = [
    'badge-medallion',
    unlocked ? 'unlocked' : 'locked',
    shimmer && unlocked ? 'shimmer' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={cls} style={{ inlineSize: size, blockSize: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size} focusable="false">
        <defs>
          <linearGradient id={rimId} x1="0" y1="0" x2="1" y2="1">
            {unlocked ? (
              <>
                <stop offset="0%" stopColor="#f5d27b" />
                <stop offset="48%" stopColor="#b8842e" />
                <stop offset="100%" stopColor="#6e4a18" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#4f4232" />
                <stop offset="100%" stopColor="#261e16" />
              </>
            )}
          </linearGradient>
          <radialGradient id={enamelId} cx="38%" cy="32%" r="68%">
            {unlocked ? (
              <>
                <stop offset="0%" stopColor={palette.center} />
                <stop offset="100%" stopColor={palette.edge} />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#251c14" />
                <stop offset="100%" stopColor="#140e09" />
              </>
            )}
          </radialGradient>
        </defs>
        <circle cx="24" cy="24" r="22" fill={`url(#${rimId})`} stroke={unlocked ? '#3e2910' : '#1b140d'} strokeWidth="1.2" />
        <circle cx="24" cy="24" r="17.5" fill={`url(#${enamelId})`} stroke={unlocked ? '#e7c169' : '#3d3226'} strokeWidth="0.9" strokeOpacity="0.65" />
        <circle cx="24" cy="24" r="19.8" fill="none" stroke={unlocked ? '#462f12' : '#211811'} strokeWidth="0.8" strokeDasharray="2.2 2.4" />
        <Motif id={id} unlocked={unlocked} accent={palette.accent} />
      </svg>
    </span>
  );
}

export function BadgeStrip({ badges, size = 20 }: { badges?: readonly BadgeId[] | undefined; size?: number }) {
  if (!badges || badges.length === 0) return null;
  return (
    <span className="badge-strip" aria-hidden="true">
      {badges.map((id) => (
        <BadgeMedallion key={id} id={id} unlocked size={size} />
      ))}
    </span>
  );
}
