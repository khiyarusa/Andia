import type { CSSProperties, ReactNode } from 'react';

export type IconName =
  | 'pages'
  | 'components'
  | 'data'
  | 'logic'
  | 'templates'
  | 'output'
  | 'undo'
  | 'redo'
  | 'edit'
  | 'play'
  | 'sun'
  | 'moon'
  | 'rotate'
  | 'phone'
  | 'small'
  | 'medium'
  | 'large'
  | 'textSize'
  | 'safeArea'
  | 'history'
  | 'download'
  | 'send'
  | 'sparkles'
  | 'stop'
  | 'close'
  | 'plus'
  | 'trash'
  | 'copy'
  | 'check'
  | 'image'
  | 'text'
  | 'button'
  | 'card'
  | 'input'
  | 'code'
  | 'eye'
  | 'key'
  | 'chevron'
  | 'arrowBack'
  | 'home'
  | 'shop'
  | 'cart'
  | 'minus'
  | 'receipt'
  | 'user'
  | 'phone'
  | 'location'
  | 'share'
  | 'star'
  | 'heart'
  | 'tag'
  | 'gift'
  | 'search'
  | 'toggle';

const paths: Record<IconName, ReactNode> = {
  pages: (
    <>
      <path d="M7 3.5h7l4 4v13H7z" />
      <path d="M14 3.5v4h4M10 12h5M10 15.5h5" />
    </>
  ),
  components: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <path d="M16.5 13.5v6M13.5 16.5h6" />
    </>
  ),
  data: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </>
  ),
  logic: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="12" r="2.5" />
      <circle cx="7" cy="18" r="2.5" />
      <path d="M8.4 6.8l7.2 4.2M8.8 16.6l6.9-3.4" />
    </>
  ),
  templates: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="3" />
      <path d="M3.5 9h17M9 9v11" />
    </>
  ),
  output: (
    <>
      <path d="M4 8.5L12 4l8 4.5v7L12 20l-8-4.5z" />
      <path d="M4 8.5l8 4.5 8-4.5M12 13v7" />
    </>
  ),
  undo: <path d="M9 7L4.5 11.5 9 16M5 11.5h8.5a5 5 0 015 5V18" />,
  redo: <path d="M15 7l4.5 4.5L15 16M19 11.5h-8.5a5 5 0 00-5 5V18" />,
  edit: (
    <>
      <path d="M4 20l4.2-1 10-10a2.1 2.1 0 00-3-3l-10 10z" />
      <path d="M13.8 7.4l2.8 2.8" />
    </>
  ),
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M21.5 12h-2.2M4.7 12H2.5M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6M18.7 18.7l-1.6-1.6M6.9 6.9L5.3 5.3" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" />,
  rotate: (
    <>
      <path d="M20 11a8 8 0 10-2.3 6.3" />
      <path d="M20 5v6h-6" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="3" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  small: (
    <>
      <rect x="8" y="4" width="8" height="16" rx="2.4" />
      <path d="M10.5 17h3" />
    </>
  ),
  medium: (
    <>
      <rect x="6.5" y="3" width="11" height="18" rx="3" />
      <path d="M10 18h4" />
    </>
  ),
  large: (
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="3.2" />
      <path d="M9.5 18.5h5" />
    </>
  ),
  textSize: (
    <>
      <path d="M5 18L9.5 6h1L15 18M6.8 14h6.4" />
      <path d="M17 18l3-8h.7l3 8M17.9 15.5h4.4" />
    </>
  ),
  safeArea: (
    <>
      <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
      <path d="M9 9h6v6H9z" strokeDasharray="2 2" />
    </>
  ),
  history: (
    <>
      <path d="M4 12a8 8 0 108-8 8 8 0 00-6.7 3.6" />
      <path d="M4 4v4h4M12 8v4.5l3 1.8" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10M8 10.5l4 4 4-4" />
      <path d="M5 19h14" />
    </>
  ),
  send: (
    <>
      <path d="M20 4L4 10.5l6.5 2.5L13 19.5z" />
      <path d="M10.5 13L20 4" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: (
    <>
      <path d="M5 7h14M9 7V4.5h6V7M7 7l.8 12.5h8.4L17 7" />
      <path d="M10 10.5v6M14 10.5v6" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="11" rx="2.5" />
      <path d="M16 8V6.5A2.5 2.5 0 0013.5 4h-8A2.5 2.5 0 003 6.5v8A2.5 2.5 0 005.5 17H8" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="M4 16.5l5-4 4 3 2.5-2 4.5 3.5" />
    </>
  ),
  text: <path d="M5 6h14M12 6v13M9 19h6" />,
  button: (
    <>
      <rect x="3.5" y="8" width="17" height="8" rx="4" />
      <path d="M8 12h8" />
    </>
  ),
  card: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M4 10h16M9 14h6" />
    </>
  ),
  input: (
    <>
      <rect x="3.5" y="7" width="17" height="10" rx="2.5" />
      <path d="M7 10v4" />
    </>
  ),
  code: <path d="M8.5 8L4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" />,
  eye: (
    <>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12H21M17 12v3M20 12v2.5" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  arrowBack: <path d="M14.5 6L8.5 12l6 6M9 12h11" />,
  home: (
    <>
      <path d="M4 11l8-7 8 7" />
      <path d="M6.5 10v9.5h11V10M10 19.5v-5h4v5" />
    </>
  ),
  shop: (
    <>
      <path d="M4 9l1.5-4.5h13L20 9" />
      <path d="M4 9c0 1.5 1.3 2.5 2.7 2.5S9.3 10.5 9.3 9c0 1.5 1.3 2.5 2.7 2.5s2.7-1 2.7-2.5c0 1.5 1.3 2.5 2.7 2.5S20 10.5 20 9" />
      <path d="M5.5 11.5v8h13v-8M10 19.5v-4.5h4v4.5" />
    </>
  ),
  cart: (
    <>
      <path d="M3.5 5h2l1.8 9.5h10.2L19.5 8H6.2" />
      <circle cx="9" cy="18.5" r="1.3" />
      <circle cx="16.5" cy="18.5" r="1.3" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  receipt: (
    <>
      <path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8.5h6M9 12.5h6" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.5 3.5-5.2 7-5.2s6.2 1.7 7 5.2" />
    </>
  ),
  location: (
    <>
      <path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 10-13 0c0 5.4 6.5 11 6.5 11z" />
      <circle cx="12" cy="10" r="2.2" />
    </>
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="17.5" cy="5.5" r="2.5" />
      <circle cx="17.5" cy="18.5" r="2.5" />
      <path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" />,
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0112 7.2 4.5 4.5 0 0119.5 10c0 5.4-7.5 10-7.5 10z" />,
  tag: (
    <>
      <path d="M3.5 12.2V4.5h7.7l9.3 9.3-7.7 7.7z" />
      <circle cx="8" cy="8" r="1.3" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M4 13h16M12 9v11M12 9C10.5 5 6.5 5 6.5 7.7 6.5 9 9 9 12 9zM12 9c1.5-4 5.5-4 5.5-1.3 0 1.3-2.5 1.3-5.5 1.3z" />
    </>
  ),
  toggle: (
    <>
      <rect x="3.5" y="7" width="17" height="10" rx="5" />
      <circle cx="15.5" cy="12" r="2.6" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
};

export function Icon({
  name,
  size = 20,
  style,
  className,
}: {
  name: IconName;
  size?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      {paths[name]}
    </svg>
  );
}
