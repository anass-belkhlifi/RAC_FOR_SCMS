import { useEffect, useState, useContext, type FormEvent } from 'react'
import { Score } from './Indicators'
import { Copy, LoaderCircle, Check, Building2, FileText, History, PencilLine } from 'lucide-react'
import { api, type Dossier, type Ontology } from './api'
import { Lang, go, ref, date, failure } from './common'
import { actionTitle, timestamp, type ReviewEvent } from './review'

export function Detail({ d, events, status }: { d: Dossier; events?: ReviewEvent[]; status: string }) {
  const staff = events !== undefined
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ref(d.id))
      setCopied(true)
      setCopyFailed(false)
    } catch {
      setCopyFailed(true)
    }
  }
  const t = useContext(Lang)
  return (
    <>
      <div className="reference">
        <bdi>{ref(d.id)}</bdi>
        <button
          className="iconButton"
          aria-label={t('Copier la référence', 'نسخ المرجع')}
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}
        </button>
        <span role="status">
          {copied
            ? t('Copiée', 'تم النسخ')
            : copyFailed
              ? t('Sélectionnez le code pour le copier', 'حدّد المرجع لنسخه')
              : ''}
        </span>
      </div>
      <div className="heading">
        <h2 dir="auto">{d.subject}</h2>
        <span role="status" key={d.status} className={'badge ' + d.status}>
          {status}
        </span>
      </div>
      <div className="details">
        {!staff && (
          <div className="card">
            <h3>{t('Suivi du dossier', 'تتبع الملف')}</h3>
            <ol>
              {[
                t('Réclamation déposée', 'تم الإيداع'),
                d.status === 'REVIEW'
                  ? t('Vérification par un agent', 'مراجعة من طرف موظف')
                  : t('Analyse du dossier', 'تحليل الملف'),
                t('Orientation confirmée', 'تأكيد التوجيه'),
                t('En attente de prise en charge', 'في انتظار المعالجة'),
              ].map((step, i) => {
                const n = d.routedAt ? 3 : 1
                return (
                  <li
                    aria-current={i === n ? 'step' : undefined}
                    key={step}
                    className={i < n ? 'done' : i === n ? 'current' : ''}
                  >
                    <span>{i < n ? <Check /> : i + 1}</span>
                    {step}
                    {i === 0 && <small>{date(d.createdAt)}</small>}
                    {i === 2 && d.routedAt && <small>{date(d.routedAt)}</small>}
                  </li>
                )
              })}
            </ol>
          </div>
        )}
        <div className="stack">
          <div className="card stack">
            <h3>
              <FileText />
              {t('Demande', 'الطلب')}
            </h3>
            <small>
              {d.city} · {date(d.createdAt)}
            </small>
            <p dir="auto" className="pre">
              {d.description}
            </p>
            {d.provider && (
              <small>
                {t('Classification initiale', 'التصنيف الأولي')} ·{' '}
                <bdi>{d.provider === 'groq' ? 'Groq · ' + d.model : t('Règles RAC', 'قواعد RAC')}</bdi>
              </small>
            )}
          </div>
          {!staff && (
            <div className="card stack">
              <h3>
                <Building2 />
                {t('Service compétent', 'المصلحة المختصة')}
              </h3>
              <p>
                {d.routedAt
                  ? d.administration?.toUpperCase() + ' · ' + d.service
                  : t('Le service sera affiché après vérification.', 'ستظهر المصلحة بعد التحقق.')}
              </p>
            </div>
          )}
        </div>
        {staff &&
          (d.status === 'PENDING' ? (
            <p className="card">
              {t(
                'Analyse en cours. La fiche sera actualisée automatiquement.',
                'التحليل جارٍ. سيتم تحديث الملف تلقائيا.',
              )}
            </p>
          ) : (
            <Review d={d} revision={events[0]?.revision ?? 0} />
          ))}
      </div>
      {events && events.length > 0 && (
        <section className="card log">
          <h3>
            <History />
            {t('Historique du dossier', 'سجل الملف')}
          </h3>
          {events.map((event) => (
            <article key={event.revision}>
              <div className="heading">
                <span className={'badge ' + event.action}>{actionTitle(event.action, t)}</span>
                <small>
                  <bdi>{event.actor}</bdi> · {timestamp(event.reviewedAt)}
                </small>
              </div>
              {event.previousRoute && event.action === 'CORRECTED' && (
                <p>
                  {t('Avant', 'قبل')} · <bdi>{formatRoute(JSON.parse(event.previousRoute))}</bdi>
                </p>
              )}
              <p>
                {t('Décision', 'القرار')} · <bdi>{formatRoute(JSON.parse(event.chosenRoute))}</bdi>
              </p>
              <p className="pre">
                <b>{t('Motif', 'السبب')}</b> · <bdi>{event.note}</bdi>
              </p>
            </article>
          ))}
        </section>
      )}
    </>
  )
}
function formatRoute(route: { administration: string; service: string; complaint_type: string }) {
  return [route.administration?.toUpperCase(), route.service, route.complaint_type].join(' · ')
}

function Review({ d, revision }: { d: Dossier; revision: number }) {
  const routed = d.status === 'ROUTED'
  const [editing, setEditing] = useState(!routed)
  const t = useContext(Lang)
  const prediction = d.prediction ? JSON.parse(d.prediction) : null
  const [ontology, setOntology] = useState<Ontology>({}),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [admin, A] = useState(''),
    [service, S] = useState(''),
    [type, T] = useState('')
  const unchanged =
    routed && admin === d.administration && service === d.service && type === d.complaintType
  useEffect(() => {
    if (!editing) return
    let active = true
    setError('')
    api<Ontology>('review/ontology')
      .then((o) => {
        if (!active) return
        setOntology(o)
        const r = routed
          ? { administration: d.administration, service: d.service, complaint_type: d.complaintType }
          : prediction?.route
        if (r && o[r.administration]?.[r.service]?.includes(r.complaint_type)) {
          A(r.administration)
          S(r.service)
          T(r.complaint_type)
        }
      })
      .catch((e) => {
        if (active) setError(failure(e, t))
      })
    return () => {
      active = false
    }
  }, [d.id, editing])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('review/' + d.id, {
        revision,
        route: { administration: admin, service, complaint_type: type },
        note: new FormData(e.currentTarget).get('note'),
      })
      go('dashboard/history')
    } catch (e) {
      setError(failure(e, t))
      setBusy(false)
    }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      {routed && (
        <div className="assignment">
          <h3>{t('Orientation actuelle', 'التوجيه الحالي')}</h3>
          <p>
            <bdi>
              {d.administration?.toUpperCase()} · {d.service} · {d.complaintType}
            </bdi>
          </p>
        </div>
      )}
      <h3>{t('Proposition RAC', 'اقتراح RAC')}</h3>
      {prediction ? (
        <div className="prediction">
          <Score score={prediction.confidence} />
          <div>
            <small>{t('Score RAC', 'مؤشر RAC')}</small>
            <bdi>{formatRoute(prediction.route)}</bdi>
          </div>
        </div>
      ) : (
        <p>{t('Classification indisponible', 'التصنيف غير متاح')}</p>
      )}
      {prediction && (
        <small>
          {t(
            'Ce score indique la confiance déclarée par le classificateur. Vérifiez le service et le type proposés.',
            'يعبر هذا المؤشر عن الثقة التي يعلنها المصنف. تحقق من المصلحة والنوع المقترحين.',
          )}
        </small>
      )}
      {!editing ? (
        <button className="btn" type="button" onClick={() => setEditing(true)}>
          <PencilLine />
          {t('Corriger l’orientation', 'تصحيح التوجيه')}
        </button>
      ) : (
        <>
          {[
            {
              title: t('Organisme', 'المؤسسة'),
              value: admin,
              options: Object.keys(ontology),
              change: (s: string) => {
                A(s)
                S('')
                T('')
              },
            },
            {
              title: t('Service', 'المصلحة'),
              value: service,
              options: Object.keys(ontology[admin] || {}),
              change: (s: string) => {
                S(s)
                T('')
              },
            },
            {
              title: t('Type', 'النوع'),
              value: type,
              options: ontology[admin]?.[service] || [],
              change: T,
            },
          ].map(({ title, value, options, change }) => (
            <label key={title}>
              {title}
              <select value={value} required onChange={(e) => change(e.target.value)}>
                <option value="">—</option>
                {options.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            {t('Motif de la décision', 'سبب القرار')}
            <textarea name="note" required maxLength={500} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="btn" disabled={busy || !type || unchanged}>
            {busy && <LoaderCircle className="spin" />}
            {routed
              ? t('Enregistrer la correction', 'حفظ التصحيح')
              : t('Valider l’orientation', 'تأكيد التوجيه')}
          </button>
          {routed && (
            <button
              type="button"
              disabled={busy}
              className="link"
              onClick={() => {
                setEditing(false)
                setOntology({})
                A('')
                S('')
                T('')
              }}
            >
              {t('Annuler', 'إلغاء')}
            </button>
          )}
        </>
      )}
    </form>
  )
}
