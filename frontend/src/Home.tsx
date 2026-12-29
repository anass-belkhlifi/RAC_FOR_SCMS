import Skyline, { type Agency } from './Skyline'
import './home.css'
import { logos } from './agencies'
import { useContext, useRef } from 'react'
import {
  ChevronDown,
  CirclePlay,
  FilePenLine,
  Route,
  ListChecks,
  X,
  ChevronRight,
  Search,
  ArrowUpRight,
  Inbox,
} from 'lucide-react'
import { Lang } from './common'

export function Home({ reviewer }: { reviewer: boolean }) {
  const t = useContext(Lang)
  const guide = useRef<HTMLDialogElement>(null)
  const agencyLink = (name: Agency['name']) => (reviewer ? '#dashboard' : '#new/' + name)
  const partners: Agency[] = [
    {
      name: 'SRM',
      href: agencyLink('SRM'),
      text: t('Eau, électricité et assainissement', 'الماء والكهرباء والتطهير'),
    },
    {
      name: 'ONCF',
      href: agencyLink('ONCF'),
      text: t('Transport ferroviaire et billetterie', 'النقل السككي والتذاكر'),
    },
    {
      name: 'CNSS',
      href: agencyLink('CNSS'),
      text: t('Sécurité sociale et prestations', 'الضمان الاجتماعي والتعويضات'),
    },
  ]
  return (
    <main className="landing">
      <section className="hero">
        <div className="wrap heroInner">
          <div className="copy">
            <div className="eyebrow">
              <svg viewBox="0 0 30 20" aria-hidden="true">
                <rect width="30" height="20" rx="2" fill="#c1272d" />
                <path
                  d="M15 4L18.6 15L9 8.3H21L11.4 15Z"
                  fill="none"
                  stroke="#006233"
                  strokeWidth="1.3"
                />
              </svg>
              {t('Portail citoyen du Maroc', 'بوابة المواطن بالمغرب')}
            </div>
            <h1>
              {t('Vos réclamations,', 'شكاياتكم،')}
              <br />
              <span>{t('en toute simplicité.', 'بكل سهولة.')}</span>
            </h1>
            <p>
              {t(
                'Déposez votre réclamation et suivez son avancement auprès des services publics marocains.',
                'قدّموا شكاياتكم وتابعوا تقدّم معالجتها لدى المرافق العمومية المغربية.',
              )}
            </p>
            <div className="actions">
              {reviewer ? (
                <a className="btn" href="#dashboard">
                  <Inbox />
                  {t('Examiner les dossiers', 'مراجعة الملفات')}
                </a>
              ) : (
                <>
                  <a className="btn" href="#new">
                    <FilePenLine />
                    {t('Déposer une réclamation', 'تقديم شكاية')}
                  </a>
                  <a className="btn soft" href="#dashboard">
                    <Search />
                    {t('Suivre un dossier', 'تتبع ملف')}
                  </a>
                </>
              )}
            </div>
            <button className="learn" onClick={() => guide.current?.showModal()}>
              <CirclePlay />
              {t('Comment ça marche ?', 'كيف تعمل البوابة؟')}
              <ChevronRight className="dir" />
            </button>
          </div>
          <Skyline partners={partners} />
        </div>
      </section>
      <dialog
        ref={guide}
        aria-labelledby="guide-title"
        onClick={(e) => {
          if (e.target === guide.current) guide.current.close()
        }}
      >
        <div className="guide">
          <div className="heading">
            <h2 id="guide-title">{t('Comment ça marche ?', 'كيف تعمل البوابة؟')}</h2>
            <button
              className="iconButton"
              aria-label={t('Fermer', 'إغلاق')}
              onClick={() => guide.current?.close()}
            >
              <X />
            </button>
          </div>
          {[
            {
              Icon: FilePenLine,
              title: t('Déposez votre réclamation', 'قدّم شكايتك'),
              body: t(
                'Connectez-vous, indiquez votre ville et décrivez le problème. Vérifiez votre demande avant de l’envoyer.',
                'سجّل الدخول وحدد مدينتك وصف المشكلة. راجع الطلب قبل إرساله.',
              ),
            },
            {
              Icon: Route,
              title: t('Le portail identifie le service', 'تحديد المصلحة المعنية'),
              body: t(
                'Le portail propose une orientation à partir de votre description. Un agent peut la vérifier ou la corriger.',
                'تقترح البوابة المصلحة المعنية بناءً على وصفك. يمكن للموظف مراجعة التوجيه أو تصحيحه.',
              ),
            },
            {
              Icon: ListChecks,
              title: t('Suivez votre dossier', 'تتبّع ملفك'),
              body: t(
                'Retrouvez le statut et le service retenu dans « Mes réclamations » avec la référence du dossier.',
                'اطّلع على حالة طلبك والمصلحة المعنية في شكاياتي باستخدام مرجع الملف.',
              ),
            },
          ].map(({ Icon, title, body }) => (
            <div key={title} className="guideStep">
              <span className="icon">
                <Icon />
              </span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </div>
          ))}
          <a
            className="btn"
            href={reviewer ? '#dashboard' : '#new'}
            onClick={() => guide.current?.close()}
          >
            {reviewer ? t('Examiner les dossiers', 'مراجعة الملفات') : t('Commencer', 'ابدأ الآن')}
            <ChevronRight className="dir" />
          </a>
        </div>
      </dialog>
      <section className="wrap partners">
        <h2>{t('Organismes couverts', 'المؤسسات المعنية')}</h2>
        <div className="agencyGrid">
          {partners.map(({ name, text, href }) => (
            <a key={name} className="partner" data-agency={name} href={href}>
              <span className="agencyLogo">
                <img
                  src={logos[name]}
                  alt={
                    name === 'SRM'
                      ? t('SRM Casablanca-Settat', 'الشركة الجهوية متعددة الخدمات الدار البيضاء سطات')
                      : ''
                  }
                />
              </span>
              <div>
                <h3 dir="ltr">{name}</h3>
                <p>{text}</p>
              </div>
              <span className="agencyGo">
                <ArrowUpRight className="arrow" />
              </span>
            </a>
          ))}
        </div>
      </section>
    </main>
  )
}
export function Help() {
  const t = useContext(Lang)
  const items = [
    [
      t('Comment déposer une réclamation ?', 'كيف أقدم شكاية؟'),
      t(
        'Créez votre compte ou connectez-vous, puis choisissez « Nouvelle réclamation ». Indiquez votre ville et décrivez les faits. Le portail détermine le service compétent.',
        'أنشئ حسابا أو سجل الدخول، ثم اختر تقديم شكاية. اذكر مدينتك وصف الوقائع لتحديد المصلحة المعنية.',
      ),
    ],
    [
      t('Quels organismes sont couverts ?', 'ما هي المؤسسات المتاحة؟'),
      t(
        'SRM pour les services régionaux de distribution, ONCF pour le transport ferroviaire et CNSS pour la sécurité sociale.',
        'الشركات الجهوية متعددة الخدمات، والمكتب الوطني للسكك الحديدية والصندوق الوطني للضمان الاجتماعي.',
      ),
    ],
    [
      t('Comment suivre mon dossier ?', 'كيف أتتبع ملفي؟'),
      t(
        'Ouvrez « Mes réclamations » avec le compte utilisé lors du dépôt. Recherchez la référence de votre dossier puis sélectionnez-le.',
        'افتح شكاياتي بنفس الحساب وابحث عن مرجع الملف.',
      ),
    ],
    [
      t('Que signifie « En vérification » ?', 'ماذا يعني قيد المراجعة؟'),
      t(
        'Un agent CSMS doit vérifier le service compétent. Vous n’avez pas besoin de déposer une nouvelle demande.',
        'يقوم موظف بالتحقق من المصلحة المختصة، لا داعي لتقديم طلب آخر.',
      ),
    ],
    [
      t('Quand ma demande sera-t-elle résolue ?', 'متى ستتم معالجة شكايتـي؟'),
      t(
        'Cette première version suit le dépôt et l’orientation. Aucune date de résolution n’est encore calculée.',
        'هذه النسخة تتبع إيداع الشكاية وتوجيهها. لا يتم حاليا حساب وقت الحل.',
      ),
    ],
  ]
  return (
    <main className="wrap section narrow">
      <h2>{t('Centre d’aide', 'مركز المساعدة')}</h2>
      {items.map(([q, a]) => (
        <details className="card" key={q}>
          <summary>
            {q}
            <ChevronDown />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </main>
  )
}
