export function VanoraMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="28" height="28" rx="6" stroke="#234232" strokeWidth="1.5" />
      <path d="M9 10L16 23L23 10" stroke="#234232" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 7C17.5 9.5 17.5 12 16 14C14.5 12 14.5 9.5 16 7Z" fill="#8C6D46" />
    </svg>
  );
}
