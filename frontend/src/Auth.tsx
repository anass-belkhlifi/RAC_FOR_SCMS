import { selectedAgency, logos } from './agencies'
import { useState, useContext, type FormEvent } from 'react'
import { Eye, EyeOff, ArrowRight, UserRound, LoaderCircle } from 'lucide-react'
import { api, ApiError, getAccount, type Account } from './api'
import { Lang, go, failure } from './common'

export function Auth({ page, onAccount }: { page: string; onAccount: (a: Account) => void }) {
  const t = useContext(Lang)
  const agency = page.startsWith('new/') ? selectedAgency(page.split('/')[1]) : null
  const [reveal, setReveal] = useState(false)
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { email, password, name } = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >
    try {
      await getAccount()
      if (register) await api('register', { email, password, name })
      await api('login', new URLSearchParams({ username: email, password }))
      const user = await getAccount()
      if (!user) throw new Error()
      onAccount(user)
      if (page === 'login' || user.role === 'REVIEWER') go('dashboard')
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? t('Cette adresse est déjà utilisée.', 'هذا البريد مستخدم من قبل.')
          : err instanceof ApiError && err.status === 401
            ? t('Adresse ou mot de passe incorrect.', 'البريد أو كلمة المرور غير صحيحة.')
            : failure(err, t),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="section wrap auth">
      <div className="authLayout">
        <div className="authIntro">
          <h1>
            {t('Bienvenue sur', 'مرحباً بكم في')} <bdi dir="ltr">Chik.ma</bdi>
          </h1>
          <p>
            {t(
              'Du dépôt au suivi, retrouvez vos réclamations dans un seul espace.',
              'من الإيداع إلى التتبّع، تجدون شكاياتكم في فضاء واحد.',
            )}
          </p>
          <img src="/casablanca.webp" width="1536" height="1024" alt="" />
        </div>
        <form className="card stack" onSubmit={submit}>
          {agency ? (
            <img className="loginAgency" src={logos[agency]} alt={agency} />
          ) : (
            <span className="icon">
              <UserRound />
            </span>
          )}
          <h2>{register ? t('Créer un compte', 'إنشاء حساب') : t('Connexion', 'تسجيل الدخول')}</h2>
          <p>
            {register ? (
              t(
                'Créez votre espace pour déposer et suivre vos réclamations.',
                'أنشئ فضاءك لتقديم شكاياتك وتتبعها.',
              )
            ) : agency ? (
              <>
                {t(
                  'Connectez-vous pour déposer votre réclamation concernant ',
                  'سجّل الدخول لتقديم شكاية تخص ',
                )}
                {t(agency === 'ONCF' ? 'l’' : 'la ', '')}
                <bdi>{agency}</bdi>.
              </>
            ) : (
              t(
                'Connectez-vous avec votre adresse e-mail et votre mot de passe.',
                'سجّل الدخول ببريدك الإلكتروني وكلمة المرور.',
              )
            )}
          </p>
          {register && (
            <label>
              {t('Nom complet', 'الاسم الكامل')}
              <input name="name" autoComplete="name" required maxLength={100} />
            </label>
          )}
          <label>
            {t('Adresse e-mail', 'البريد الإلكتروني')}
            <input name="email" type="email" autoComplete="username" required maxLength={254} />
          </label>
          <div className="password">
            <label htmlFor="password">{t('Mot de passe', 'كلمة المرور')}</label>
            <span className="passwordField">
              <input
                id="password"
                name="password"
                type={reveal ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={register ? 10 : 1}
                maxLength={72}
              />
              <button
                type="button"
                className="iconButton"
                onClick={() => setReveal(!reveal)}
                aria-label={
                  reveal
                    ? t('Masquer le mot de passe', 'إخفاء كلمة المرور')
                    : t('Afficher le mot de passe', 'إظهار كلمة المرور')
                }
              >
                {reveal ? <EyeOff /> : <Eye />}
              </button>
            </span>
            {register && (
              <small>
                {t('10 caractères minimum, 72 octets maximum.', '10 أحرف على الأقل و72 بايت كحد أقصى.')}
              </small>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="btn">
            {register ? t('Créer mon compte', 'إنشاء حسابي') : t('Se connecter', 'دخول')}
            {busy ? <LoaderCircle className="spin" /> : <ArrowRight className="dir" />}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              setReveal(false)
              setRegister(!register)
              setError('')
            }}
          >
            {register
              ? t('J’ai déjà un compte', 'لدي حساب')
              : t('Créer un compte citoyen', 'إنشاء حساب مواطن')}
          </button>
        </form>
      </div>
    </main>
  )
}
