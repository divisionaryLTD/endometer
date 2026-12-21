import { useApp } from '../App.jsx'
import { IconMoon, IconSun } from './Icons.jsx'

export default function ThemeButton() {
  const { theme, setTheme } = useApp()
  const night = theme === 'night'
  return (
    <button type="button" className="icon-btn" onClick={() => setTheme(night ? 'day' : 'night')}
      aria-label={night ? 'Switch to Day mode' : 'Switch to Night mode'} title={night ? 'Day mode' : 'Night mode'}>
      {night ? <IconSun /> : <IconMoon />}
    </button>
  )
}
