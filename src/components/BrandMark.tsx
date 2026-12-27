export function BrandMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="21.5" stroke="currentColor" strokeOpacity="0.26" />
      <path d="M24 7.5c10.5 0 17.5 6.8 17 15.4-.5 7.6-6.4 12.6-13.6 12.6" stroke="#ee6a4b" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M24 40.5c-10.5 0-17.5-6.8-17-15.4.5-7.6 6.4-12.6 13.6-12.6" stroke="currentColor" strokeOpacity="0.88" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M24 14.5c5.4 0 9.5 3.8 9.5 9.2 0 4.8-3.7 8.3-8.3 8.3" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24 33.5c-5.4 0-9.5-3.8-9.5-9.2 0-4.8 3.7-8.3 8.3-8.3" stroke="#f4c95d" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="24" cy="24" r="2.6" fill="#f4c95d" />
      <g fill="#f4c95d">
        <circle cx="24" cy="4" r="1.1" />
        <circle cx="24" cy="44" r="1.1" />
        <circle cx="4" cy="24" r="1.1" />
        <circle cx="44" cy="24" r="1.1" />
      </g>
    </svg>
  );
}
