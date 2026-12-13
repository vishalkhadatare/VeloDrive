interface VeloDriveLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "h-9 w-9 rounded-[11px]",
  md: "h-11 w-11 rounded-[12px]",
  lg: "h-14 w-14 rounded-[14px]",
};

/**
 * Custom geometric "V" prism & stacked drive-blade vector emblem with
 * an animated 4-color gradient stroke (no third-party branding).
 */
export function VeloDriveLogo({
  size = "sm",
  className = "",
}: VeloDriveLogoProps) {
  const gradId = `vd-logo-grad-${size}`;
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center bg-[#0F172A] shadow-sm ring-1 ring-white/10 ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-5/6 w-5/6"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4285F4" />
            <stop offset="35%" stopColor="#EA4335" />
            <stop offset="68%" stopColor="#FBBC05" />
            <stop offset="100%" stopColor="#34A853" />
          </linearGradient>
        </defs>
        {/* Outer dual stacked drive blades forming an abstract V prism */}
        <path
          d="M6.5 8.5L16 24.5L25.5 8.5"
          stroke={`url(#${gradId})`}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11 8.5L16 17.5L21 8.5"
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.88"
        />
        {/* Crisp drive platter horizon tick */}
        <circle cx="16" cy="24.5" r="1.4" fill="#FFFFFF" opacity="0.95" />
      </svg>
    </div>
  );
}
