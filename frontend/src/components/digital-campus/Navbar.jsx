import { Link, NavLink } from 'react-router-dom'
import AASTULogo from '../AASTULogo'

const navLinks = [
  { label: 'Home', to: '/login' },
  { label: 'Laptop Gate Pass', to: '/login#laptop-gate-pass' },
  { label: 'Clearance Management', to: '/login#clearance-management' },
  { label: 'About', to: '/login#about' },
]

export default function Navbar({ currentLang, onChangeLanguage, signInActive = false }) {
  return (
    <header className="login-header">
      <Link to="/login" className="login-header-brand" aria-label="AASTU Digital Campus Services home">
        <AASTULogo orientation="horizontal" showText={false} tone="onDark" style={{ maxHeight: 48 }} />
        <span className="login-header-copy">
          <span className="login-header-title">AASTU Digital Campus Services</span>
          <span className="login-header-subtitle">Laptop Gate Pass & Clearance Management Platform</span>
        </span>
      </Link>

      <nav className="login-nav-links" aria-label="Primary navigation">
        {navLinks.map((link) => (
          <NavLink
            key={link.label}
            to={link.to}
            className={({ isActive }) => `login-nav-link ${isActive && link.to === '/login' ? 'is-active' : ''}`}
          >
            {link.label}
          </NavLink>
        ))}
      </nav>

      <div className="login-header-actions">
        {signInActive ? (
          <span className="login-nav-signin is-active" aria-current="page">Sign In</span>
        ) : (
          <Link to="/login/signin" className="login-nav-signin">Sign In</Link>
        )}

        <div className="login-lang-switcher" aria-label="Language switcher">
          <button
            type="button"
            className={`login-lang-button ${currentLang === 'en' ? 'is-active' : ''}`}
            onClick={() => onChangeLanguage('en')}
            aria-label="Switch to English"
          >
            EN
          </button>
          <button
            type="button"
            className={`login-lang-button ${currentLang === 'am' ? 'is-active' : ''}`}
            onClick={() => onChangeLanguage('am')}
            aria-label="Switch to Amharic"
          >
            አማ
          </button>
        </div>
      </div>
    </header>
  )
}
