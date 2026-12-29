import { useContext } from 'react'
import { Lang } from './common'

export function Placeholder() {
  const t = useContext(Lang)
  return (
    <div className="skeleton" role="status" aria-label={t('Chargement…', 'تحميل…')}>
      <div />
      <div />
      <div />
    </div>
  )
}

export function Score({ score }: { score: number }) {
  const t = useContext(Lang)
  const value = Math.max(0, Math.min(100, Math.round(score * 100)))
  return (
    <div
      className="confidence"
      role="meter"
      aria-label={t('Score RAC', 'مؤشر RAC')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r="25" />
        <circle
          cx="30"
          cy="30"
          r="25"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - value}
        />
      </svg>
      <b dir="ltr">{value}%</b>
    </div>
  )
}
