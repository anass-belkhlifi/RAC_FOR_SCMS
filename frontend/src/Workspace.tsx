import { useEffect, useState, useContext } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  FilePlus2,
  HelpCircle,
  LayoutDashboard,
  Search,
  ArrowDownWideNarrow,
  Plus,
  Inbox,
} from 'lucide-react'
import { api, ApiError, type Account, type Dossier } from './api'
import { Lang, ref, date, failure } from './common'
import { NewComplaint } from './NewComplaint'
import { Detail } from './Detail'
import { Placeholder } from './Indicators'
import { Supervision } from './Supervision'

export function Workspace({ account, page }: { account: Account; page: string }) {
  const t = useContext(Lang),
    staff = account.role === 'REVIEWER'
  const [area, id] = page.split('/')
  const [items, setItems] = useState<Dossier[]>(),
    [error, setError] = useState(''),
    [query, search] = useState('')
  const [filter, setFilter] = useState('all')
  const [oldest, setOldest] = useState(false)
  const create = area === 'new' && !staff
  const selected = area === 'case'
  useEffect(() => {
    if (create || staff) return
    let active = true,
      timer = 0
    async function load() {
      try {
        const data = selected
          ? [await api<Dossier>('reclamations/' + Number(id))]
          : await api<Dossier[]>('reclamations')
        if (!active) return
        setItems(data)
        setError('')
        if (data.some((d) => d.status === 'PENDING')) {
          timer = window.setTimeout(load, 3000)
        } else if (data.length) {
          timer = window.setTimeout(load, 15000)
        }
      } catch (e) {
        if (!active) return
        setItems(undefined)
        setError(
          e instanceof ApiError && e.status === 404
            ? t('Dossier introuvable.', 'الملف غير موجود.')
            : failure(e, t),
        )
      }
    }
    load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [id, selected, staff, create])
  const list = (items || []).filter(
    (d) =>
      (filter === 'all' || (filter === 'waiting' ? !d.routedAt : !!d.routedAt)) &&
      (d.subject + ' ' + ref(d.id) + ' ' + d.city).toLowerCase().includes(query.trim().toLowerCase()),
  )
  if (oldest) list.reverse()
  const detail = items?.find((d) => d.id === Number(id))
  const title = staff ? t('Validation CSMS', 'مراجعة الشكايات') : t('Mes réclamations', 'شكاياتي')
  const label = {
    PENDING: t('En analyse', 'قيد التحليل'),
    REVIEW: t('En vérification', 'قيد المراجعة'),
    ROUTED: t('Orientée', 'تم التوجيه'),
  }
  const metrics = [
    {
      key: 'all',
      title: t('Tous les dossiers', 'كل الملفات'),
      value: items?.length,
      Icon: ClipboardList,
    },
    {
      key: 'waiting',
      title: t('En attente', 'في الانتظار'),
      value: items?.filter((d) => !d.routedAt).length,
      Icon: Clock3,
    },
    {
      key: 'routed',
      title: t('Orientées', 'تم التوجيه'),
      value: items?.filter((d) => d.routedAt).length,
      Icon: CheckCircle2,
    },
  ]
  return (
    <main className="workspace">
      <aside>
        <div className="identity">
          <span className="avatar">
            {account.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join('')
              .toUpperCase()}
          </span>
          <div>
            <strong dir="auto">{account.name}</strong>
            <small>{staff ? t('Agent CSMS', 'موظف CSMS') : t('Espace citoyen', 'فضاء المواطن')}</small>
          </div>
        </div>
        <a href="#dashboard" className={!create ? 'active' : ''}>
          <LayoutDashboard />
          <span>{title}</span>
        </a>
        {!staff && (
          <a href="#new" className={create ? 'active' : ''}>
            <FilePlus2 />
            <span>{t('Nouvelle réclamation', 'تقديم شكاية')}</span>
          </a>
        )}
        <a href="#help">
          <HelpCircle />
          <span>{t('Centre d’aide', 'مركز المساعدة')}</span>
        </a>
      </aside>
      <section className="desk">
        {staff ? (
          <Supervision page={page} />
        ) : (
          <>
            {(selected || create) && (
              <a href="#dashboard" className="back">
                <ArrowLeft className="dir" />
                {title}
              </a>
            )}
            {error ? (
              <p role="alert">
                {error} <button onClick={() => location.reload()}>{t('Actualiser', 'تحديث')}</button>
              </p>
            ) : create ? (
              <NewComplaint partner={id} />
            ) : !items ? (
              <Placeholder />
            ) : selected ? (
              detail ? (
                <Detail d={detail} status={label[detail.status]} />
              ) : (
                <p>{t('Dossier indisponible ou déjà vérifié.', 'الملف غير متاح أو تمت مراجعته.')}</p>
              )
            ) : (
              <>
                <div className="heading">
                  <h2>{title}</h2>
                  <a className="btn" href="#new">
                    <Plus />
                    {t('Nouvelle réclamation', 'تقديم شكاية')}
                  </a>
                </div>
                <div
                  className="grid stats"
                  role="group"
                  aria-label={t('Filtrer par statut', 'التصفية حسب الحالة')}
                >
                  {metrics.map(({ key, title, value, Icon }) => (
                    <button
                      key={key}
                      className="card"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                    >
                      <span className="icon">
                        <Icon />
                      </span>
                      <span>
                        {title}
                        <strong key={value}>{value}</strong>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="card table">
                  <div className="heading">
                    <h3>{metrics.find((m) => m.key === filter)?.title}</h3>
                    <div className="listTools">
                      <label className="search">
                        <Search />
                        <input
                          type="search"
                          aria-label={t('Rechercher', 'البحث')}
                          placeholder={t('Référence, objet ou ville', 'المرجع، الموضوع أو المدينة')}
                          value={query}
                          onChange={(e) => search(e.target.value)}
                        />
                      </label>
                      <button className="order" onClick={() => setOldest(!oldest)} aria-pressed={oldest}>
                        <ArrowDownWideNarrow />
                        {oldest ? t('Plus anciens', 'الأقدم') : t('Plus récents', 'الأحدث')}
                      </button>
                    </div>
                  </div>
                  {list.map((d) => (
                    <a className="row" key={d.id + '-' + d.status} href={'#case/' + d.id}>
                      <div>
                        <b dir="auto">{d.subject}</b>
                        <small>
                          <bdi>{ref(d.id)}</bdi> · <bdi>{d.city}</bdi>
                          {d.administration && (
                            <>
                              {' '}
                              · <bdi>{d.administration.toUpperCase()}</bdi>
                            </>
                          )}
                        </small>
                      </div>
                      <time>{date(d.createdAt)}</time>
                      <span className={'badge ' + d.status}>{label[d.status]}</span>
                      <ChevronRight className="dir" />
                    </a>
                  ))}
                  {!list.length && (
                    <div className="empty" role="status">
                      <Inbox />
                      {query
                        ? t('Aucun résultat', 'لا توجد نتائج')
                        : t('Aucun dossier pour le moment.', 'لا توجد ملفات حاليا.')}
                      {(query || filter !== 'all') && (
                        <button
                          className="link"
                          onClick={() => {
                            setFilter('all')
                            search('')
                          }}
                        >
                          {t('Afficher tous les dossiers', 'عرض كل الملفات')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </section>
    </main>
  )
}
