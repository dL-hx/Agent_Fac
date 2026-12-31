import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useT } from './i18n'

export function ThemeSwitch() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme)
  const dark = theme === 'dark'
  const t = useT()
  const label = dark ? t('Switch to light theme', '切换浅色主题') : t('Switch to dark theme', '切换深色主题')
  function toggle() {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setTheme(next)
    try {
      localStorage.setItem('openbot.theme', next)
    } catch {
      // In a storage-restricted webview the theme still works for this session.
    }
  }
  return (
    <button className="icon-button theme-toggle" title={label} aria-label={label} onClick={toggle}>
      {dark ? <Sun size={19} /> : <Moon size={18} fill="currentColor" />}
    </button>
  )
}
