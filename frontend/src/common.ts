import { createContext } from 'react'
import { ApiError } from './api'
export type Translate = (fr: string, ar: string) => string
export const Lang = createContext<Translate>((fr) => fr)
export const go = (page: string) => {
  location.hash = page
}
export const current = () => location.hash.slice(1) || 'home'
export const ref = (id: number) => 'RAC-' + String(id).padStart(6, '0')
export const date = (value: string) =>
  new Date(value).toLocaleDateString(document.documentElement.lang === 'fr' ? 'fr-MA' : 'ar-MA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export function failure(e: unknown, t: Translate) {
  const code = e instanceof ApiError ? e.status : 0
  if (code === 401 || code === 403)
    return t('Session expirée. Veuillez vous reconnecter.', 'انتهت الجلسة، يرجى تسجيل الدخول مجددا.')
  if (code === 400) return t('Vérifiez les informations saisies.', 'تحقق من المعلومات المدخلة.')
  if (code === 409)
    return t('Action déjà effectuée. Actualisez la page.', 'تم تنفيذ العملية مسبقا. حدّث الصفحة.')
  return t('Service indisponible. Veuillez réessayer.', 'الخدمة غير متاحة. يرجى المحاولة مجددا.')
}
