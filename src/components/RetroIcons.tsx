type IconProps = {
  className?: string
  size?: number
}

export function RetroFileIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <path
        d="M2 1h7l3 3v11H2V1z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="miter"
      />
      <path d="M9 1v3h3" fill="var(--surface, #fffef9)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4 7h8M4 9.5h6M4 12h8" stroke="var(--surface, #fffef9)" strokeWidth="1.2" />
    </svg>
  )
}

export function RetroCanvasIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <rect x="1" y="2" width="14" height="12" fill="currentColor" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M1 5h14M5 5v9M10 5v9M1 8h14M1 11h14"
        stroke="var(--surface, #fffef9)"
        strokeWidth="0.8"
      />
    </svg>
  )
}

export function RetroCalendarIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <rect x="1" y="3" width="14" height="12" fill="currentColor" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1 6.5h14" stroke="var(--surface, #fffef9)" strokeWidth="1.2" />
      <path d="M4 1.5v3M12 1.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <path
        d="M3.5 9h1.5M7.25 9h1.5M11 9h1.5M3.5 12h1.5M7.25 12h1.5M11 12h1.5"
        stroke="var(--surface, #fffef9)"
        strokeWidth="1.3"
        strokeLinecap="square"
      />
    </svg>
  )
}

export function RetroTargetIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="8" cy="8" r="3.8" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="8" cy="8" r="1.1" fill="currentColor" />
    </svg>
  )
}

export function RetroSpeedIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <path
        d="M1 13a7 7 0 0 1 14 0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <path d="M8 13l4-5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <circle cx="8" cy="13" r="1.2" fill="currentColor" />
    </svg>
  )
}

export function RetroImageIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
    >
      <rect x="1" y="2" width="14" height="12" fill="currentColor" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M1 10l4-3 3 2 3-4 4 5v2H1v-2z"
        fill="var(--surface, #fffef9)"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="miter"
      />
      <circle cx="5" cy="6" r="1.2" fill="var(--surface, #fffef9)" stroke="currentColor" strokeWidth="0.8" />
    </svg>
  )
}
