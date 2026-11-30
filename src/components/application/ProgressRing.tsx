export function ProgressRing({ value, label }: { value: number; label: string }) {
  const clampedValue = Math.max(0, Math.min(100, value));
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clampedValue / 100);
  return (
    <div className="flex items-center gap-3" role="img" aria-label={`${label}: ${Math.round(clampedValue)} percent`}>
      <svg className="size-16 -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
        <circle cx="36" cy="36" r={radius} fill="none" stroke="currentColor" strokeWidth="6" className="text-muted" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          strokeWidth="6"
          className="text-primary transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <span className="max-w-32 text-sm font-semibold">{label}</span>
    </div>
  );
}
