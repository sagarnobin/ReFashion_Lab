import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { ApiError, fieldErrors } from '../api/errors'
import type { Role, TokenOut } from '../api/types'
import { Button } from '../components/Button'
import { Field } from '../components/Field'
import { LogoMark } from '../components/Logo'
import { safeNext } from '../routes/guards'
import { useSession } from '../state/session'
import { toast } from '../state/toasts'
import styles from './SignIn.module.css'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const NOT_STAFF = "This account isn't a Lab staff account. Use the Member tab to sign in."

type Mode = 'signin' | 'signup'
type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string>>

function validate(mode: Mode, name: string, email: string, password: string): Errors {
  const e: Errors = {}
  if (mode === 'signup' && !name.trim()) e.name = 'Tell us your name'
  if (!EMAIL.test(email.trim())) e.email = 'Enter an email address like name@example.com'
  if (mode === 'signup' && password.length < 8) e.password = 'Use at least 8 characters'
  if (mode === 'signin' && !password) e.password = 'Enter your password'
  return e
}

function serverErrors(err: unknown, tab: Role): Errors {
  if (!(err instanceof ApiError)) return { form: 'Something went wrong. Try again.' }
  if (err.status === 403 && tab === 'lab') return { form: NOT_STAFF }
  if (err.status === 422) {
    const f = fieldErrors(err)
    return {
      name: f.name,
      email: f.email ? 'Enter an email address like name@example.com' : undefined,
      password: f.password ? 'Use 8 to 72 characters' : undefined,
      form: Object.keys(f).length ? undefined : err.message,
    }
  }
  return { form: err.message }
}

function StationPanel() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api.get<{ status: string }>('/api/health'),
    refetchInterval: 30_000,
    meta: { silentError: true }, // shown as STATION 01 OFFLINE instead
  })
  const online = health.isSuccess
  return (
    <section className={styles.station} aria-label="ReFashion Lab station">
      <div className={styles.stationTop}>
        <LogoMark size={88} />
        <span className={styles.stationName}>ReFashion Lab</span>
        <span className={`${styles.online} ${online ? '' : styles.offline}`}>
          <span className={styles.onlineDot} aria-hidden="true" />
          {health.isPending ? 'STATION 01 CONNECTING' : online ? 'STATION 01 ONLINE' : 'STATION 01 OFFLINE'}
        </span>
      </div>
      <div className={styles.pitch}>
        <h1 className={styles.headline}>Old fabric. New function. Less waste.</h1>
        <p className={styles.sub}>
          Bring a garment you no longer wear. Make something new from it yourself, hand it to the Lab, or post it for a
          maker in the community.
        </p>
      </div>
      <div className={styles.readout} aria-hidden="true">
        <div>&gt; scanner ........ ready</div>
        <div>&gt; intake bay ..... open</div>
        <div>&gt; rulebook ....... v1 loaded</div>
        <div>
          &gt; waiting for sign-in<span className={styles.cursor}>_</span>
        </div>
      </div>
    </section>
  )
}

export function SignIn({ mode }: { mode: Mode }) {
  const [tab, setTab] = useState<Role>('member')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const signIn = useSession((s) => s.signIn)

  const up = mode === 'signup'
  const staff = !up && tab === 'lab'
  const reason = params.get('reason')

  const submit = useMutation({
    meta: { silentError: true }, // errors show inline, next to the form
    mutationFn: () =>
      up
        ? api.post<TokenOut>('/api/auth/register', { name: name.trim(), email: email.trim(), password })
        : api.post<TokenOut>('/api/auth/login', { email: email.trim(), password, as_role: tab }),
    onSuccess: (res) => {
      signIn(res.access_token, res.user)
      toast.success(up ? `Welcome, ${res.user.name}. Your account is ready.` : `Signed in as ${res.user.name}`)
      // Route by the account's role from the server, not by the tab that was used.
      navigate(safeNext(params.get('next'), res.user.role), { replace: true })
    },
    onError: (err) => setErrors(serverErrors(err, tab)),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found = validate(mode, name, email, password)
    setErrors(found)
    if (Object.keys(found).length === 0) submit.mutate()
  }

  function pickTab(next: Role) {
    setTab(next)
    setErrors({})
  }

  const heading = up ? 'Create your account' : staff ? 'Lab staff sign in' : 'Sign in'
  const cta = up ? 'Create account' : staff ? 'Sign in to the Lab console' : 'Sign in'

  return (
    <div className={styles.page}>
      <StationPanel />
      <section className={styles.formSide}>
        <div className={styles.formWrap}>
          <div className={styles.head}>
            <h2 className={styles.heading}>{heading}</h2>
            <p className={styles.lead}>One account to give, make, buy and earn.</p>
          </div>

          {reason && (reason === 'expired' || reason === 'reset') && (
            <p className={styles.notice} role="status">
              {reason === 'reset' ? 'The data was reset, so everyone was signed out.' : 'Your session ended.'} Sign in
              again.
            </p>
          )}

          {!up && (
            <div role="group" aria-label="Sign in as" className={styles.toggle}>
              {(
                [
                  ['member', 'Member'],
                  ['lab', 'Lab staff'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  className={`${styles.tab} ${tab === value ? styles.tabOn : ''}`}
                  onClick={() => pickTab(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <form className={styles.form} onSubmit={onSubmit} noValidate>
            {up && (
              <Field
                label="Name"
                name="name"
                autoComplete="name"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={errors.name}
                maxLength={80}
              />
            )}
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete={staff ? 'username' : 'email'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              maxLength={254}
            />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete={up ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              maxLength={72}
            />
            <Button type="submit" variant={staff ? 'staff' : 'primary'} busy={submit.isPending} busyLabel="One momentâ€¦">
              {cta}
            </Button>
            {errors.form && (
              <p role="alert" className={styles.error}>
                {errors.form}
              </p>
            )}
          </form>

          {staff ? (
            <p className={styles.staffNote}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <rect x="3.5" y="8" width="11" height="7.5" rx="1.5" className={styles.lock} strokeWidth="1.6" />
                <path d="M6 8V5.5a3 3 0 0 1 6 0V8" className={styles.lock} strokeWidth="1.6" />
              </svg>
              Only the Lab's staff account can sign in here. Staff accounts are set up by the Lab; there is no staff
              sign-up.
            </p>
          ) : (
            <p className={styles.switch}>
              {up ? 'Already have an account?' : 'New here?'}{' '}
              <Link to={up ? '/signin' : '/signup'} className={styles.switchLink}>
                {up ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
