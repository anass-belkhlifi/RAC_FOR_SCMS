import type { Translate } from './common'
export type Action = 'VALIDATED' | 'CORRECTED' | 'MANUAL'
export type ReviewEvent = {
  revision: number
  reviewedAt: string
  actor: string
  action: Action
  note: string
  previousRoute: string | null
  chosenRoute: string
}
export function actionTitle(action: Action, t: Translate) {
  return {
    CORRECTED: t('Correction', 'تصحيح'),
    VALIDATED: t('Validation', 'تأكيد'),
    MANUAL: t('Orientation manuelle', 'توجيه يدوي'),
  }[action]
}
export function timestamp(value: string) {
  return new Date(value).toLocaleString(document.documentElement.lang === 'fr' ? 'fr-MA' : 'ar-MA', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Africa/Casablanca',
  })
}
