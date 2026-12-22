import { useRef, useState } from 'react'
import type { EditorTarget, Tab } from '../model'
import FileEditor from './FileEditor'
import FileManager from './FileManager'
import Terminal from './Terminal'

const storageKey = 'front-controller-console'
const tabs: { id: Tab; label: string }[] = [
  { id: 'terminal', label: 'Terminale' },
  { id: 'files', label: 'File' },
  { id: 'editor', label: 'Editor' },
]

export default function App({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>(() => tabs.find(({ id }) => id === sessionStorage.getItem(storageKey))?.id || 'terminal')
  const [target, setTarget] = useState<EditorTarget>()
  const [editorRevision, setEditorRevision] = useState(0)
  const dirty = useRef(false)

  function selectTab(next: Tab) {
    setTab(next)
    sessionStorage.setItem(storageKey, next)
  }

  function openEditor(next: EditorTarget) {
    if (target?.root !== next.root || target.path !== next.path || target.create !== next.create) {
      if (dirty.current && !window.confirm('Abbandonare le modifiche non salvate?')) return
      setTarget(next)
    }
    selectTab('editor')
  }

  return (
    <main>
      <header className="workbench-header">
        <h1>Front Controller</h1>
        <nav role="tablist" aria-label="Strumenti">
          {tabs.map(({ id, label }, index) => (
            <button key={id} type="button" role="tab" id={`tab-${id}`}
              aria-controls={`panel-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
              onClick={() => selectTab(id)}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
                event.preventDefault()
                const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length].id
                selectTab(next)
                document.getElementById(`tab-${next}`)?.focus()
              }}>{label}</button>
          ))}
        </nav>
        <button className="console-logout" type="button" onClick={() => {
          if (!dirty.current || window.confirm('Uscire e abbandonare le modifiche non salvate?')) onLogout()
        }}>Esci</button>
      </header>
      <section role="tabpanel" id="panel-terminal" aria-labelledby="tab-terminal" hidden={tab !== 'terminal'}>
        <Terminal active={tab === 'terminal'} />
      </section>
      <section role="tabpanel" id="panel-files" aria-labelledby="tab-files" hidden={tab !== 'files'}>
        <FileManager active={tab === 'files'} editorRevision={editorRevision} onEdit={openEditor} />
      </section>
      <section role="tabpanel" id="panel-editor" aria-labelledby="tab-editor" hidden={tab !== 'editor'}>
        <FileEditor key={target && `${target.create ? 'new' : 'open'}:${target.root}:${target.path}`} target={target}
          onDirty={(value) => { dirty.current = value }}
          onSave={() => setEditorRevision((value) => value + 1)} />
      </section>
    </main>
  )
}
