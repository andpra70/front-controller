import { useEffect, useState } from 'react'
import { mediaType, type FileEntry, type FileRoot, type TextDocument } from '../model'
import { fileRequest } from './api'
import FileDownload from './FileDownload'
import { useFileUrl } from './useFileUrl'
import FileIcon from './FileIcon'

export default function FilePreview({ root, entry, path, revision, active, onEdit, onClose }: {
  root: FileRoot
  entry: FileEntry
  path: string
  revision: number
  active: boolean
  onEdit: () => void
  onClose: () => void
}) {
  const format = mediaType(entry.name)?.[0]
  const [text, setText] = useState<TextDocument>()
  const [status, setStatus] = useState('')
  const [mediaFailed, setMediaFailed] = useState(false)

  useEffect(() => {
    if (!active || entry.kind === 'directory' || format) return
    const controller = new AbortController()
    setText(undefined)
    setStatus('Caricamento…')
    fileRequest(path, { signal: controller.signal }, 'document', false, root)
      .then((response) => response.json())
      .then((document: TextDocument) => {
        if (!controller.signal.aborted) {
          setText(document)
          setStatus('')
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setStatus(error.message)
      })
    return () => controller.abort()
  }, [active, entry.kind, format, path, revision, root])

  const url = useFileUrl(path, root, 'preview', active && entry.kind === 'file' && Boolean(format), revision)
  return (
    <aside className="preview" aria-label="Anteprima">
      <div className="preview-heading">
        <h2>Anteprima</h2>
        <button onClick={onClose} aria-label="Chiudi anteprima">×</button>
      </div>
      <p className="preview-name"><FileIcon name={entry.name} directory={entry.kind === 'directory'} />{entry.name}</p>
      {entry.kind === 'file' && <div className="preview-actions">
        <FileDownload root={root} path={path} />
        {text && <button onClick={onEdit}>Apri nell’editor</button>}
      </div>}
      {entry.kind === 'directory' && <p className="muted">Cartella · doppio clic per aprire</p>}
      {active && <div className="preview-content">
        {mediaFailed && <p role="status">Anteprima non disponibile.</p>}
        {url && !mediaFailed && format === 'image' && <img src={url} alt={entry.name} onError={() => setMediaFailed(true)} />}
        {url && !mediaFailed && format === 'audio' && <audio src={url} controls onError={() => setMediaFailed(true)} />}
        {url && !mediaFailed && format === 'video' && <video src={url} controls onError={() => setMediaFailed(true)} />}
        {url && format === 'pdf' && <iframe title={`Anteprima PDF di ${entry.name}`} src={url} />}
        {text && <pre>{text.content}</pre>}
        {status && <p className="muted" role="status">{status}</p>}
      </div>}
    </aside>
  )
}
