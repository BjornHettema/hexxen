import type { ReactNode } from 'react';

export interface BrassIconProps {
  size?: number;
  className?: string;
}

function Svg({ size = 20, className, children }: BrassIconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `brass-icon ${className}` : 'brass-icon'}
    >
      {children}
    </svg>
  );
}

export function SipsTankard(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M5 7h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7Z" fill="var(--enamel-amber)" fillOpacity="0.2" />
      <path d="M15 9h2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H15" />
      <path d="M4.5 7c0-1.6 1.3-2.5 2.8-2.5.6 0 1.2.2 1.7.6.6-.7 1.6-1.1 2.7-1.1 1.8 0 3.3 1.2 3.3 3" />
      <line x1="8.5" y1="11" x2="8.5" y2="16" />
      <line x1="11.5" y1="11" x2="11.5" y2="16" />
    </Svg>
  );
}

export function LowestMark(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9" fill="var(--enamel-rust)" fillOpacity="0.18" />
      <path d="M8 9l4 4 4-4" stroke="var(--enamel-rust)" />
      <path d="M8 13.5l4 4 4-4" />
    </Svg>
  );
}

export function WitchSigil(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3L6.5 16.5h11L12 3Z" fill="var(--enamel-plum)" fillOpacity="0.26" />
      <path d="M3.5 18.5c2.6 1.2 5.5 1.8 8.5 1.8s5.9-.6 8.5-1.8" />
      <path d="M9.5 13h5" stroke="var(--enamel-plum)" />
      <circle cx="12" cy="9.5" r="1" fill="var(--enamel-plum)" stroke="none" />
    </Svg>
  );
}

export function Crown21(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M3.5 17.5L5.5 7.5l4.5 4 2-5.5 2 5.5 4.5-4 2 10Z" fill="var(--enamel-amber)" fillOpacity="0.24" />
      <line x1="4.5" y1="20" x2="19.5" y2="20" stroke="var(--enamel-amber-hi)" />
    </Svg>
  );
}

export function CowardMark(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M5 19c1.5-5.5 5.5-10.5 13.5-13.5-1.2 6.5-5 11-11.5 12.5" fill="var(--enamel-rust)" fillOpacity="0.2" />
      <path d="M5 19L16 8" />
      <path d="M9.5 11.5l1.5 2.5" />
      <path d="M12.5 9l1.2 2" />
    </Svg>
  );
}

export function LocationPin(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 21s-6.5-5.4-6.5-10.8a6.5 6.5 0 1 1 13 0C18.5 15.6 12 21 12 21Z" fill="var(--brass)" fillOpacity="0.18" />
      <circle cx="12" cy="10" r="2.3" />
    </Svg>
  );
}

export function GamesDice(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.2" fill="var(--brass)" fillOpacity="0.16" />
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function ShareTableIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v10" />
      <path d="M8.5 7.5L12 4l3.5 3.5" />
      <path d="M5 13.5v4.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4.5" />
    </Svg>
  );
}

export function TrophyRecord(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" fill="var(--enamel-amber)" fillOpacity="0.24" />
      <path d="M7 6H4.5a1.5 1.5 0 0 0-1.5 1.5v1A3.5 3.5 0 0 0 6.5 12H7" />
      <path d="M17 6h2.5A1.5 1.5 0 0 1 21 7.5v1a3.5 3.5 0 0 1-3.5 3.5H17" />
      <path d="M12 14v4" />
      <path d="M8 20h8" />
    </Svg>
  );
}

export function CameraSeatIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M7 4v9h10" />
      <path d="M7 13l-1 7" />
      <path d="M16.5 13l1 7" />
      <path d="M7 8.5h7.5a2 2 0 0 1 2 2V13" fill="var(--brass)" fillOpacity="0.16" />
      <line x1="7" y1="16.5" x2="16.5" y2="16.5" />
    </Svg>
  );
}

export function TableTopIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="5.5" fill="var(--brass)" fillOpacity="0.18" />
      <circle cx="12" cy="3.2" r="1.4" />
      <circle cx="20.8" cy="12" r="1.4" />
      <circle cx="12" cy="20.8" r="1.4" />
      <circle cx="3.2" cy="12" r="1.4" />
    </Svg>
  );
}

export function SettingsGear(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3" fill="var(--brass)" fillOpacity="0.2" />
      <path d="M12 3.5v2M12 18.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3.5 12h2M18.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      <circle cx="12" cy="12" r="6.5" />
    </Svg>
  );
}

export function RulesBook(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 6.5c-2-1.5-5-1.8-8-1.2v12.8c3-.6 6-.3 8 1.2 2-1.5 5-1.8 8-1.2V5.3c-3-.6-6-.3-8 1.2Z" fill="var(--brass)" fillOpacity="0.16" />
      <line x1="12" y1="6.5" x2="12" y2="19.3" />
    </Svg>
  );
}

export function UsersGroup(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="8.5" r="3" fill="var(--brass)" fillOpacity="0.18" />
      <path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
      <circle cx="16.5" cy="9.5" r="2.3" />
      <path d="M15.8 14.5c2 .3 3.7 1.6 4.4 4.5" />
    </Svg>
  );
}

export function PlusIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </Svg>
  );
}

export function TrashIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.5 4h5" />
      <path d="M6.5 7l1 12.2a1.8 1.8 0 0 0 1.8 1.8h5.4a1.8 1.8 0 0 0 1.8-1.8L17.5 7" fill="var(--enamel-rust)" fillOpacity="0.16" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </Svg>
  );
}

export function CopyIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" fill="var(--brass)" fillOpacity="0.16" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </Svg>
  );
}

export function CheckIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 12.5l5 5 10-11" />
    </Svg>
  );
}

export function CloseIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </Svg>
  );
}

export function LinkIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7l-1.3 1.3" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.3 2.3a4 4 0 0 0 5.7 5.7l1.3-1.3" />
    </Svg>
  );
}

export function WaterDropIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5S6 10.4 6 14.5a6 6 0 0 0 12 0C18 10.4 12 3.5 12 3.5Z" fill="var(--enamel-slate)" fillOpacity="0.28" />
      <path d="M9.5 15.2a2.6 2.6 0 0 0 2.6 2.3" stroke="var(--enamel-slate)" />
    </Svg>
  );
}

export function AlertMark(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.8L3.2 19.5h17.6L12 3.8Z" fill="var(--enamel-rust)" fillOpacity="0.2" />
      <line x1="12" y1="9.5" x2="12" y2="14" />
      <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function ArrowBackIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <line x1="19" y1="12" x2="5" y2="12" />
      <path d="M11 6l-6 6 6 6" />
    </Svg>
  );
}

export function MenuLinesIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </Svg>
  );
}

export function ReloadIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
    </Svg>
  );
}

export function FeedbackIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M4 5.5A2 2 0 0 1 6 3.5h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-15Z" fill="var(--brass)" fillOpacity="0.16" />
      <line x1="8" y1="8.5" x2="16" y2="8.5" />
      <line x1="8" y1="12" x2="13.5" y2="12" />
    </Svg>
  );
}

export function BellIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M18 9a6 6 0 1 0-12 0c0 7-3 7.5-3 9.5h18c0-2-3-2.5-3-9.5Z" fill="var(--brass)" fillOpacity="0.18" />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" />
    </Svg>
  );
}

export function UndoIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M9 14L4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </Svg>
  );
}

export function SkipIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <polygon points="5 5 15 12 5 19 5 5" fill="var(--brass)" fillOpacity="0.16" />
      <line x1="19" y1="5" x2="19" y2="19" />
    </Svg>
  );
}

export function ChevronRightIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function EditIcon(props: BrassIconProps) {
  return (
    <Svg {...props}>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="var(--brass)" fillOpacity="0.16" />
      <path d="M14.5 5.5l3 3" />
    </Svg>
  );
}
