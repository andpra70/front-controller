import { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { TerminalRequest, TerminalResponse } from '../model'
import { apiUrl } from './api'

export default function Terminal({ active }: { active: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [started, setStarted] = useState(active)
  const [session, setSession] = useState(0)
  const [status, setStatus] = useState('Connessione…')

  useEffect(() => {
    if (active) setStarted(true)
  }, [active])

  useEffect(() => {
    if (!started || !host.current) return
    const element = host.current
    const terminal = new XTerm({
      cursorBlink: true,
      fontSize: 14,
      theme: {
        background: '#101821', foreground: '#e3edf6', cursor: '#8de8d0',
        red: '#ff818b', green: '#8bd49c', yellow: '#f5cb79', blue: '#78bcff',
        magenta: '#d5a5ff', cyan: '#79e2d6', brightBlue: '#9bcfff', brightCyan: '#a3f2e8',
      },
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(element)
    const url = apiUrl('terminal')
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    socket.binaryType = 'arraybuffer'
    function send(message: TerminalRequest) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
    }
    function resize() {
      if (!element.clientWidth || !element.clientHeight) return
      fit.fit()
      send({ type: 'resize', cols: terminal.cols, rows: terminal.rows })
    }

    const observer = new ResizeObserver(resize)
    observer.observe(element)
    const input = terminal.onData((data) => send({ type: 'input', data }))
    socket.onopen = () => {
      setStatus('Connesso')
      resize()
    }
    socket.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) {
        terminal.write(new Uint8Array(data))
        return
      }
      const message: TerminalResponse = JSON.parse(data)
      if (message.type === 'output') terminal.write(message.data)
      if (message.type === 'error') terminal.writeln(message.data)
      if (message.type === 'exit') terminal.writeln(`\r\nSessione terminata (${message.code}).`)
    }
    socket.onclose = () => {
      setStatus('Disconnesso')
      void fetch(apiUrl('auth/session'), { cache: 'no-store' }).then((response) => {
        if (response.status === 401) window.dispatchEvent(new Event('front-console:unauthorized'))
      }).catch(() => undefined)
    }
    return () => {
      socket.onopen = socket.onmessage = socket.onclose = null
      socket.close()
      observer.disconnect()
      input.dispose()
      terminal.dispose()
    }
  }, [started, session])

  return (
    <div className="terminal">
      <div className="toolbar">
        <span role="status">{status}</span>
        <button type="button" disabled={status !== 'Disconnesso'} onClick={() => {
          setStatus('Connessione…')
          setSession((current) => current + 1)
        }}>Riconnetti</button>
      </div>
      <div className="terminal-screen"><div ref={host} className="terminal-host" /></div>
    </div>
  )
}
