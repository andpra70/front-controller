import type { ServerWebSocket, Subprocess, WebSocketHandler } from 'bun'
import type { Session } from './auth'
import type { TerminalRequest, TerminalResponse } from '../model'

interface TerminalSession {
  shell?: Subprocess
  session: Session
  disconnect?: () => void
}

function send(socket: ServerWebSocket<TerminalSession>, message: TerminalResponse) {
  socket.send(JSON.stringify(message))
}

export function terminalHandler(cwd: string): WebSocketHandler<TerminalSession> {
  return {
    idleTimeout: 0,
    maxPayloadLength: 65536,
    backpressureLimit: 1024 * 1024,
    closeOnBackpressureLimit: true,
    open(socket) {
      const session = socket.data.session
      const disconnect = () => { socket.close(1008, 'Sessione scaduta') }
      socket.data.disconnect = disconnect
      session.closeTerminals.add(disconnect)
      if (Date.now() >= session.expires) return disconnect()
      try {
        const shell = Bun.spawn(['/bin/bash', '--noprofile', '--rcfile', `${import.meta.dir}/bashrc`, '-i'], {
          cwd,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            LANG: 'C.UTF-8',
            TERM: 'xterm-256color',
            COLORTERM: 'truecolor',
          },
          terminal: {
            cols: 80,
            rows: 24,
            data(_terminal, bytes) {
              if (socket.readyState === 1) socket.sendBinary(bytes)
            },
            async exit() {
              const code = await shell.exited
              if (socket.readyState === 1) {
                send(socket, { type: 'exit', code })
                socket.close()
              }
            },
          },
        })
        socket.data.shell = shell
      } catch {
        send(socket, { type: 'error', data: 'Impossibile avviare Bash.' })
        socket.close(1011)
      }
    },
    message(socket, raw) {
      try {
        const terminal = socket.data.shell?.terminal
        const message: TerminalRequest = JSON.parse(String(raw))
        if (message.type === 'input' && typeof message.data === 'string') {
          terminal?.write(message.data)
        } else if (message.type === 'resize'
          && Number.isInteger(message.cols) && message.cols >= 2 && message.cols <= 500
          && Number.isInteger(message.rows) && message.rows >= 1 && message.rows <= 300) {
          terminal?.resize(message.cols, message.rows)
        } else {
          socket.close(1008, 'Messaggio non valido')
        }
      } catch {
        socket.close(1008, 'Messaggio non valido')
      }
    },
    close(socket) {
      const { session, disconnect, shell } = socket.data
      if (disconnect) session.closeTerminals.delete(disconnect)
      shell?.terminal?.close()
      if (shell?.exitCode === null) shell.kill('SIGKILL')
    },
  }
}
