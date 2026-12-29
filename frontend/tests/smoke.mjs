import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/opt/google/chrome/chrome',
  headless: true,
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const isolated = process.env.ISOLATED_QA === '1'
  const health = await (
    await p.request.get('http://127.0.0.1:' + (isolated ? '18003' : '18000') + '/health')
  ).json()
  assert.equal(
    health.classifier?.provider,
    'rules',
    'Pour ces tests, lancer RAC_PORTAL_MODE=offline ./dev.sh',
  )
  p.setDefaultTimeout(8000)
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  const base = isolated ? 'http://127.0.0.1:5176/' : 'http://127.0.0.1:5173/'
  const snap = async (name) => {
    await p.evaluate(async () => {
      const finite = document
        .getAnimations()
        .filter(
          (a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime),
        )
      await Promise.allSettled(finite.map((a) => a.finished))
    })
    await p.evaluate(() => document.fonts.ready)
    if (process.env.SCREENSHOTS)
      await p.screenshot({ path: process.env.SCREENSHOTS + '/' + name + '.png', fullPage: true })
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflow',
    )
  }
  const button = (text) => p.getByRole('button', { name: text, exact: true })
  const create = async (email = randomUUID() + '@example.test', password = randomUUID()) => {
    await button('Créer un compte citoyen').click()
    await p.fill('[name="name"]', 'Compte de test')
    await p.fill('[name="email"]', email)
    await p.fill('[name="password"]', password)
    await button('Créer mon compte').click()
  }
  await p.goto(base)
  await p.waitForSelector('.hero')
  await snap('home')
  await p
    .locator('.panorama, .agencyLogo img')
    .evaluateAll((images) => Promise.all(images.map((image) => image.decode())))
  for (const agency of ['SRM', 'ONCF', 'CNSS']) {
    const link = '#new/' + agency
    assert.equal(await p.locator('.mapPin[href="' + link + '"]').count(), 1)
    assert.equal(await p.locator('.partner[href="' + link + '"]').count(), 1)
  }
  await p.locator('.pinONCF').click()
  await p.waitForSelector('.loginAgency[alt="ONCF"]')
  await snap('agency-login')
  await p.locator('.brand').click()
  await p.waitForSelector('.hero')
  await p.locator('.motionToggle').click()
  assert.equal(await p.locator('.illustration').getAttribute('data-paused'), 'true')
  await p.locator('.motionToggle').click()
  await p.locator('.learn').click()
  await p.waitForSelector('dialog[open]')
  await p.keyboard.press('Escape')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForSelector('[data-paused=true]')
  assert.equal(await p.locator('.scene').evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await p.setViewportSize({ width: 820, height: 1024 })
  await snap('tablet')
  await p.locator('.hamb').click()
  await p.waitForSelector('nav.open')
  await p.waitForSelector('nav.open a:focus')
  await p.keyboard.press('Escape')
  await p.waitForSelector('nav.open', { state: 'hidden' })
  await p.waitForSelector('.hamb:focus')
  await p.setViewportSize({ width: 320, height: 680 })
  await snap('narrow')
  await p.setViewportSize({ width: 390, height: 844 })
  await snap('mobile')
  await p.locator('.lang').click()
  await p.waitForSelector('html[dir=rtl]')
  await snap('arabic')
  await p.locator('.lang').click()
  await p.locator('.hero a[href="#new"]').click()
  await snap('login')
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await button('Afficher le mot de passe').click()
  assert.equal(await p.locator('[name=password]').getAttribute('type'), 'text')
  await button('Masquer le mot de passe').click()
  assert.equal(await p.locator('[name=password]').getAttribute('type'), 'password')
  const citizen = randomUUID() + '@example.test',
    citizenPassword = randomUUID()
  await create(citizen, citizenPassword)
  await p.fill('[name="subject"]', 'Consommation anormale')
  await p.fill('[name="city"]', 'Casablanca')
  await p.fill('[name="description"]', "Ma facture d'eau est trop élevée")
  await snap('form')
  await button('Continuer').click()
  await button('Modifier').click()
  assert.equal(await p.inputValue('[name="city"]'), 'Casablanca')
  await button('Continuer').click()
  await snap('confirm')
  await button('Déposer ma réclamation').click()
  await p.waitForSelector('.ROUTED', { timeout: 16000 })
  assert.match(await p.locator('.details').textContent(), /SRM · Facturation/)
  assert.match(await p.locator('.details').textContent(), /Règles RAC/)
  const path = p.url(),
    id = path.split('/').pop()
  await snap('detail')
  await p.reload()
  await p.waitForSelector('.ROUTED')
  await p.locator('.back').click()
  await p.waitForSelector('.row')
  await p.setViewportSize({ width: 1280, height: 800 })
  await snap('dashboard')
  await p.locator('.brand').click()
  await p.locator('.partner[data-agency="SRM"]').click()
  await p.waitForSelector('.agencyHint')
  assert.equal(await p.locator('.agencyHint strong').innerText(), 'SRM')
  await p.locator('.back').click()
  await p.waitForSelector('.row')
  await p.locator('.stats button').nth(1).click()
  await p.waitForSelector('.empty')
  await p.locator('.stats button').nth(2).click()
  assert.equal(await p.locator('.row').count(), 1)
  await p.locator('.order').click()
  assert.equal(await p.locator('.order').getAttribute('aria-pressed'), 'true')
  await p.setViewportSize({ width: 320, height: 720 })
  await snap('citizen-small')
  await p.setViewportSize({ width: 1280, height: 800 })
  const token = (await (await p.request.get(base + 'api/session')).json()).token
  const data = {
    requestId: randomUUID(),
    subject: 'Essai de validation',
    description: 'Je rencontre un problème avec ma demande.',
    city: 'Rabat',
  }
  const submit = () =>
    p.request.post(base + 'api/reclamations', { data, headers: { 'X-CSRF-TOKEN': token } })
  const created = await Promise.all([submit(), submit()])
  const pending = await created[0].json()
  assert.ok(pending.id)
  assert.equal(pending.id, (await created[1].json()).id)
  await button('Déconnexion').click()
  await p.waitForSelector('.hero')
  await p.locator('a[href="#login"]').click()
  const reviewer = randomUUID() + '@example.test',
    password = randomUUID()
  await create(reviewer, password)
  await p.waitForSelector('.empty')
  const other = await p.request.get(base + 'api/reclamations/' + id)
  assert.equal(other.status(), 404)
  assert.equal((await p.request.get(base + 'api/review')).status(), 403)
  assert.equal((await p.request.get(base + 'api/review/dashboard')).status(), 403)
  assert.equal((await p.request.get(base + 'api/review/' + id)).status(), 403)
  assert.equal((await p.request.post(base + 'api/reclamations', { data: {} })).status(), 403)
  if (process.env.TEST_REVIEW === '1') {
    await button('Déconnexion').click()
    await p.waitForSelector('.hero')
    // Promote only the freshly generated test account in the dev.sh database.
    execFileSync(
      'psql',
      [
        '-X',
        '-h',
        '127.0.0.1',
        '-p',
        isolated ? '55433' : '55432',
        '-U',
        'csms',
        '-d',
        'csms',
        '-c',
        "update accounts set role='REVIEWER' where email='" + reviewer + "'",
      ],
      {
        env: {
          ...process.env,
          PGPASSWORD: readFileSync(
            isolated ? '../.local/qa/db.password' : '../.local/db.password',
            'utf8',
          ).trim(),
        },
      },
    )
    await p.locator('a[href="#login"]').click()
    await p.fill('[name="email"]', reviewer)
    await p.fill('[name="password"]', password)
    await button('Se connecter').click()
    await p.waitForSelector('.table')
    const findRow = async (caseId) => {
      const key = 'RAC-' + String(caseId).padStart(6, '0')
      await p.fill('.search input', key)
      return p.locator('.caseRow').filter({ hasText: key }).first()
    }
    await p.waitForSelector('.caseRow')
    assert.equal(await p.locator('.view').count(), 4)
    await snap('agent-all')
    await p.setViewportSize({ width: 768, height: 1024 })
    await snap('agent-tablet')
    await p.setViewportSize({ width: 1280, height: 800 })
    await p.locator('.view.review').click()
    await (await findRow(pending.id)).click()

    await p.waitForSelector('select', { timeout: 10000 })
    await p.locator('select').nth(0).selectOption('srm')
    await p.locator('select').nth(1).selectOption('Facturation')
    await p.locator('select').nth(2).selectOption('fact_eau')
    await p.fill('textarea', 'Correction de test')
    await snap('review')
    await button('Valider l’orientation').click()
    await p.waitForSelector('.table')
    await p.waitForSelector('.view.history[aria-current]')
    await (await findRow(pending.id)).waitFor()
    const get = async (path) => {
      const result = await p.request.get(base + 'api/review/' + path)
      assert.equal(result.status(), 200)
      return result.json()
    }
    assert.equal(
      (await get('dashboard?tab=review&q=RAC-' + String(pending.id).padStart(6, '0'))).matches,
      0,
    )
    await p.locator('.view.auto').click()
    await (await findRow(id)).click()
    await button('Corriger l’orientation').click()
    await p.waitForSelector('select option[value="fact_eau"]', { state: 'attached' })
    assert.equal(await button('Enregistrer la correction').isDisabled(), true)
    const session = await (await p.request.get(base + 'api/session')).json()
    const route = { administration: 'srm', service: 'Facturation', complaint_type: 'fact_elec' }
    const change = async (overrides) =>
      p.request.post(base + 'api/review/' + id, {
        headers: { 'X-CSRF-TOKEN': session.token },
        data: { route, revision: 0, note: 'Motif test', ...overrides },
      })
    assert.equal((await change({ note: '   ' })).status(), 400)
    assert.equal((await change({ route: { ...route, administration: 'oncf' } })).status(), 400)
    await p.locator('select').nth(2).selectOption('fact_elec')
    await p.fill('textarea', 'Rectification du service')
    await button('Enregistrer la correction').click()
    await p.waitForSelector('.view.history[aria-current]')
    const detail = await get(id)
    assert.equal(detail.events.length, 1)
    assert.equal(detail.events[0].action, 'CORRECTED')
    assert.equal(detail.events[0].actor, reviewer)
    assert.equal(JSON.parse(detail.events[0].previousRoute).complaint_type, 'fact_eau')
    assert.equal(detail.dossier.complaintType, 'fact_elec')
    assert.equal(JSON.parse(detail.dossier.prediction).route.complaint_type, 'fact_eau')
    assert.equal((await get('dashboard?tab=auto&q=RAC-' + String(id).padStart(6, '0'))).matches, 0)
    const next = { ...route, complaint_type: 'fact_eau' }
    assert.equal((await change({ route: next })).status(), 409)
    assert.equal((await change({ route: next, revision: 1 })).status(), 204)
    assert.equal((await get(id)).events.length, 2)
    await p.reload()
    await p.waitForSelector('.caseRow')
    await p.setViewportSize({ width: 390, height: 844 })
    await snap('agent-history')
    await p.locator('.lang').click()
    await p.waitForSelector('html[dir=rtl]')
    await snap('agent-rtl')
    await p.setViewportSize({ width: 320, height: 650 })
    await snap('agent-narrow')
    await (await findRow(id)).click()
    await p.waitForSelector('.log article')
    assert.equal(await p.locator('.log article').count(), 2)
    await snap('agent-detail')
    await p.locator('.lang').click()
    await button('Déconnexion').click()
    await p.waitForSelector('.hero')
    await p.locator('a[href="#login"]').click()
    await p.fill('[name="email"]', citizen)
    await p.fill('[name="password"]', citizenPassword)
    await button('Se connecter').click()
    await p.waitForSelector('.row')
    const citizenCase = await (await p.request.get(base + 'api/reclamations/' + id)).json()
    assert.equal(citizenCase.complaintType, 'fact_eau')
    assert.equal(citizenCase.prediction, null)
    assert.equal(citizenCase.events, undefined)
    assert.equal((await p.request.get(base + 'api/review/' + id)).status(), 403)
    console.log('OK: supervision, validation, corrections, history, conflicts, citizen isolation')
  }
  assert.deepEqual(errors, [])
  console.log('OK: home, RTL, signup, complaint, RAC, reload, dashboard, logout, isolation, CSRF')
} finally {
  await browser.close()
}
