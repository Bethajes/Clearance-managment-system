import { ArrowRight } from 'lucide-react'
import AnimatedCounter from './AnimatedCounter'
import { serviceCards, stats } from './campusData'

export default function ServicesStatsSection() {
  return (
    <section className="campus-services-section" aria-labelledby="available-services-title">
      <div className="campus-section-heading">
        <span>Available Services</span>
        <h2 id="available-services-title">Start with the service you need.</h2>
      </div>

      <div className="campus-services-grid">
        {serviceCards.map((service) => {
          const Icon = service.icon
          return (
            <a className="campus-service-tile" href={service.href} key={service.label}>
              <span className="campus-service-icon"><Icon size={24} aria-hidden="true" /></span>
              <span>{service.label}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </a>
          )
        })}
      </div>

      <div className="campus-stats-grid" aria-label="Platform statistics">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <div className="campus-stat-card" key={stat.label}>
              <span className="login-stat-icon">
                <Icon size={19} aria-hidden="true" />
              </span>
              <div>
                <strong>
                  <AnimatedCounter value={stat.value} suffix={stat.suffix} />
                </strong>
                <span>{stat.label}</span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
