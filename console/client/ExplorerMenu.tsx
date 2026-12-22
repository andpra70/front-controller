import { useLayoutEffect, useRef } from 'react'

export interface MenuAction {
  label: string
  run: () => void
  disabled?: boolean
}

export default function ExplorerMenu({ x, y, actions, close }: {
  x: number
  y: number
  actions: MenuAction[]
  close: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = menu.current!
    const previous = document.activeElement as HTMLElement | null
    element.style.left = `${Math.max(4, Math.min(x, innerWidth - element.offsetWidth - 4))}px`
    element.style.top = `${Math.max(4, Math.min(y, innerHeight - element.offsetHeight - 4))}px`
    element.focus()
    function outside(event: PointerEvent) {
      if (!element.contains(event.target as Node)) close()
    }
    function dismiss() {
      close()
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', dismiss)
      if (document.activeElement === element || element.contains(document.activeElement)) previous?.focus()
    }
  }, [x, y, close])

  return <div ref={menu} className="explorer-menu" role="menu" aria-label="Azioni file" tabIndex={-1}
    onContextMenu={(event) => event.preventDefault()}
    onKeyDown={(event) => {
      if (event.key === 'Escape' || event.key === 'Tab') {
        if (event.key === 'Escape') event.preventDefault()
        close()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const enabled = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
      if (!enabled.length) return
      event.preventDefault()
      const current = enabled.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % enabled.length : (current <= 0 ? enabled.length - 1 : current - 1)
      enabled[next]?.focus()
    }}>
    {actions.map((action) => <button key={action.label} role="menuitem" type="button" disabled={action.disabled}
      onClick={() => {
        close()
        action.run()
      }}>{action.label}</button>)}
  </div>
}
