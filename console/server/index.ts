import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { consoleAuth } from './auth'
import { files } from './files'
import { terminalHandler } from './terminal'

const root = realpathSync(process.env.CONSOLE_DATA_DIR || resolve(import.meta.dir, '../../data'))
const publicPath = process.env.CONSOLE_PUBLIC_DIR || resolve(import.meta.dir, '../../nginx/html/public-files')
const dist = resolve(import.meta.dir, '../dist')
const prefix = (process.env.CONSOLE_BASE_PATH || '').replace(/^\/+|\/+$/g, '')
if (prefix && !/^[\w-]+(?:\/[\w-]+)*$/.test(prefix)) {
  throw new Error('CONSOLE_BASE_PATH non valido')
}
const localBase = prefix ? `/${prefix}` : ''
const publicBase = '/console'
const publicUrl = process.env.CONSOLE_PUBLIC_ORIGIN ? new URL(process.env.CONSOLE_PUBLIC_ORIGIN) : undefined
if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.href !== publicUrl.origin + '/')) {
  throw new Error('CONSOLE_PUBLIC_ORIGIN deve essere una origine HTTPS')
}

const auth = consoleAuth()

const server = Bun.serve({
  hostname: process.env.CONSOLE_BIND || '127.0.0.1',
  port: Number(process.env.CONSOLE_PORT || 8092),
  maxRequestBodySize: 100 * 1024 * 1024,
  idleTimeout: 120,
  websocket: terminalHandler(root),
  async fetch(request, server) {
    const host = request.headers.get('host') || ''
    const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
    const publicRequest = publicUrl && host === publicUrl.host
      && request.headers.get('x-forwarded-proto') === 'https'
    if (!loopback && !publicRequest) return new Response('Host non consentito', { status: 403 })

    const url = new URL(request.url)
    const base = publicRequest ? publicBase : localBase
    const browserUrl = new URL(publicRequest ? publicUrl.origin : `http://${host}`)
    browserUrl.pathname = url.pathname
    browserUrl.search = url.search
    if (base && url.pathname === base) return Response.redirect(`${browserUrl.origin}${base}/`, 308)
    if (!url.pathname.startsWith(base + '/')) return new Response(null, { status: 404 })
    const path = url.pathname.slice(base.length)
    if (path === '/healthz') return new Response('ok')

    const origin = request.headers.get('origin')
    const sameOrigin = origin === browserUrl.origin
    if (path.startsWith('/api/auth/')) return auth.handle(request, browserUrl, base, path, sameOrigin)
    const session = path.startsWith('/api/') ? auth.session(request, browserUrl) : undefined
    if (path.startsWith('/api/') && !session) return auth.jsonError('Accedi alla console.')
    if (path === '/api/terminal') {
      if (!sameOrigin) return new Response(null, { status: 403 })
      if (server.upgrade(request, { data: { session: session! } })) return
      return new Response(null, { status: 400 })
    }
    if (['/api/files', '/api/download', '/api/preview', '/api/document'].includes(path)) {
      if ((origin && !sameOrigin)
        || request.headers.get('sec-fetch-site') === 'cross-site'
        || (request.method !== 'GET' && !sameOrigin)) {
        return new Response(null, { status: 403 })
      }
      const id = url.searchParams.get('root') || 'data'
      if (id !== 'data' && id !== 'public') return new Response(null, { status: 400 })
      let directory = root
      if (id === 'public') {
        try {
          directory = realpathSync(publicPath)
        } catch {
          return Response.json({ error: 'Il volume public-files non è disponibile.' }, { status: 503 })
        }
      }
      return files(request, directory, path.slice('/api/'.length), url.searchParams.get('path') || '', id === 'public')
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    if (path !== '/' && path !== '/bundle.js' && !/^\/assets\/[\w.-]+$/.test(path)) {
      return new Response(null, { status: 404 })
    }
    const asset = Bun.file(resolve(dist, path === '/' ? 'index.html' : path.slice(1)))
    if (!await asset.exists()) return new Response(null, { status: 404 })
    return new Response(asset, {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "frame-ancestors 'none'",
      },
    })
  },
})

console.log(`Console attiva sulla porta ${server.port}${localBase}/`)
