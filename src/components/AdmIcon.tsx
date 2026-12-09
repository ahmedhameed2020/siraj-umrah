/** Line icons for the staff panel, drawn at 24×24 and coloured by the text around them. */
const PATHS = {
  today: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M8 14h3v3H8z',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.7-3.6 3.2-5 6.5-5s5.8 1.4 6.5 5M16 4.4a3.5 3.5 0 0 1 0 6.2M18.5 15.3c1.7.6 2.7 2 3 4.7',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16',
  bed: 'M3 18.5v-12M3 14.5h18v4M21 14.5V12a3 3 0 0 0-3-3h-7v5.5M7 12.2a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z',
  bus: 'M5 16V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5V16M4 16h16v2.5H4zM5 10.5h14M7.5 18.5V20M16.5 18.5V20',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9h3v3H8zM13 13h3v3h-3zM13 9h3M8 15h3',
  trips: 'M3 12h4l3-7 4 14 3-7h4',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0',
  chat: 'M4 5.5h16v11H10l-4.5 3.5v-3.5H4zM8 9.5h8M8 12.5h5',
  team: 'M4 5h16v14H4zM9 12.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 16c.4-1.6 1.5-2.2 3-2.2s2.6.6 3 2.2M14.5 9.5h3M14.5 12.5h3',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  docs: 'M7 3.5h7l4 4V20H7zM14 3.5V8h4M10 12h5M10 15.5h5',
  pay: 'M3 7h18v11H3zM3 11h18M7 15h4',
  visa: 'M6 3.5h12V20H6zM9 8h6M12 11.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  passport: 'M6 3.5h12V20H6zM12 15a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM8.5 11.5h7M9 18h6',
  card: 'M3 6h18v12H3zM7 10.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 0 0-3.6 0ZM6 15.5c.4-1.3 1.3-1.8 2.8-1.8s2.4.5 2.8 1.8M14 10h4M14 13h3',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19h14',
  print: 'M7 8V4h10v4M5 8h14v8h-2M7 16H5M7 13h10v7H7z',
  plus: 'M12 5v14M5 12h14',
  key: 'M14.5 13a4.5 4.5 0 1 0-4.2-2.9L4 16.4V20h3.6l.9-.9v-2h2v-2h2l.8-.8',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  money: 'M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.8 0-4.5 1.3-4.5 3.2 0 4.4 9.5 2.3 9.5 6.8 0 2-1.9 3.3-4.8 3.3-2.3 0-4-.8-4.9-2.3',
  seat: 'M7 4v9h10M7 13l-1 7M17 13l1 7M9 9h8a2 2 0 0 1 2 2v2',
  check: 'M5 12.5 10 17 19 7',
  filter: 'M4 6h16M7 12h10M10 18h4',
  hotel: 'M5 20V5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V20M3 20h18M9 8h2M13 8h2M9 11.5h2M13 11.5h2M10 20v-4h4v4',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  auto: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  // People, drawn modestly: a man in ghutra and agal, a woman in hijab, a child; no faces.
  man: 'M7.2 15.2C7.2 9 9 4.4 12 4.4s4.8 4.6 4.8 10.8M8.5 7c2.3-.8 4.7-.8 7 0M9.8 9.3h4.4v2.8a2.2 2.2 0 0 1-4.4 0zM4.8 20.5c.6-3.4 3.2-5.3 7.2-5.3s6.6 1.9 7.2 5.3',
  woman: 'M12 3.8c-2.9 0-4.7 2.4-4.7 5.2 0 2.1.9 3.5 2 4.3-2.9.8-4.6 3.2-5 7.2h15.4c-.4-4-2.1-6.4-5-7.2 1.1-.8 2-2.2 2-4.3 0-2.8-1.8-5.2-4.7-5.2ZM12 7.4c-1.2 0-2 .9-2 2.1s.8 2.2 2 2.2 2-1 2-2.2-.8-2.1-2-2.1Z',
  child: 'M12 6.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6ZM8 20v-3.2c0-2.1 1.8-3.6 4-3.6s4 1.5 4 3.6V20',
  assist: 'M10.5 5.5a1.6 1.6 0 1 0 0-.1M10.5 8v5.5h4.5l2.5 5M10.5 10.5h4M8.3 11a5 5 0 1 0 6.5 7',
  megaphone: 'M4 10v4h3l7 4V6L7 10H4ZM17 9.5a3.5 3.5 0 0 1 0 5M19.5 7a7 7 0 0 1 0 10M7 14l1.2 5h2.3L9.5 15',
  tag: 'M3.5 12.2V4.5h7.7l9.3 9.3-7.7 7.7zM8 9a1.2 1.2 0 1 0 0-.1M10 16l6-6',
  heart: 'M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10ZM9 12.5h2l1-2 1.5 4 1-2H16',
  mobile: 'M7 3h10v18H7zM10.5 18h3M10 8h4M10 11h3',
  quote: 'M4 6h16v10H9l-4 3.5V16H4zM8.5 9.5h1.8L9 12.5M13.5 9.5h1.8L14 12.5',
  chevron: 'M7 10l5 5 5-5',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
} as const
export type IconName = keyof typeof PATHS

export function AdmIcon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
