import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-arabic'
import './style.css'
import { useEffect, useState, useRef, useLayoutEffect } from 'react'
import { Globe2, HelpCircle, LogOut, Menu, UserRound, X } from 'lucide-react'
import { api, getAccount, type Account } from './api'
import { type Translate, Lang, go, current } from './common'
import { Home, Help } from './Home'
import { Auth } from './Auth'
import { Workspace } from './Workspace'
import './motion.css'

function Brand() {
  return (
    <a className="brand" href="#home" dir="ltr">
      <img src="/chik.svg" width="203" height="48" alt="Chik.ma" />
    </a>
  )
}
function App() {
  const [ar, setAr] = useState(localStorage.getItem('lang') === 'ar')
  const [account, setAccount] = useState<Account | null>(null)
  const [ready, setReady] = useState(false),
    [offline, setOffline] = useState(false)
  const [page, setPage] = useState(current),
    [menu, setMenu] = useState(false)
  const t: Translate = (fr, arabic) => (ar ? arabic : fr)
  useLayoutEffect(() => {
    document.documentElement.lang = ar ? 'ar' : 'fr'
    document.documentElement.dir = ar ? 'rtl' : 'ltr'
    document.title = ar ? 'Chik.ma · بوابة الشكايات' : 'Chik.ma · Portail des réclamations'
    localStorage.setItem('lang', ar ? 'ar' : 'fr')
  }, [ar])
  useEffect(() => {
    const change = () => {
      setPage(current())
      setMenu(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    getAccount()
      .then(setAccount)
      .catch(() => setOffline(true))
      .finally(() => setReady(true))
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const navButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menu) return
    document.querySelector<HTMLAnchorElement>('#portal-nav a')?.focus({ preventScroll: true })
    const desktop = matchMedia('(min-width:951px)')
    const collapse = () => setMenu(false)
    desktop.addEventListener('change', collapse)
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(false)
        navButton.current?.focus()
      }
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('header')) setMenu(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', outside)
    return () => {
      desktop.removeEventListener('change', collapse)
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', outside)
    }
  }, [menu])
  useLayoutEffect(() => {
    const main = document.querySelector('main')
    if (main) {
      main.tabIndex = -1
      main.focus({ preventScroll: true })
    }
  }, [page])
  const publicPage = page === 'home' || page === 'help'
  const reviewer = account?.role === 'REVIEWER'
  const dashboard = t(
    reviewer ? 'Validation CSMS' : 'Mes réclamations',
    reviewer ? 'مراجعة الشكايات' : 'شكاياتي',
  )
  const logout = async () => {
    try {
      await api('logout', {})
      setAccount(null)
      setMenu(false)
      go('home')
    } catch {
      location.reload()
    }
  }
  return (
    <Lang.Provider value={t}>
      <header
        onBlur={(e) => {
          if (menu && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenu(false)
        }}
      >
        <div className="wrap bar">
          <Brand />
          <nav
            id="portal-nav"
            aria-label={t('Navigation principale', 'التنقل الرئيسي')}
            className={menu ? 'open' : ''}
            onClick={() => setMenu(false)}
          >
            <a href="#home" aria-current={page === 'home' ? 'page' : undefined}>
              {t('Accueil', 'الرئيسية')}
            </a>
            <a href="#dashboard" aria-current={!publicPage && page !== 'login' ? 'page' : undefined}>
              {dashboard}
            </a>
            <a href="#help" aria-current={page === 'help' ? 'page' : undefined}>
              {t('Centre d’aide', 'مركز المساعدة')}
            </a>
          </nav>
          <div className="tools">
            <button className="lang" onClick={() => setAr(!ar)}>
              <Globe2 />
              {ar ? 'Français' : 'العربية'}
            </button>
            {account ? (
              <button className="btn outline logout" onClick={logout}>
                <LogOut />
                {t('Déconnexion', 'خروج')}
              </button>
            ) : (
              <a className="btn signIn" href="#login">
                <UserRound />
                {t('Connexion', 'دخول')}
              </a>
            )}
            <button
              className="hamb"
              ref={navButton}
              aria-controls="portal-nav"
              aria-label={t('Menu', 'القائمة')}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {offline && (
        <p className="notice" role="alert">
          {t('Connexion au serveur impossible.', 'تعذر الاتصال بالخادم.')}{' '}
          <button onClick={() => location.reload()}>{t('Réessayer', 'حاول مجددا')}</button>
        </p>
      )}
      {page === 'home' ? (
        <Home reviewer={reviewer} />
      ) : page === 'help' ? (
        <Help />
      ) : !ready || offline ? (
        <main className="wrap section">{!offline && '…'}</main>
      ) : !account ? (
        <Auth page={page} onAccount={setAccount} />
      ) : (
        <Workspace key={page} account={account} page={page} />
      )}
      <footer>
        <div className="wrap">
          <span>
            <bdi dir="ltr">Chik.ma</bdi> · {t('Portail des réclamations', 'بوابة الشكايات')}
          </span>
          <a href="#help">
            <HelpCircle />
            {t('Besoin d’aide ?', 'تحتاج للمساعدة؟')}
          </a>
        </div>
      </footer>
    </Lang.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
