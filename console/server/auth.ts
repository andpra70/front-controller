import * as oidc from 'openid-client'

const allowedEmail = 'andpra70@gmail.com'
const providerId = 'front-controller-console'
const loginSeconds = 300
const sessionSeconds = 1800

interface Login {
  state: string
  nonce: string
  verifier: string
  redirect: string
  expires: number
}

export interface Session {
  expires: number
  closeTerminals: Set<() => void>
}

export function consoleAuth() {
  const issuer = process.env.CONSOLE_OIDC_ISSUER ? new URL(process.env.CONSOLE_OIDC_ISSUER) : undefined
  const backchannel = process.env.CONSOLE_OIDC_INTERNAL ? new URL(process.env.CONSOLE_OIDC_INTERNAL) : undefined
  const logins = new Map<string, Login>()
  const sessions = new Map<string, Session>()
  let discovery: Promise<oidc.Configuration> | undefined

  function revoke(id: string) {
    const session = sessions.get(id)
    sessions.delete(id)
    for (const close of session?.closeTerminals ?? []) close()
  }

  function sweep() {
    const now = Date.now()
    for (const [id, login] of logins) if (login.expires <= now) logins.delete(id)
    for (const [id, session] of sessions) if (session.expires <= now) revoke(id)
  }
  setInterval(sweep, 10_000).unref()

  function config() {
    if (!issuer || issuer.protocol !== 'https:') throw new Error('Configured issuer must use HTTPS.')
    if (discovery) return discovery
    discovery = oidc.discovery(issuer, providerId, undefined, oidc.None(), {
      timeout: 10,
      execute: [oidc.enableNonRepudiationChecks],
      [oidc.customFetch](input, init) {
        const url = new URL(input)
        if (!backchannel) return fetch(url, init)
        if (url.origin !== issuer.origin || !url.pathname.startsWith(issuer.pathname.replace(/\/$/, '') + '/')) {
          throw new Error('Unexpected provider endpoint.')
        }
        const headers = new Headers(init.headers)
        headers.set('x-forwarded-host', issuer.host)
        headers.set('x-forwarded-proto', 'https')
        return fetch(new URL(url.pathname + url.search, backchannel), { ...init, headers })
      },
    }).catch((error) => {
      discovery = undefined
      throw error
    })
    return discovery
  }

  function key(url: URL, name: string) {
    const secure = url.protocol === 'https:'
    return `${secure ? '__Secure-' : ''}front_console_${name}_${url.port || (secure ? '443' : '80')}`
  }
  function cookie(request: Request, url: URL, name: string) {
    const id = key(url, name)
    for (const entry of (request.headers.get('cookie') || '').split(';')) {
      const match = entry.trim()
      if (match.startsWith(id + '=')) return match.slice(id.length + 1)
    }
    return ''
  }
  function storeCookie(headers: Headers, url: URL, base: string, name: string, value: string, seconds: number) {
    headers.append('Set-Cookie', `${key(url, name)}=${value}; Path=${base}/api/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`)
  }
  function session(request: Request, url: URL) {
    const id = cookie(request, url, 'session')
    const value = sessions.get(id)
    if (value && value.expires <= Date.now()) {
      revoke(id)
      return
    }
    return value
  }

  function jsonError(message: string, status = 401) {
    return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
  }

  function returnToLogin(headers: Headers, base: string) {
    headers.set('Location', `${base}/`)
    return new Response(null, { status: 303, headers })
  }

  async function handle(request: Request, url: URL, base: string, path: string, sameOrigin: boolean) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    })

    if (path === '/api/auth/logout' && request.method === 'POST' && sameOrigin) {
      if (!session(request, url)) return jsonError('Accedi alla console.')
      revoke(cookie(request, url, 'session'))
      storeCookie(headers, url, base, 'session', '', 0)
      return new Response(null, { status: 204, headers })
    }
    if (request.method !== 'GET') return jsonError('Metodo non consentito.', 405)
    if (path === '/api/auth/session') {
      return session(request, url)
        ? new Response(null, { status: 204, headers })
        : jsonError('Accedi alla console.')
    }
    if (path === '/api/auth/login') {
      if (request.headers.get('sec-fetch-site') === 'cross-site') return jsonError('Richiesta non consentita.', 403)
      try {
        sweep()
        if (logins.size >= 100) return jsonError('Troppi accessi in corso. Riprova tra poco.', 429)
        const previous = cookie(request, url, 'login')
        logins.delete(previous)
        const client = await config()
        const state = oidc.randomState()
        const nonce = oidc.randomNonce()
        const verifier = oidc.randomPKCECodeVerifier()
        const redirect = new URL(`${base}/api/auth/callback`, url.origin).href
        const destination = oidc.buildAuthorizationUrl(client, {
          redirect_uri: redirect,
          scope: 'openid email',
          state,
          nonce,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
          code_challenge_method: 'S256',
          login_method: 'google',
          prompt: 'login',
        })
        const id = crypto.randomUUID()
        logins.set(id, { state, nonce, verifier, redirect, expires: Date.now() + loginSeconds * 1000 })
        storeCookie(headers, url, base, 'login', id, loginSeconds)
        headers.set('Location', destination.href)
        return new Response(null, { status: 303, headers })
      } catch (error) {
        console.warn('OIDC sign-in unavailable:', (error as { code?: string }).code || (error as Error).name)
        return jsonError('Il server di autenticazione non è disponibile.', 503)
      }
    }
    if (path === '/api/auth/callback') {
      const id = cookie(request, url, 'login')
      const login = logins.get(id)
      if (!login || login.expires <= Date.now() || login.redirect !== url.origin + url.pathname
        || login.state !== url.searchParams.get('state')) return returnToLogin(headers, base)
      logins.delete(id)
      storeCookie(headers, url, base, 'login', '', 0)
      revoke(cookie(request, url, 'session'))
      storeCookie(headers, url, base, 'session', '', 0)
      try {
        const client = await config()
        const tokens = await oidc.authorizationCodeGrant(client, url, {
          expectedState: login.state,
          expectedNonce: login.nonce,
          pkceCodeVerifier: login.verifier,
        })
        const claims = tokens.claims()
        if (!claims?.sub || !Array.isArray(claims.amr) || !claims.amr.includes('google')) return returnToLogin(headers, base)
        const identity = await oidc.fetchUserInfo(client, tokens.access_token, claims.sub)
        if (identity.email !== allowedEmail || identity.email_verified !== true) return returnToLogin(headers, base)

        sweep()
        if (sessions.size >= 64) revoke(sessions.keys().next().value!)
        const sessionId = `${crypto.randomUUID()}${crypto.randomUUID()}`
        sessions.set(sessionId, { expires: Date.now() + sessionSeconds * 1000, closeTerminals: new Set() })
        storeCookie(headers, url, base, 'session', sessionId, sessionSeconds)
        headers.set('Location', `${base}/`)
        return new Response(null, { status: 303, headers })
      } catch {
        return returnToLogin(headers, base)
      }
    }
    return new Response(null, { status: 404 })
  }

  return { handle, session, jsonError }
}
