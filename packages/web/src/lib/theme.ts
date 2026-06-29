export type Theme = 'light' | 'dark'

const KEY = 'ips.theme'

export function getStoredTheme(): Theme {
  const t = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
  return t === 'dark' ? 'dark' : 'light'
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
}

export function setTheme(theme: Theme): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, theme)
  applyTheme(theme)
}
