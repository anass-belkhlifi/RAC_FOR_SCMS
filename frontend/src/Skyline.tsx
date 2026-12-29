import { useContext, useEffect, useState } from 'react'
import { Pause, Play, Droplets, TrainFront, ShieldPlus } from 'lucide-react'
import { Lang } from './common'
import type { AgencyName } from './agencies'

const icons = { SRM: Droplets, ONCF: TrainFront, CNSS: ShieldPlus }
export type Agency = {
  name: AgencyName
  text: string
  href: string
}

export default function Skyline({ partners }: { partners: Agency[] }) {
  const t = useContext(Lang)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setPaused(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])
  return (
    <div className="illustration" data-paused={paused}>
      <div className="scene">
        <svg className="routeLine" viewBox="0 0 600 400" aria-hidden="true">
          <path d="M65 131C54 68 159 39 236 51S312 61 390 40C470 16 584 73 584 165Q585 262 506 314" />
          <path d="M31 156v17m-8-8.5h16M452 65v14m-7-7h14M170 12v12m-6-6h12" />
        </svg>
        <img className="panorama" src="/casablanca.webp" width="1536" height="1024" alt="" />
        {partners.map(({ name, href, text }) => {
          const Icon = icons[name]
          return (
            <a className={'mapPin pin' + name} key={name} href={href} aria-label={name + ' · ' + text}>
              <span>
                <Icon />
              </span>
              <bdi>{name}</bdi>
            </a>
          )
        })}
      </div>
      <button
        type="button"
        className="motionToggle"
        aria-label={
          paused
            ? t('Animer les repères', 'تشغيل حركة العلامات')
            : t('Suspendre l’animation', 'إيقاف الحركة مؤقتا')
        }
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  )
}
