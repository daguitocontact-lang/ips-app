import { useState } from 'react'
import { getStoredTheme, setTheme, type Theme } from '../lib/theme'

export function ThemeToggle({ className = 'btn btn-secondary btn-sm' }: { className?: string }) {
  const [theme, setThemeState] = useState<Theme>(getStoredTheme())

  const toggle = () => {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    setThemeState(next)
  }

  return (
    <button className={className} onClick={toggle} type="button">
      {theme === 'light' ? '🌙 Oscuro' : '☀️ Claro'}
    </button>
  )
}
