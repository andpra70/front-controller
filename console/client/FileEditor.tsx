import { useEffect, useRef, useState } from 'react'
import { fileRootLabels, type EditorTarget, type TextDocument } from '../model'
import { fileRequest } from './api'
import FileIcon from './FileIcon'

export default function FileEditor({ target, onDirty, onSave }: {
  target?: EditorTarget
  onDirty: (dirty: boolean) => void
  onSave: () => void
}) {
  const [content, setContent] = useState('')
  const [document, setDocument] = useState<TextDocument>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const lineNumbers = useRef<HTMLPreElement>(null)
  const editable = Boolean(document || target?.create)
  const dirty = Boolean(target && (document ? content !== document.content : target.create))

  useEffect(() => {
    onDirty(dirty || busy)
    return () => onDirty(false)
  }, [onDirty, dirty, busy])

  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!target || (target.create && reload === 0)) return
    setError('')
    setNotice('')
    setBusy(true)
    const controller = new AbortController()
    fileRequest(target.path, { signal: controller.signal }, 'document', false, target.root)
      .then((response) => response.json())
      .then((loaded: TextDocument) => {
        if (!controller.signal.aborted) {
          setDocument(loaded)
          setContent(loaded.content)
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [target, reload])

  async function save() {
    if (!target || !editable || !dirty || busy) return
    const eol = document?.content.includes('\r\n') ? '\r\n' : '\n'
    const text = content.replace(/\r?\n/g, eol)
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await fileRequest(target.path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text, version: document?.version ?? null }),
      }, 'document', false, target.root).then((response) => response.json())
      setDocument(result)
      setContent(result.content)
      setNotice('Salvato')
      onSave()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="file-editor">
      <div className="editor-toolbar">
        <strong>{target && <FileIcon name={target.path} />}{target ? `${fileRootLabels[target.root]}/${target.path}` : 'Nessun file aperto'}{dirty && ' •'}</strong>
        <div className="actions">
          {target && (!target.create || document) && <button disabled={busy} onClick={() => {
            if (!dirty || window.confirm('Abbandonare le modifiche non salvate?')) {
              setReload((value) => value + 1)
            }
          }}>Ricarica</button>}
          <button onClick={save} disabled={!editable || !dirty || busy} title="Salva (Ctrl+S)">Salva</button>
        </div>
      </div>
      {editable ? <div className="editor-body">
        <pre ref={lineNumbers} className="line-numbers" aria-hidden="true">
          {content.split('\n').map((_, index) => index + 1).join('\n')}
        </pre>
        <textarea aria-label="Contenuto del file" value={content.replace(/\r\n/g, '\n')}
          wrap="off" spellCheck={false} readOnly={busy}
          onScroll={(event) => {
            if (lineNumbers.current) lineNumbers.current.scrollTop = event.currentTarget.scrollTop
          }}
          onChange={(event) => {
            setContent(event.target.value)
            setNotice('')
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
              event.preventDefault()
              void save()
            }
          }}
        />
      </div> : <p>{target ? (error || 'Caricamento…') : 'Apri un file di testo dall’Explorer o crea un nuovo file.'}</p>}
      {editable && <footer aria-live="polite">{error || notice || 'UTF-8'}</footer>}
    </div>
  )
}
