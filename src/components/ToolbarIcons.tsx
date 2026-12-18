import React from "react";

interface IconProps {
  className?: string;
}

/** Circular 270° counter-clockwise arc with solid triangular arrowhead */
export const UndoIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.6 8.5A6.7 6.7 0 1 1 6.3 15.8"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M4.5 5.2V10.6H9.9L4.5 5.2Z" fill="currentColor" />
  </svg>
);

/** Circular 270° clockwise arc with solid triangular arrowhead */
export const RedoIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M16.4 8.5A6.7 6.7 0 1 0 17.7 15.8"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M19.5 5.2V10.6H14.1L19.5 5.2Z" fill="currentColor" />
  </svg>
);

/** Crisp downward arrow over horizontal baseline */
export const PullIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 4.5V15.5M12 15.5L7.5 11M12 15.5L16.5 11"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6.5 19.2H17.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

/** Crisp upward arrow over horizontal baseline */
export const PushIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 15.5V4.5M12 4.5L7.5 9M12 4.5L16.5 9"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6.5 19.2H17.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

/** Bold 3-node Git branch glyph with hollow rings and smooth curve */
export const BranchIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="8" cy="6.2" r="2.2" stroke="currentColor" strokeWidth="2" />
    <circle cx="8" cy="17.8" r="2.2" stroke="currentColor" strokeWidth="2" />
    <circle cx="16.2" cy="9.2" r="2.2" stroke="currentColor" strokeWidth="2" />
    <path
      d="M8 8.4V15.6"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M8 15.2C8 12.6 16.2 13.6 16.2 11.4"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

/** Open inbox tray with downward arrow (Stash) */
export const StashIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.8V12.8M12 12.8L9 9.8M12 12.8L15 9.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.5 11.2L4.2 14.5V19.2H19.8V14.5L16.5 11.2"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.4 14.6H8.6L10 16.4H14L15.4 14.6H19.6"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Open inbox tray with upward arrow (Pop Stash) */
export const PopStashIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 13V4M12 4L9 7M12 4L15 7"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.5 11.2L4.2 14.5V19.2H19.8V14.5L16.5 11.2"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.4 14.6H8.6L10 16.4H14L15.4 14.6H19.6"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Sharp >_ prompt glyph */
export const TerminalPromptIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.2 6.8L11.2 12L5.2 17.2"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12.6 17.8H19"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </svg>
);

/** Magic command bar + sparkle stars (Actions palette) */
export const ActionsSparkleIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="4.5"
      y="9.8"
      width="15"
      height="4.4"
      rx="1.2"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M12 3.5V6.5M10.5 5H13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M12 17.5V20.5M10.5 19H13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="17.5" cy="6" r="1" fill="currentColor" />
    <circle cx="6.5" cy="18.2" r="1" fill="currentColor" />
  </svg>
);

/** Bold crisp magnifying glass (Search) */
export const SearchLensIcon: React.FC<IconProps> = ({ className = "w-[18px] h-[18px]" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="10.8" cy="10.8" r="6" stroke="currentColor" strokeWidth="2" />
    <path
      d="M15.4 15.4L19.6 19.6"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

/** Crisp solid downward triangle caret for dropdowns */
export const SolidCaretDown: React.FC<IconProps> = ({ className = "w-2.5 h-2.5" }) => (
  <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
    <path d="M2.2 4.2L6 8.3L9.8 4.2H2.2Z" />
  </svg>
);
