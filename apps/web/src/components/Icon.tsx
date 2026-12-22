/** Small line icons, 16px, drawn in currentColor. */
const PATHS = {
  map: 'M2 4.5 6 3l4 1.5L14 3v8.5L10 13l-4-1.5L2 13zM6 3v8.5M10 4.5V13',
  review: 'M3 8.5 6 11.5 13 4.5',
  trace: 'M3 3v4a3 3 0 0 0 3 3h7M10 7l3 3-3 3',
  ask: 'M3 3.5h10v7H7l-3 2.5v-2.5H3z',
  settings:
    'M14.38 6.30L14.38 9.70L12.68 9.45L12.33 10.29L13.71 11.31L11.31 13.71L10.29 12.33L9.45 12.68L9.70 14.38L6.30 14.38L6.55 12.68L5.71 12.33L4.69 13.71L2.29 11.31L3.67 10.29L3.32 9.45L1.62 9.70L1.62 6.30L3.32 6.55L3.67 5.71L2.29 4.69L4.69 2.29L5.71 3.67L6.55 3.32L6.30 1.62L9.70 1.62L9.45 3.32L10.29 3.67L11.31 2.29L13.71 4.69L12.33 5.71L12.68 6.55zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  home: 'M2.5 7 8 2.5 13.5 7v6.5h-4v-4h-3v4h-4z',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3 13.5 13.5',
  sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1',
  moon: 'M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z',
  system: 'M2 3h12v8H2zM6 14h4M8 11v3',
  plus: 'M8 3v10M3 8h10',
  scan: 'M2.5 8a5.5 5.5 0 0 1 9.6-3.6M13.5 8a5.5 5.5 0 0 1-9.6 3.6M12.5 2v3h-3M3.5 14v-3h3',
  close: 'M4 4l8 8M12 4l-8 8',
  sparkle: 'M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M4 12l2-2M10 6l2-2',
  check: 'M3 8.5 6 11.5 13 4.5',
  globe:
    'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM1.5 8h13M8 1.5c-2 2-2 11 0 13M8 1.5c2 2 2 11 0 13',
  shield: 'M8 1.5 13 3.5v4c0 3-2.2 5.6-5 7-2.8-1.4-5-4-5-7v-4zM5.5 8l1.8 1.8L10.8 6.3',
  arrow: 'M3 8h10M9 4l4 4-4 4',
  back: 'M13 8H3M7 4 3 8l4 4',
  memory: 'M4 2.5h5.5L12 5v8.5H4zM9.5 2.5V5H12M6 8h4M6 10.5h4',
  user: 'M8 2.5a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5zM2.5 13.5c.8-2.4 2.9-3.75 5.5-3.75s4.7 1.35 5.5 3.75',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
