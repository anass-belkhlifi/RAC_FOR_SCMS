import { selectedAgency, logos } from './agencies'
import { useRef, useLayoutEffect, useState, useContext, type FormEvent } from 'react'
import { Check, ArrowRight, Send, LoaderCircle } from 'lucide-react'
import { api, type Dossier } from './api'
import { Lang, go, failure } from './common'

export function NewComplaint({ partner }: { partner?: string }) {
  const t = useContext(Lang)
  const [data, update] = useState({ subject: '', description: '', city: '' })
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    if (mounted.current) {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0 })
    }
    mounted.current = true
  }, [confirm])
  const [requestId] = useState(() => crypto.randomUUID())
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirm) {
      setConfirm(true)
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await api<Dossier>('reclamations', { requestId, ...data })
      go('case/' + result.id)
    } catch (e) {
      setError(failure(e, t))
      setBusy(false)
    }
  }
  const info = selectedAgency(partner)
  return (
    <form onSubmit={submit} className="card stack compose">
      <div className="steps" data-confirm={confirm}>
        <span aria-current={!confirm ? 'step' : undefined}>
          <b>{confirm ? <Check /> : 1}</b>
          {t('Informations', 'المعلومات')}
        </span>
        <i />
        <span aria-current={confirm ? 'step' : undefined}>
          <b>2</b>
          {t('Confirmation', 'التأكيد')}
        </span>
      </div>
      <h2 tabIndex={-1} ref={heading} className="formTitle">
        {confirm ? t('Vérifiez votre demande', 'راجع طلبك') : t('Décrivez votre problème', 'صف المشكلة')}
      </h2>
      {info ? (
        <div className="agencyHint">
          <img src={logos[info]} alt="" />
          <div>
            <strong dir="ltr">{info}</strong>
            <p>
              {t(
                'Précisez dans votre description ce qui concerne cet organisme. Le portail identifiera le service compétent.',
                'وضّح في وصف الشكاية ما يتعلق بهذه المؤسسة لتحديد المصلحة المختصة.',
              )}
            </p>
          </div>
        </div>
      ) : (
        <p>
          {t(
            'Le service compétent sera identifié à partir de votre description.',
            'سيتم تحديد المصلحة المختصة بناء على وصفك.',
          )}
        </p>
      )}
      <div className="fields" key={String(confirm)}>
        {(['subject', 'city', 'description'] as const).map((key, i) => {
          const props = {
            name: key,
            value: data[key],
            required: true,
            dir: 'auto',
            maxLength: [140, 100, 20000][i],
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              update({ ...data, [key]: e.target.value }),
          }
          return (
            <label key={key}>
              {[t('Objet', 'الموضوع'), t('Ville', 'المدينة'), t('Description', 'الوصف')][i]}
              {confirm ? (
                <p className="pre summaryValue" dir="auto">
                  {data[key]}
                </p>
              ) : i === 2 ? (
                <textarea
                  rows={6}
                  {...props}
                  placeholder={t(
                    'Expliquez les faits, le lieu et la date…',
                    'وضح الوقائع والمكان والتاريخ…',
                  )}
                />
              ) : (
                <input {...props} />
              )}
              {!confirm && i === 2 && (
                <small className="limit" dir="ltr">
                  {data.description.length} / 20 000
                </small>
              )}
            </label>
          )
        })}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="actions" key={String(confirm) + 'actions'}>
        {confirm && (
          <button className="btn soft" type="button" disabled={busy} onClick={() => setConfirm(false)}>
            {t('Modifier', 'تعديل')}
          </button>
        )}
        <button
          className="btn"
          type="submit"
          disabled={busy || Object.values(data).some((x) => !x.trim())}
        >
          {confirm ? (
            <>
              {t('Déposer ma réclamation', 'إيداع شكاية')}
              {busy ? <LoaderCircle className="spin" /> : <Send />}
            </>
          ) : (
            <>
              {t('Continuer', 'متابعة')}
              <ArrowRight className="dir" />
            </>
          )}
        </button>
      </div>
    </form>
  )
}
