import { useEffect, useState } from 'react'
import { apiUrl } from './api'
import App from './App'
import ConsoleLogin from './ConsoleLogin'

export default function AuthenticatedConsole() {
  const [state, setState] = useState<'loading' | 'anonymous' | 'authenticated' | 'unavailable'>('loading')

  useEffect(() => {
    const controller = new AbortController()
    async function check() {
      try {
        const response = await fetch(apiUrl('auth/session'), { cache: 'no-store', signal: controller.signal })
        if (!controller.signal.aborted) {
          setState(response.ok ? 'authenticated' : response.status === 401 ? 'anonymous' : 'unavailable')
        }
      } catch {
        if (!controller.signal.aborted) setState('unavailable')
      }
    }
    function expired() {
      setState('anonymous')
    }
    void check()
    const timer = window.setInterval(check, 30_000)
    window.addEventListener('focus', check)
    window.addEventListener('front-console:unauthorized', expired)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('front-console:unauthorized', expired)
    }
  }, [])

  async function logout() {
    try {
      const response = await fetch(apiUrl('auth/logout'), { method: 'POST' })
      if (response.ok || response.status === 401) setState('anonymous')
      else setState('unavailable')
    } catch {
      setState('unavailable')
    }
  }

  return state === 'authenticated'
    ? <App onLogout={logout} />
    : <ConsoleLogin loading={state === 'loading'} unavailable={state === 'unavailable'} />
}
