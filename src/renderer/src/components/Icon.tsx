import type { ReactNode } from 'react'

export type IconName =
  | 'logo'
  | 'plus'
  | 'cursor'
  | 'frame'
  | 'split'
  | 'history'
  | 'help'
  | 'settings'
  | 'download'
  | 'upload'
  | 'rotate'
  | 'flip-horizontal'
  | 'flip-vertical'
  | 'refresh'
  | 'undo'
  | 'redo'
  | 'copy'
  | 'folder'
  | 'grid'
  | 'droplet'
  | 'sun'
  | 'moon'
  | 'minimize'
  | 'maximize'
  | 'expand'
  | 'close'
  | 'check'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'unlock'
  | 'image'
  | 'video'
  | 'audio'
  | 'text'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'search'
  | 'arrow-up'
  | 'stop'
  | 'target'
  | 'link'
  | 'github'
  | 'plug'
  | 'server'
  | 'smartphone'
  | 'magnet'
  | 'minimap'
  | 'folder-plus'
  | 'edit'
  | 'trash'
  | 'library'
  | 'move'
  | 'more'
  | 'scissors'
  | 'crop'
  | 'film'
  | 'layers'
  | 'sparkles'
  | 'pin'
  | 'keyboard'
  | 'robot'
  | 'users'
  | 'bell'
  | 'play'
  | 'pause'
  | 'volume'
  | 'volume-mute'
  | 'step-back'
  | 'step-forward'
  | 'fullscreen'
  | 'paperclip'
  | 'face'
  | 'pose'
  | 'model3d'
  | 'orbit'
  | 'texture'
  | 'camera-plus'
  | 'camera'
  | 'screenshot'
  | 'wrench'
  | 'sliders'
  | 'zoom-in'
  | 'zoom-out'
  | 'follow-cam'
  | 'arrow-up-down'
  | 'arrows-move'
  | 'scale'
  | 'keyframe'
  | 'save'
  | 'arrow-down'
  | 'camera-path'
  | 'object-path'
  | 'follow-path'
const paths: Record<IconName, ReactNode> = {
  logo: (
    <>
      <path d="M4 7.5 12 3l8 4.5-8 4.5z" fill="currentColor" stroke="none" />
      <path d="m4 12.5 8 4.5 8-4.5" />
      <path d="m4 16.5 8 4.5 8-4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12 4 4L19 6" />,
  pose: (
    <>
      <circle cx="12" cy="5.2" r="1.85" />
      <path d="M4.6 10h14.8a1.15 1.15 0 0 1 0 2.3h-4.1l1.25 5.8a0.95 0.95 0 0 1-1.8 0.57L12 14.3l-2.75 4.37a0.95 0.95 0 0 1-1.8-0.57l1.25-5.8H4.6a1.15 1.15 0 0 1 0-2.3z" />
    </>
  ),
  model3d: (
    <>
      <path d="M12 2.8 20.5 7.3v9.4L12 21.2 3.5 16.7V7.3z" />
      <path d="M3.5 7.3 12 11.8l8.5-4.5" />
      <path d="M12 11.8v9.4" />
    </>
  ),
  face: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 9.8h.01M15 9.8h.01" />
      <path d="M9 14.2c.8 1 1.8 1.5 3 1.5s2.2-.5 3-1.5" />
    </>
  ),
  cursor: <path d="M4.5 3.5 11 20l2.4-6.1L19.5 11z" />,
  frame: (
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
  ),
  split: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M12 4v16" />
    </>
  ),
  history: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.6v.4" />
      <path d="M12 17.2h.01" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="7" cy="17" r="2.2" />
    </>
  ),
  download: <path d="M12 3.5v11M7.5 10 12 14.5 16.5 10M4 20h16" />,
  upload: (
    <>
      <path d="M12 14.5V4.5M8 8.5l4-4 4 4" />
      <path d="M5.5 13.5v3.75a2.25 2.25 0 0 0 2.25 2.25h8.5a2.25 2.25 0 0 0 2.25-2.25V13.5" />
    </>
  ),
  rotate: (
    <>
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </>
  ),
  'flip-horizontal': (
    <>
      <path d="M12 3v18" />
      <path d="M8.5 7 3.5 12l5 5" />
      <path d="M15.5 7l5 5-5 5" />
    </>
  ),
  'flip-vertical': (
    <>
      <path d="M3 12h18" />
      <path d="M7 8.5 12 3.5l5 5" />
      <path d="M7 15.5l5 5 5-5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 6.3" />
      <path d="M20 4.5V11h-6.5" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h9a6 6 0 0 1 0 12h-1" />
    </>
  ),
  redo: (
    <>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9h-9a6 6 0 0 0 0 12h1" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>
  ),
  folder: <path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z" />,
  grid: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  droplet: <path d="M12 3.2s6 5.9 6 9.8a6 6 0 0 1-12 0c0-3.9 6-9.8 6-9.8z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.8 6.8 0 0 0 9.7 9.7z" />,
  minimize: <path d="M5 12h14" />,
  maximize: <rect x="5.5" y="5.5" width="13" height="13" rx="1.5" />,
  expand: (
    <>
      <path d="M9 4H4v5" />
      <path d="M15 4h5v5" />
      <path d="M9 20H4v-5" />
      <path d="M15 20h5v-5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.4" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M3.5 3.5l17 17" />
      <path d="M10.6 5.9c.5-.1.9-.1 1.4-.1 6 0 9.5 6.2 9.5 6.2a15.5 15.5 0 0 1-2.9 3.7M6.6 7.2A15.6 15.6 0 0 0 2.5 12S6 18.2 12 18.2c1.4 0 2.7-.2 3.9-.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 7.4-2" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="9.5" r="1.6" />
      <path d="m4.5 17 4.2-4.2a1.5 1.5 0 0 1 2.1 0L15 17M13.5 15.5l2.2-2.2a1.5 1.5 0 0 1 2.1 0l2.7 2.7" />
    </>
  ),
  video: (
    <>
      <rect x="3.5" y="5.5" width="12" height="13" rx="2" />
      <path d="m15.5 10 5-2.8v9.6l-5-2.8z" />
    </>
  ),
  audio: <path d="M3 12h2.2l1.8-4.5 3 9 2.6-7 1.8 2.5H21" />,
  text: <path d="M5 6.5h14M5 12h14M5 17.5h9" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  'chevron-left': <path d="m15 6-6 6 6 6" />,
  'chevron-right': <path d="m9 6 6 6-6 6" />,
  'arrow-up': <path d="M12 19V5M6 11l6-6 6 6" />,
  stop: (
    <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none" />
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  link: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="12" r="2.5" />
      <path d="M8.5 12h7" />
    </>
  ),
  github: (
    <path
      fill="currentColor"
      stroke="none"
      d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
    />
  ),
  plug: (
    <>
      <path d="M9 3v4M15 3v4" />
      <path d="M7 7h10v3.5a5 5 0 0 1-10 0z" />
      <path d="M12 15.5V21" />
    </>
  ),
  smartphone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18.5h2" />
    </>
  ),
  server: (
    <>
      <rect x="3.5" y="4" width="17" height="6.5" rx="1.5" />
      <rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" />
      <path d="M7 7.25h.01M7 16.75h.01M11 7.25h6M11 16.75h6" />
    </>
  ),
  magnet: (
    <>
      <path d="M6 4v8a6 6 0 0 0 12 0V4" />
      <path d="M6 9h4M14 9h4" />
    </>
  ),
  'folder-plus': (
    <>
      <path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z" />
      <path d="M12 11v5M9.5 13.5h5" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l10-10-4-4L4 16z" />
      <path d="m14 6 4 4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  move: (
    <>
      <path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z" />
      <path d="M8.5 12.5h6M12 10l2.5 2.5L12 15" />
    </>
  ),
  library: (
    <>
      <path d="M4 5.5h4v14H4zM10 5.5h4v14h-4z" />
      <path d="m16.5 6 3.2-1 2.3 13.5-3.2 1z" />
    </>
  ),
  minimap: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <rect x="6" y="8" width="5" height="4" rx="1" fill="currentColor" stroke="none" />
      <rect x="13" y="12" width="5" height="4" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  scissors: (
    <>
      <circle cx="6" cy="7" r="2.5" />
      <circle cx="6" cy="17" r="2.5" />
      <path d="M8.2 8.6 20 18M8.2 15.4 20 6" />
    </>
  ),
  crop: (
    <>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M2 6h14a2 2 0 0 1 2 2v14" />
    </>
  ),
  film: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
    </>
  ),
  users: (
    <>
      <circle cx="9.5" cy="8.5" r="3.2" />
      <path d="M3.5 19v-1.4a3.6 3.6 0 0 1 3.6-3.6h4.8a3.6 3.6 0 0 1 3.6 3.6V19" />
      <path d="M15.8 5.6a3.2 3.2 0 0 1 0 5.8M17.4 14.2a3.6 3.6 0 0 1 3.1 3.6V19" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8.5a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4s2-1.5 2-6.5" />
      <path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 6 3 3v2h-5v6l-1 1-1-1v-6H5v-2l3-3z" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6.5" width="19" height="11" rx="2" />
      <path d="M6 10.2h1.2M9.4 10.2h1.2M12.8 10.2h1.2M16.2 10.2h1.2" />
      <path d="M7.4 13.4h9.2" />
    </>
  ),
  robot: (
    <>
      <rect x="4.5" y="8" width="15" height="11" rx="3" />
      <path d="M12 8V5.5" />
      <path d="M12 4h.01" />
      <path d="M4.5 12H2.5M21.5 12h-2" />
      <path d="M9 12.5h.01M15 12.5h.01" />
      <path d="M9 15.5h6" />
    </>
  ),
  play: <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" stroke="none" />,
  volume: (
    <>
      <path d="M4 10v4h3l4 3V7l-4 3H4z" fill="currentColor" stroke="none" />
      <path d="M15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10" />
    </>
  ),
  'volume-mute': (
    <>
      <path d="M4 10v4h3l4 3V7l-4 3H4z" fill="currentColor" stroke="none" />
      <path d="m15 10 4 4m0-4-4 4" />
    </>
  ),
  'step-back': (
    <>
      <path d="M6 5v14" />
      <path d="M18 6 9 12l9 6z" fill="currentColor" stroke="none" />
    </>
  ),
  'step-forward': (
    <>
      <path d="M18 5v14" />
      <path d="M6 6l9 6-9 6z" fill="currentColor" stroke="none" />
    </>
  ),
  fullscreen: (
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  ),
  paperclip: (
    <path d="M8.5 12.5l6.2-6.2a3 3 0 1 1 4.2 4.2l-7.5 7.5a5 5 0 0 1-7.1-7.1l7.8-7.8" />
  ),
  orbit: (
    <>
      <path d="M12 8.6 14.6 10.1v3.8L12 15.4 9.4 13.9v-3.8z" />
      <path d="M9.4 10.1 12 11.6l2.6-1.5M12 11.6v3.8" />
      <path d="M4.3 8.41A8.5 8.5 0 0 1 19.7 8.41" />
      <path d="M19.79 5.06 19.7 8.41 17.07 6.32" />
      <path d="M19.7 15.59A8.5 8.5 0 0 1 4.3 15.59" />
      <path d="M6.93 17.68 4.3 15.59 4.21 18.94" />
    </>
  ),
  texture: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 4v16M4 12h16" />
      <path d="M4 7a3 3 0 0 1 3-3h5v8H4z" fill="currentColor" stroke="none" />
      <path d="M12 12h8v5a3 3 0 0 1-3 3h-5z" fill="currentColor" stroke="none" />
    </>
  ),
  'camera-plus': (
    <>
      <rect x="3.5" y="10" width="12.5" height="8.5" rx="2" />
      <path d="m16 13.2 4.8-2.5v7.6L16 15.8z" />
      <path d="M8 3.5v5M5.5 6h5" />
    </>
  ),
  camera: (
    <>
      <rect x="3.5" y="7" width="12.5" height="10" rx="2" />
      <path d="m16 10.5 4.5-2.5v8L16 13.5z" />
    </>
  ),
  screenshot: (
    <>
      <path d="M4 8.5V5.5A1.5 1.5 0 0 1 5.5 4h3M14.5 4h3A1.5 1.5 0 0 1 19 5.5v3M19 15.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-3" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  'zoom-in': (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5M10.5 8v5M8 10.5h5" />
    </>
  ),
  'zoom-out': (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5M8 10.5h5" />
    </>
  ),
  'follow-cam': (
    <>
      <rect x="3" y="5" width="10" height="7.5" rx="2" />
      <path d="m13 8 4-2.2v6.4L13 10z" />
      <path d="M5 19h14M16.5 16.5 19 19l-2.5 2.5" />
    </>
  ),
  'arrow-up-down': (
    <>
      <path d="M12 4v16" />
      <path d="m8 8 4-4 4 4M8 16l4 4 4-4" />
    </>
  ),
  'arrows-move': (
    <>
      <path d="M12 3v18M3 12h18" />
      <path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </>
  ),
  scale: (
    <>
      <path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4" />
      <path d="M9 15 15 9M10.5 9H15v4.5" />
    </>
  ),
  keyframe: (
    <>
      <path d="m12 4 7 8-7 8-7-8z" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  save: (
    <>
      <path d="M5 4h11l3 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
      <path d="M7 4v5h8V4M7 20v-6h10v6" />
    </>
  ),
  'arrow-down': <path d="M12 5v14M6 13l6 6 6-6" />,
  'camera-path': (
    <>
      <path d="M3.5 20c4.5 0 3.5-9 8-9.5" />
      <rect x="11.5" y="5" width="9" height="8" rx="2" />
      <circle cx="16" cy="9" r="2.2" />
    </>
  ),
  'object-path': (
    <>
      <path d="M3.5 20c4.5 0 3.5-8 7.5-9" />
      <path d="m15 6 5 2.7v5.6L15 17l-5-2.7V8.7z" />
      <path d="m10 8.7 5 2.7 5-2.7M15 11.4V17" />
    </>
  ),
  'follow-path': (
    <>
      <path d="M3.5 20c4.5 0 3.5-9 8-9.5" />
      <circle cx="16.5" cy="7.5" r="2.8" />
      <path d="M11.5 16.5c0-3 2.2-5.2 5-5.2s5 2.2 5 5.2" />
    </>
  )
}

interface IconProps {
  name: IconName
  size?: number
  className?: string
}

export function Icon({ name, size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `shrink-0 ${className}` : 'shrink-0'}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
