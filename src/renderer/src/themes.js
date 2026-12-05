// Theme registry. 8 high-contrast, visually distinct themes (4 light + 4 dark).
// Each maps to a base (`light`/`dark`, driving Milkdown/Crepe rules) plus an
// optional palette-override class. Applied as `document.body.className = base [+ ' ' + cls]`.
export const THEMES = [
  // Light palettes
  {
    id: 'light',
    base: 'light',
    cls: '',
    dark: false,
    en: 'Warm Amber',
    zh: '暖纸琥珀',
    swatch: '#c85d1f',
    preview: ['#e8e0d2', '#fdf9f1', '#c85d1f']
  },
  {
    id: 'pure',
    base: 'light',
    cls: 'theme-pure',
    dark: false,
    en: 'Pure Studio',
    zh: '极简纯白',
    swatch: '#2563eb',
    preview: ['#eef2f7', '#ffffff', '#2563eb']
  },
  {
    id: 'azure',
    base: 'light',
    cls: 'theme-azure',
    dark: false,
    en: 'Coastal Azure',
    zh: '晴空青蓝',
    swatch: '#0284c7',
    preview: ['#1e3a5f', '#f0f7fc', '#0284c7']
  },
  {
    id: 'matcha',
    base: 'light',
    cls: 'theme-matcha',
    dark: false,
    en: 'Botanical Jade',
    zh: '林间抹茶',
    swatch: '#15803d',
    preview: ['#1c3829', '#f2f8f3', '#15803d']
  },
  // Dark palettes
  {
    id: 'dark',
    base: 'dark',
    cls: '',
    dark: true,
    en: 'Warm Espresso',
    zh: '深夜暖炭',
    swatch: '#f59e0b',
    preview: ['#17120e', '#221c17', '#f59e0b']
  },
  {
    id: 'nord',
    base: 'dark',
    cls: 'theme-nord',
    dark: true,
    en: 'Arctic Indigo',
    zh: '极夜靛蓝',
    swatch: '#38bdf8',
    preview: ['#152036', '#0f172a', '#38bdf8']
  },
  {
    id: 'violet',
    base: 'dark',
    cls: 'theme-violet',
    dark: true,
    en: 'Midnight Violet',
    zh: '午夜紫韵',
    swatch: '#c084fc',
    preview: ['#1d1430', '#130e1f', '#c084fc']
  },
  {
    id: 'obsidian',
    base: 'dark',
    cls: 'theme-obsidian',
    dark: true,
    en: 'Obsidian Emerald',
    zh: '黑曜翠绿',
    swatch: '#10b981',
    preview: ['#0f1f19', '#09120f', '#10b981']
  }
]

// Smooth migration for legacy v0.0.1 Morandi theme IDs persisted in localStorage.
export const LEGACY_THEME_MAP = {
  morandi: 'matcha',
  'morandi-rose': 'light',
  'morandi-blue': 'azure',
  'morandi-dark': 'nord'
}

export const THEME_IDS = THEMES.map((t) => t.id)
export const DEFAULT_THEME = 'light'

export function resolveThemeId(id, fallback = DEFAULT_THEME) {
  if (typeof id !== 'string') return fallback
  const mapped = LEGACY_THEME_MAP[id] || id
  return THEME_IDS.includes(mapped) ? mapped : fallback
}

export const themeById = (id) => {
  const resolved = resolveThemeId(id, DEFAULT_THEME)
  return THEMES.find((t) => t.id === resolved) || THEMES[0]
}

// Apply a theme to <body>. Returns the resolved theme def. Preserves any
// app-managed `hm-*` classes (page-width full-width, custom-theme marker) —
// setting className wholesale would otherwise wipe them on every theme switch.
export function applyTheme(id) {
  const def = themeById(id)
  const keep = [...document.body.classList].filter((c) => c.startsWith('hm-') || c.startsWith('qm-'))
  document.body.className = [def.base, def.cls, ...keep].filter(Boolean).join(' ')
  return def
}
