const I = ({ d, size = 20, sw = 2, children }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    {d ? <path d={d} /> : children}
  </svg>
)
export const IconHome = () => <I d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />
export const IconMore = () => <I d="M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0" />
export const IconLeft = () => <I size={18} sw={2.2} d="M15 18l-6-6 6-6" />
export const IconRight = () => <I size={18} sw={2.2} d="M9 18l6-6-6-6" />
export const IconChevron = () => <I size={18} d="M6 9l6 6 6-6" />
export const IconSide = () => <I size={18} d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16" />
export const IconInbox = ({ size = 17 }) => <I size={size} d="M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5" />
export const IconChat = ({ size = 22 }) => <I size={size} sw={1.9} d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9h8M8 12.5h5" />
export const IconPeople = ({ size = 22 }) => <I size={size} sw={1.9} d="M4 3.5h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM20 9.5a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1v3l-4-3h-3a2 2 0 0 1-2-2" />
export const IconClip = () => <I size={19} d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
export const IconOut = () => <I size={15} d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
export const IconGrip = () => <svg className="grip" aria-hidden="true" width="12" height="20" viewBox="0 0 12 20" fill="currentColor"><path d="M2 2h2v2H2zM8 2h2v2H8zM2 9h2v2H2zM8 9h2v2H8zM2 16h2v2H2zM8 16h2v2H8z" /></svg>
export const IconMoon = () => <I size={18} d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
export const IconSun = () => <I size={18}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></I>
export const IconTrash = () => <I size={18} sw={1.8} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
export const IconRepeat = () => <I size={14} d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />
export const IconTick = () => <I size={13} sw={3.2} d="M5 12.5l4.5 4.5L19 7.5" />
export const IconCalendar = () => <I size={15} d="M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4" />
export const IconSliders = () => <I size={17} d="M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
export const IconEdit = () => <I size={18} sw={1.8} d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
const S = (d) => () => <I sw={1.8} d={d} />
export const SectionIcons = {
  admin: S('M9 3h6v4H9zM6 5h12v16H6zM9 12h6M9 16h4'),
  comms: S('M4 3.5h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM20 9.5a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1v3l-4-3h-3a2 2 0 0 1-2-2'),
  notifications: S('M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 20a2 2 0 0 0 3.4 0'),
  artifacts: S('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'),
  apps: S('M5 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM16 3h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM16 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z'),
  launch: S('M12 2c4 2.5 5.5 6 5.5 9.5L15 16H9l-2.5-4.5C6.5 8 8 4.5 12 2zM12 8.5h.01M9 16l-3.5 3v-5M15 16l3.5 3v-5M12 19v3'),
  items: S('M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 9l2 2 3-3M7 15h.01M11 15h6M14 10h3'),
  analytics: S('M3 3v18h18M7 16v-4M12 16V8M17 16v-7'),
  agents: S('M7 8h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM12 8V4M9 14h.01M15 14h.01'),
  integrations: S('M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4'),
  calendar: S('M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18'),
  documents: S('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6'),
  notes: S('M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z'),
  tools: S('M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h8'),
  settings: S('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1'),
  features: S('m12 2.8 2.8 5.8 6.4.9-4.6 4.4 1.1 6.3L12 17.2l-5.7 3 1.1-6.3-4.6-4.4 6.4-.9z'),
  changelog: S('M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2'),
}

// The short logo: the "E" from the ENDOMETER wordmark, filling the full height.
export function Hex({ size = 36 }) {
  return (
    <svg role="img" aria-label="Endometer" width={size} height={size} viewBox="-9 4.2 87 87">
      <defs>
        <linearGradient id="hexE" gradientUnits="userSpaceOnUse" x1="0" y1="0.7" x2="0" y2="94.7">
          <stop offset="0" stopColor="#2bff3a" /><stop offset="0.28" stopColor="#2bff3a" /><stop offset="0.36" stopColor="#00c8ff" /><stop offset="0.64" stopColor="#1e7bff" /><stop offset="0.72" stopColor="#ff2050" /><stop offset="1" stopColor="#ff0a2a" />
        </linearGradient>
      </defs>
      <path d="M11 4.2H58A8 8 0 0 1 66 12.2V15.3A8 8 0 0 1 58 23.3H30.5A4 4 0 0 0 26.5 27.3V34.4A4 4 0 0 0 30.5 38.4H55A8 8 0 0 1 63 46.4V49.4A8 8 0 0 1 55 57.4H30.5A4 4 0 0 0 26.5 61.4V68.3A4 4 0 0 0 30.5 72.3H58A8 8 0 0 1 66 80.3V83.2A8 8 0 0 1 58 91.2H11A8 8 0 0 1 3 83.2V12.2A8 8 0 0 1 11 4.2Z" fill="url(#hexE)" />
    </svg>
  )
}
