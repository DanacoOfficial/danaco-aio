// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Ekran dostępu Danaco AiO (admin.danaco-group.pl) — logowanie i onboarding organizacji.
 *
 * Koncept: instytucjonalny prestiż (split-screen, serif display, monogram, ikony SVG).
 * Logowanie: hasło -> /api/auth/login · PIN -> /api/auth/pin-login ·
 * passkey -> /api/auth/webauthn/login/options + /verify.
 * Rejestracja: kreator 3-krokowy (organizacja → właściciel → zabezpieczenie).
 * Dostępność: role=radiogroup/tab, <label for>, błędy role=alert, focus-visible, kontrast AA.
 */
import { useMemo, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../lib/api'
import { useAuth } from './useAuth'
import { getPasskeyAssertion, isPasskeySupported, type PasskeyRequestOptions } from './webauthn'
import { Logomark, IconMail, IconShield, IconHub } from './icons'
import { Icon } from '../lib/Icon'
import './auth.css'

type Mode = 'login' | 'register'
type Method = 'password' | 'pin' | 'passkey'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordScore(pw: string): number {
  if (!pw) return 0
  let s = 0
  if (pw.length >= 8) s++
  if (pw.length >= 12) s++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++
  return Math.min(s, 4)
}
const SCORE_LABEL = ['', 'Słabe', 'Umiarkowane', 'Dobre', 'Mocne']

function BrandRow() {
  return (
    <div className="auth__brandRow">
      <Logomark size={34} />
      <span className="auth__wordmark"><b>DANACO</b><span>AiO · CENTRUM ŁĄCZNOŚCI</span></span>
    </div>
  )
}

export function LoginView() {
  const { refresh } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [method, setMethod] = useState<Method>('password')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [secret, setSecret] = useState('')

  const [step, setStep] = useState(0)
  const [orgName, setOrgName] = useState('')
  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const score = useMemo(() => passwordScore(regPassword), [regPassword])
  const passkeyOk = isPasskeySupported()

  function reset(next: Mode) { setMode(next); setError(null); setStep(0); setSecret('') }

  async function submitLogin(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    try {
      if (method === 'password') await api.post('/auth/login', { email: email.trim(), password: secret })
      else if (method === 'pin') await api.post('/auth/pin-login', { email: email.trim(), pin: secret })
      await refresh()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  async function loginWithPasskey() {
    setError(null); setBusy(true)
    try {
      const options = await api.post<PasskeyRequestOptions>('/auth/webauthn/login/options', {})
      const assertion = await getPasskeyAssertion(options)
      await api.post('/auth/webauthn/login/verify', assertion)
      await refresh()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  const stepValid = [
    orgName.trim().length > 0,
    regName.trim().length > 0 && EMAIL_RE.test(regEmail.trim()),
    regPassword.length >= 8,
  ]

  async function submitRegister(e: FormEvent) {
    e.preventDefault()
    if (step < 2) { if (stepValid[step]) setStep(step + 1); return }
    if (!stepValid[2]) return
    setError(null); setBusy(true)
    try {
      await api.post('/auth/register', {
        orgName: orgName.trim(), email: regEmail.trim(), displayName: regName.trim(), password: regPassword,
      })
      await refresh()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="auth">
     <div className="auth__shell">
      <aside className="auth__aside">
        <div className="auth__top">
          <span className="auth__logo"><Logomark size={44} /></span>
          <span className="auth__wordmark"><b>DANACO</b><span>AiO</span></span>
        </div>

        <div className="auth__lead">
          <h2>Komunikacja i&nbsp;praca Twojej organizacji w&nbsp;<em>jednym miejscu</em>.</h2>
          <div className="auth__rule" />
          <p>Poczta, komunikatory, kalendarz, kontakty i&nbsp;zadania — z&nbsp;bezpiecznym dostępem i&nbsp;pełną kontrolą nad integracjami.</p>
          <ul className="auth__points">
            <li><span className="ico"><IconMail /></span><span><b>Zunifikowana łączność</b> — e-mail, WhatsApp, Messenger i SMS w jednej skrzynce.</span></li>
            <li><span className="ico"><IconShield /></span><span><b>Bezpieczeństwo korporacyjne</b> — klucze dostępu, szyfrowanie, izolacja danych.</span></li>
            <li><span className="ico"><IconHub /></span><span><b>Centrum łączności</b> — konta, integracje i urządzenia konfigurujesz raz.</span></li>
          </ul>
        </div>

        <div className="auth__foot">© Danaco Group · <a href={`https://${window.location.hostname}`}>{window.location.hostname}</a></div>
      </aside>

      <div className="auth__panel">
        <main className="auth__card" aria-labelledby="auth-title">
          <BrandRow />

          <div className="auth__head">
            <span className="auth__eyebrow">{mode === 'login' ? 'Logowanie' : 'Rejestracja organizacji'}</span>
            <h1 className="auth__title" id="auth-title">{mode === 'login' ? 'Witaj ponownie' : 'Załóż organizację'}</h1>
            <p className="auth__sub">
              {mode === 'login'
                ? 'Zaloguj się, aby zarządzać kontami i integracjami Danaco AiO.'
                : 'Kilka kroków do uruchomienia przestrzeni Twojej organizacji.'}
            </p>
          </div>

          {error && <div className="alert alert--error" role="alert">{error}</div>}

          {mode === 'login' ? (
            <>
              <div className="seg" role="radiogroup" aria-label="Metoda logowania">
                <button type="button" role="radio" aria-checked={method === 'password'} aria-selected={method === 'password'} className="seg__btn" onClick={() => { setMethod('password'); setSecret(''); setError(null) }}>Hasło</button>
                <button type="button" role="radio" aria-checked={method === 'pin'} aria-selected={method === 'pin'} className="seg__btn" onClick={() => { setMethod('pin'); setSecret(''); setError(null) }}>PIN</button>
                {passkeyOk && <button type="button" role="radio" aria-checked={method === 'passkey'} aria-selected={method === 'passkey'} className="seg__btn" onClick={() => { setMethod('passkey'); setError(null) }}>Klucz dostępu</button>}
              </div>

              {method === 'passkey' ? (
                <>
                  <p className="auth__sub" style={{ marginTop: 0, marginBottom: 18 }}>Zaloguj się odciskiem palca, twarzą lub kluczem sprzętowym — bez hasła.</p>
                  <button type="button" className="abtn abtn--primary" onClick={loginWithPasskey} disabled={busy}>{busy ? 'Uwierzytelnianie…' : 'Zaloguj kluczem dostępu'}</button>
                </>
              ) : (
                <form onSubmit={submitLogin} noValidate>
                  <div className="fld">
                    <label htmlFor="login-email">Adres e-mail</label>
                    <input id="login-email" className="fld__in" type="email" autoComplete="username" placeholder="ty@twojafirma.pl" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  <div className="fld">
                    <label htmlFor="login-secret">{method === 'pin' ? 'Kod PIN' : 'Hasło'}</label>
                    <input id="login-secret" className="fld__in" type="password" inputMode={method === 'pin' ? 'numeric' : 'text'} autoComplete={method === 'pin' ? 'one-time-code' : 'current-password'} placeholder={method === 'pin' ? '••••' : '••••••••'} required value={secret} onChange={(e) => setSecret(e.target.value)} />
                  </div>
                  <button type="submit" className="abtn abtn--primary" disabled={busy}>{busy ? 'Logowanie…' : 'Zaloguj się'}</button>
                </form>
              )}

              <p className="auth__switch">Nie masz jeszcze organizacji? <button type="button" className="auth__link" onClick={() => reset('register')}>Załóż konto</button></p>
            </>
          ) : (
            <>
              <div className="stepper" aria-hidden="true">
                {['Organizacja', 'Właściciel', 'Hasło'].map((label, i) => (
                  <span key={label} style={{ display: 'contents' }}>
                    {i > 0 && <span className={`stepper__bar ${step >= i ? 'is-done' : ''}`} />}
                    <span className={`stepper__node ${step === i ? 'is-active' : ''} ${step > i ? 'is-done' : ''}`}>
                      <span className="stepper__dot">{step > i ? <Icon name="check" size={14} /> : i + 1}</span>{label}
                    </span>
                  </span>
                ))}
              </div>

              <form onSubmit={submitRegister} noValidate>
                {step === 0 && (
                  <div className="fld">
                    <label htmlFor="reg-org">Nazwa organizacji</label>
                    <input id="reg-org" className="fld__in" type="text" required autoFocus placeholder="np. Kancelaria Danaco" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                    <p className="fld__hint">Pod tą nazwą będzie działać Twoja przestrzeń i konta zespołu.</p>
                  </div>
                )}
                {step === 1 && (
                  <>
                    <div className="fld">
                      <label htmlFor="reg-name">Imię i nazwisko</label>
                      <input id="reg-name" className="fld__in" type="text" autoComplete="name" required autoFocus placeholder="Jan Kowalski" value={regName} onChange={(e) => setRegName(e.target.value)} />
                    </div>
                    <div className="fld">
                      <label htmlFor="reg-email">Służbowy adres e-mail</label>
                      <input id="reg-email" className="fld__in" type="email" autoComplete="email" required placeholder="jan@twojafirma.pl" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} />
                      {regEmail && !EMAIL_RE.test(regEmail.trim()) && <p className="fld__hint">Podaj poprawny adres e-mail.</p>}
                    </div>
                  </>
                )}
                {step === 2 && (
                  <div className="fld">
                    <label htmlFor="reg-pass">Hasło właściciela</label>
                    <input id="reg-pass" className="fld__in" type="password" autoComplete="new-password" minLength={8} required autoFocus placeholder="min. 8 znaków" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} />
                    <div className="pwmeter" aria-hidden="true">
                      <div className="pwmeter__track">
                        {[1, 2, 3, 4].map((n) => <span key={n} className={`pwmeter__seg ${score >= n ? 'on' + score : ''}`} />)}
                      </div>
                      {regPassword && <div className="pwmeter__label">Siła hasła: {SCORE_LABEL[score]}</div>}
                    </div>
                    <p className="fld__hint">Użyj dużych i małych liter, cyfry oraz znaku specjalnego.</p>
                  </div>
                )}

                <div className="row">
                  {step > 0 && <button type="button" className="abtn abtn--ghost" onClick={() => { setStep(step - 1); setError(null) }} disabled={busy}>Wstecz</button>}
                  <button type="submit" className="abtn abtn--primary" disabled={busy || !stepValid[step]}>{step < 2 ? 'Dalej' : busy ? 'Tworzenie…' : 'Utwórz organizację'}</button>
                </div>
              </form>

              <p className="auth__switch">Masz już konto? <button type="button" className="auth__link" onClick={() => reset('login')}>Zaloguj się</button></p>
            </>
          )}
        </main>
      </div>
     </div>
    </div>
  )
}
