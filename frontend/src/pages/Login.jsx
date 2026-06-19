import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Clock3, GraduationCap, ShieldCheck } from 'lucide-react'
import AASTUFooter from '../components/AASTUFooter'
import HeroSection from '../components/digital-campus/HeroSection'
import Navbar from '../components/digital-campus/Navbar'
import ServicesStatsSection from '../components/digital-campus/ServicesStatsSection'

const aboutHighlights = [
  {
    icon: GraduationCap,
    title: 'Student-first access',
    text: 'One account connects students to laptop registration, gate pass history, and clearance requests.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure verification',
    text: 'Role-based access, QR validation, and digital approvals help protect campus assets and records.',
  },
  {
    icon: Clock3,
    title: 'Faster workflows',
    text: 'Departments can review requests online, reducing manual follow-ups and repeated office visits.',
  },
  {
    icon: BadgeCheck,
    title: 'Digital certificates',
    text: 'Final clearance certificates are generated and made available after all required approvals.',
  },
]

export default function Login() {
  const { i18n } = useTranslation()
  const location = useLocation()
  const currentLang = i18n.language?.startsWith('am') ? 'am' : 'en'

  useEffect(() => {
    if (!location.hash) return
    const target = document.querySelector(location.hash)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash])

  return (
    <div className="login-page-shell">
      <Navbar
        currentLang={currentLang}
        onChangeLanguage={(language) => i18n.changeLanguage(language)}
      />

      <main className="campus-landing-main">
        <HeroSection />
        <ServicesStatsSection />

        <section className="campus-about-section" id="about" aria-labelledby="campus-about-title">
          <div className="campus-about-copy">
            <span>About the platform</span>
            <h2 id="campus-about-title">Built for secure, connected campus operations.</h2>
            <p>
              AASTU Digital Campus Services brings student identity, laptop access, clearance approvals, and certificate delivery into one reliable university portal.
            </p>
          </div>
          <div className="campus-about-grid">
            {aboutHighlights.map((item) => {
              const Icon = item.icon
              return (
                <article className="campus-about-card" key={item.title}>
                  <span className="campus-about-icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              )
            })}
          </div>
        </section>
      </main>

      <AASTUFooter />
    </div>
  )
}
