import { useContext, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Clock3,
  History,
  Inbox,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react'
import { api, type Dossier } from './api'
import { Lang, date, failure, ref, type Translate } from './common'
import { Placeholder } from './Indicators'
import { Detail } from './Detail'
import './supervision.css'

import { actionTitle, timestamp, type ReviewEvent, type Action } from './review'
type Tab = 'all' | 'review' | 'auto' | 'history'
type Summary = Pick<
  Dossier,
  'id' | 'subject' | 'city' | 'status' | 'administration' | 'service' | 'complaintType'
> & {
  manual: boolean
  action: Action | null
  actor: string | null
  occurredAt: string
  revision: number
}
type Dashboard = {
  counts: { total: number; review: number; automatic: number; history: number }
  rows: Summary[]
  page: number
  pageSize: number
  matches: number
}
type Case = { dossier: Dossier; events: ReviewEvent[] }

function label(row: Pick<Summary, 'status' | 'manual'>, t: Translate) {
  if (row.status === 'PENDING') return t('En analyse', 'قيد التحليل')
  if (row.status === 'REVIEW') return t('À vérifier', 'للمراجعة')
  return row.manual ? t('Traitée par un agent', 'راجعها موظف') : t('Automatique', 'تلقائية')
}

function ErrorMessage({ message }: { message: string }) {
  const t = useContext(Lang)
  return (
    <p role="alert">
      {message} <button onClick={() => location.reload()}>{t('Actualiser', 'تحديث')}</button>
    </p>
  )
}

function CaseView({ id, back }: { id: number; back: string }) {
  const t = useContext(Lang)
  const [item, setItem] = useState<Case>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true,
      timer = 0
    async function load() {
      try {
        const next = await api<Case>('review/' + id)
        if (!active) return
        setItem(next)
        if (next.dossier.status === 'PENDING') timer = window.setTimeout(load, 3000)
      } catch (e) {
        if (active) setError(failure(e, t))
      }
    }
    load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [id])
  return (
    <>
      <a href={back} className="back">
        <ArrowLeft className="dir" />
        {t('Retour à la liste', 'العودة للقائمة')}
      </a>
      {error ? (
        <ErrorMessage message={error} />
      ) : item ? (
        <Detail
          d={item.dossier}
          events={item.events}
          status={label({ status: item.dossier.status, manual: !!item.events.length }, t)}
        />
      ) : (
        <Placeholder />
      )}
    </>
  )
}

export function Supervision({ page }: { page: string }) {
  const [area, id, from, number] = page.split('/')
  const tab = area === 'case' ? from : id
  const selected: Tab = tab === 'review' || tab === 'auto' || tab === 'history' ? tab : 'all'
  const initialPage = Math.max(1, Number(area === 'case' ? number : from) || 1)
  return area === 'case' ? (
    <CaseView id={Number(id)} back={'#dashboard/' + selected + '/' + initialPage} />
  ) : (
    <Board tab={selected} initialPage={initialPage} />
  )
}

function Board({ tab, initialPage }: { tab: Tab; initialPage: number }) {
  const t = useContext(Lang)
  const [data, setData] = useState<Dashboard>()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(initialPage)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [updated, setUpdated] = useState<Date>()
  const history = tab === 'history'
  useEffect(() => {
    let active = true,
      timer = 0
    const params = new URLSearchParams({ tab, page: String(page), q: query })
    async function load() {
      try {
        const response = await api<Dashboard>('review/dashboard?' + params)
        if (active) {
          setData(response)
          setUpdated(new Date())
          setError('')
        }
      } catch (e) {
        if (active) {
          setError(failure(e, t))
          setData(undefined)
        }
      } finally {
        if (active) {
          setLoading(false)
          timer = window.setTimeout(load, 15000)
        }
      }
    }
    setLoading(true)
    timer = window.setTimeout(load, query ? 200 : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, page, tab, refresh])

  const tabs = [
    {
      key: 'all',
      name: t('Toutes les réclamations', 'جميع الشكايات'),
      value: data?.counts.total,
      Icon: ClipboardList,
    },
    { key: 'review', name: t('À vérifier', 'للمراجعة'), value: data?.counts.review, Icon: Clock3 },
    {
      key: 'auto',
      name: t('Orientées automatiquement', 'الموجهة تلقائيا'),
      value: data?.counts.automatic,
      Icon: Sparkles,
    },
    { key: 'history', name: t('Historique', 'السجل'), value: data?.counts.history, Icon: History },
  ] as const
  return (
    <div className="supervision">
      <div className="heading">
        <h2>{t('Validation CSMS', 'مراجعة الشكايات')}</h2>
        <div className="refresh">
          {updated && (
            <small>
              {t('Mis à jour à', 'تم التحديث في')}{' '}
              {updated.toLocaleTimeString(t('fr-MA', 'ar-MA'), {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </small>
          )}
          <button className="btn outline" disabled={loading} onClick={() => setRefresh((n) => n + 1)}>
            <RefreshCw key={refresh} className={refresh ? 'rotating' : ''} />
            {t('Actualiser', 'تحديث')}
          </button>
        </div>
      </div>
      <div className="views" role="navigation" aria-label={t('Vues des réclamations', 'أقسام الشكايات')}>
        {tabs.map(({ key, name, value, Icon }) => (
          <a
            key={key}
            href={'#dashboard/' + key}
            className={'card view ' + key}
            aria-current={key === tab ? 'page' : undefined}
          >
            <span>
              <Icon />
              <strong key={value}>{value ?? '–'}</strong>
            </span>
            {name}
          </a>
        ))}
      </div>
      {error ? (
        <ErrorMessage message={error} />
      ) : (
        <div className="card table" aria-busy={loading}>
          <div className="heading">
            <h3>
              {history
                ? t('Décisions des agents', 'قرارات الموظفين')
                : tabs.find((v) => v.key === tab)?.name}
            </h3>
            <label className="search">
              <Search />
              <input
                aria-label={t('Rechercher', 'البحث')}
                type="search"
                maxLength={200}
                placeholder={t('Référence, objet ou ville', 'المرجع، الموضوع أو المدينة')}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(1)
                }}
              />
            </label>
          </div>
          {loading && !data && <Placeholder />}
          {data?.rows.map((d) => (
            <a
              className="caseRow"
              key={d.id + '-' + d.revision + '-' + d.status}
              href={'#case/' + d.id + '/' + tab + '/' + data.page}
            >
              <div>
                <b dir="auto">{d.subject}</b>
                <small>
                  <bdi>{ref(d.id)}</bdi> · {d.city}
                </small>
              </div>
              <div>
                {d.administration ? (
                  <>
                    <bdi>
                      {d.administration.toUpperCase()} · {d.service}
                    </bdi>
                    <small>{d.complaintType}</small>
                  </>
                ) : (
                  <small>
                    {d.status === 'REVIEW'
                      ? t('Décision requise', 'بانتظار القرار')
                      : t('Analyse en cours', 'قيد التحليل')}
                  </small>
                )}
              </div>
              <div>
                <span className={'badge ' + (d.action || (d.manual ? 'manual' : d.status))}>
                  {d.action ? actionTitle(d.action, t) : label(d, t)}
                </span>
                <small>{history ? timestamp(d.occurredAt) : date(d.occurredAt)}</small>
                {history && <small dir="auto">{d.actor}</small>}
              </div>
              <ChevronRight className="dir" />
            </a>
          ))}
          {!loading && !data?.rows.length && (
            <div className="empty" role="status">
              <Inbox />
              {query
                ? t('Aucun résultat', 'لا توجد نتائج')
                : tab === 'review'
                  ? t(
                      'Aucune vérification en attente. Les dossiers déjà orientés restent visibles dans « Toutes les réclamations ».',
                      'لا توجد ملفات للمراجعة. تجد الملفات الموجهة في جميع الشكايات.',
                    )
                  : history
                    ? t('Aucune décision humaine enregistrée.', 'لا توجد قرارات بشرية بعد.')
                    : t('Aucun dossier pour le moment.', 'لا توجد ملفات حاليا.')}
            </div>
          )}
          {data && data.matches > 0 && (
            <div className="paging">
              <small dir="ltr">
                {(data.page - 1) * data.pageSize + 1} –{' '}
                {Math.min(data.matches, data.page * data.pageSize)} / {data.matches}
              </small>
              <button
                disabled={loading || data.page <= 1}
                aria-label={t('Page précédente', 'السابق')}
                onClick={() => setPage(data.page - 1)}
              >
                <ArrowLeft className="dir" />
              </button>
              <button
                disabled={loading || data.page * data.pageSize >= data.matches}
                aria-label={t('Page suivante', 'التالي')}
                onClick={() => setPage(data.page + 1)}
              >
                <ArrowRight className="dir" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
