// A person walking with a white cane, the sign for blind people, drawn like the Lucide icons around it (which have none).

export const BLIND_ICON: [elementName: 'circle' | 'path', attrs: Record<string, string>][] = [
  ['circle', { cx: '9', cy: '4', r: '2', key: 'head' }],
  ['path', { d: 'M9 9v5l-3 7', key: 'back' }],
  ['path', { d: 'm9 14 3 3v4', key: 'leg' }],
  ['path', { d: 'm9 9.5 4.5 3', key: 'arm' }],
  ['path', { d: 'M13.5 12.5 20 21', key: 'cane' }],
]
