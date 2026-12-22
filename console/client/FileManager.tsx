import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { archiveType, extension, fileRootLabels, joinPath, mediaType, type EditorTarget, type ExplorerContext, type FileClipboard, type FileEntry, type FileRoot, type FileView, type SortField } from '../model'
import { copyBetweenRoots, fileRequest } from './api'
import ExplorerMenu, { type MenuAction } from './ExplorerMenu'
import ExplorerToolbar from './ExplorerToolbar'
import FileListing from './FileListing'
import FilePreview from './FilePreview'
import FolderTree from './FolderTree'

const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' })
const stateKey = 'front-controller-console-explorer'

function initialPreferences() {
  const defaults = { view: 'details' as FileView, sort: 'name' as SortField, descending: false }
  try {
    const saved = JSON.parse(sessionStorage.getItem(stateKey) || 'null')
    if (['details', 'list', 'grid'].includes(saved?.view)) defaults.view = saved.view
    if (['name', 'kind', 'size', 'modified'].includes(saved?.sort)) defaults.sort = saved.sort
    defaults.descending = saved?.descending === true
  } catch {
    // Older session preferences can be discarded.
  }
  return defaults
}

export default function FileManager({ active, editorRevision, onEdit }: {
  active: boolean
  editorRevision: number
  onEdit: (target: EditorTarget) => void
}) {
  const [root, setRoot] = useState<FileRoot>(() => {
    const saved = sessionStorage.getItem('front-controller-console-root')
    return saved === 'public' || saved === 'opfs' ? saved : 'data'
  })
  const [folder, setFolder] = useState('')
  const [selectedName, setSelectedName] = useState('')
  const [filter, setFilter] = useState('')
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [preferences, setPreferences] = useState(initialPreferences)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [menu, setMenu] = useState<ExplorerContext>()
  const [clipboard, setClipboard] = useState<FileClipboard>()
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const closeMenu = useCallback(() => setMenu(undefined), [])
  const input = useRef<HTMLInputElement>(null)
  const refresh = revision + editorRevision
  const { view, sort, descending } = preferences

  useEffect(() => {
    sessionStorage.setItem(stateKey, JSON.stringify(preferences))
  }, [preferences])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    setLoading(true)
    fileRequest(folder, { signal: controller.signal }, 'files', false, root).then((response) => response.json())
      .then((items) => {
        if (!controller.signal.aborted) setEntries(items)
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setEntries([])
          setError(failure.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [active, folder, refresh, root])

  const selected = entries.find((entry) => entry.name === selectedName)
  const selectedPath = selected ? joinPath(folder, selected.name) : ''
  const visible = entries.filter((entry) => entry.name.toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
      const value = sort === 'name' ? 0
        : sort === 'kind' ? collator.compare(extension(a.name), extension(b.name))
          : a[sort] - b[sort]
      return (value || collator.compare(a.name, b.name)) * (descending ? -1 : 1)
    })

  function selectRoot(next: FileRoot) {
    if (busy || next === root) return
    closeMenu()
    setLoading(true)
    setEntries([])
    setError('')
    setFilter('')
    setSelectedName('')
    setFolder('')
    setRoot(next)
    sessionStorage.setItem('front-controller-console-root', next)
  }

  function navigate(path: string) {
    if (busy || path === folder) return
    setLoading(true)
    setEntries([])
    setError('')
    setFilter('')
    setSelectedName('')
    setFolder(path)
  }

  function reload() {
    setLoading(true)
    setRevision((value) => value + 1)
  }

  async function mutate(path: string, options: RequestInit, nextSelection?: string, recursive = false) {
    setBusy(true)
    setError('')
    try {
      await fileRequest(path, options, 'files', recursive, root)
      if (nextSelection !== undefined) setSelectedName(nextSelection)
      return true
    } catch (failure) {
      setError((failure as Error).message)
      return false
    } finally {
      reload()
      setBusy(false)
    }
  }

  function create(directory: boolean) {
    const name = window.prompt(directory ? 'Nome della nuova cartella' : 'Nome del nuovo file di testo')
    if (!name) return
    if (name.includes('/') || name === '.' || name === '..') {
      setError('Nome non valido.')
      return
    }
    if (directory) {
      void mutate(folder, { method: 'POST', body: JSON.stringify({ action: 'mkdir', name }) }, name)
    } else {
      onEdit({ root, path: joinPath(folder, name), create: true })
    }
  }

  function open(entry: FileEntry) {
    const path = joinPath(folder, entry.name)
    if (entry.kind === 'directory') navigate(path)
    else {
      setSelectedName(entry.name)
      if (!mediaType(entry.name) && !archiveType(entry.name)) onEdit({ root, path })
    }
  }

  async function uploadFiles(files: File[], destination: string) {
    if (busy || !files.length) return
    setBusy(true)
    setError('')
    const failures: string[] = []
    let lastUploaded = ''
    try {
      for (const file of files) {
        try {
          await fileRequest(joinPath(destination, file.name), { method: 'PUT', body: file }, 'files', false, root)
          lastUploaded = file.name
        } catch (failure) {
          failures.push(`${file.name}: ${(failure as Error).message}`)
        }
      }
      if (destination === folder && lastUploaded) setSelectedName(lastUploaded)
      if (failures.length) setError(failures.join('\n'))
    } finally {
      reload()
      setBusy(false)
    }
  }

  function dropFiles(event: DragEvent, destination: string) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = 0
    setDragging(false)
    void uploadFiles(Array.from(event.dataTransfer.files), destination)
  }

  function context(event: MouseEvent, path: string, entry?: FileEntry) {
    event.preventDefault()
    event.stopPropagation()
    if (!busy && !loading) setMenu({ x: event.clientX, y: event.clientY, path, entry })
  }

  function remove(path: string, directory: boolean) {
    const name = path.split('/').at(-1)
    if (window.confirm(directory ? `Eliminare “${name}” e tutto il suo contenuto?` : `Eliminare “${name}”?`)) {
      if (directory && (folder === path || folder.startsWith(path + '/'))) navigate(path.split('/').slice(0, -1).join('/'))
      void mutate(path, { method: 'DELETE' }, '', directory)
    }
  }

  async function paste(destination: string) {
    if (!clipboard) return
    const { path: source, move, root: sourceRoot, kind } = clipboard
    if (sourceRoot !== root) {
      setBusy(true)
      setError('')
      try {
        await copyBetweenRoots(sourceRoot, source, { name: source.split('/').at(-1)!, kind }, root, destination)
        if (move) {
          try {
            await fileRequest(source, { method: 'DELETE' }, 'files', kind === 'directory', sourceRoot)
            setClipboard(undefined)
          } catch {
            throw new Error('Copia completata. Non è stato possibile rimuovere l’originale.')
          }
        }
      } catch (failure) {
        setError((failure as Error).message)
      } finally {
        reload()
        setBusy(false)
      }
      return
    }
    const ok = await mutate(destination, { method: 'POST', body: JSON.stringify({ action: 'paste', source, move }) })
    if (!ok || !move) return
    setClipboard(undefined)
    if ((folder === source || folder.startsWith(source + '/')) && destination !== source.split('/').slice(0, -1).join('/')) {
      const moved = joinPath(destination, source.split('/').at(-1)!)
      navigate(moved + folder.slice(source.length))
    }
  }

  function menuActions(target: ExplorerContext): MenuAction[] {
    const { entry, path } = target
    const actions: MenuAction[] = []
    if (entry || path !== folder) {
      actions.push({
        label: 'Apri',
        run: () => !entry || entry.kind === 'directory' ? navigate(path) : open(entry),
      })
    }
    if (entry && path) {
      actions.push(
        { label: 'Copia', run: () => setClipboard({ root, path, kind: entry.kind, move: false }) },
        { label: 'Taglia', run: () => setClipboard({ root, path, kind: entry.kind, move: true }) },
      )
    }
    actions.push({
      label: 'Incolla',
      disabled: !clipboard,
      run: () => void paste(entry?.kind === 'file' ? folder : path),
    })
    if (root !== 'opfs' && entry?.kind === 'file' && archiveType(entry.name)) {
      actions.push({ label: 'Estrai', run: () => void mutate(path, { method: 'POST', body: JSON.stringify({ action: 'extract' }) }) })
    }
    if (entry && path) {
      actions.push({ label: 'Elimina', run: () => remove(path, entry.kind === 'directory') })
    }
    return actions
  }

  return (
    <div className={`files explorer ${selected ? 'with-preview' : ''}`}>
      <FolderTree key={root} root={root} folder={folder} onRootChange={selectRoot} rootDisabled={busy} onNavigate={navigate} revision={refresh} active={active}
        onContext={(event, path, name) => context(event, path,
          path ? { name, kind: 'directory', modified: 0, size: 0 } : undefined)}
        onDropFiles={dropFiles} />
      <section className="explorer-center" aria-label="Contenuto della cartella">
        <ExplorerToolbar root={root} folder={folder} busy={busy || loading}
          selected={selected && { path: selectedPath, directory: selected.kind === 'directory' }}
          filter={filter} view={view} sort={sort} descending={descending}
          onNavigate={navigate} onFilter={setFilter}
          onView={(next) => setPreferences((current) => ({ ...current, view: next }))}
          onSort={(next) => setPreferences((current) => ({ ...current, sort: next, descending: false }))}
          onDirection={() => setPreferences((current) => ({ ...current, descending: !current.descending }))}
          onCreate={create} onUpload={() => input.current?.click()} onRefresh={() => {
            setError('')
            reload()
          }}
          onRename={() => {
            if (!selected) return
            const name = window.prompt('Nuovo nome', selected.name)
            if (name && name !== selected.name) {
              void mutate(selectedPath, { method: 'POST', body: JSON.stringify({ action: 'rename', name }) }, name)
            }
          }}
          onRemove={() => {
            if (selected) remove(selectedPath, selected.kind === 'directory')
          }}
        />
        <input ref={input} type="file" multiple hidden onChange={(event) => {
          const files = Array.from(event.currentTarget.files || [])
          event.currentTarget.value = ''
          void uploadFiles(files, folder)
        }} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className={`explorer-results ${dragging ? 'drop-active' : ''}`} aria-busy={loading || busy}
          onContextMenu={(event) => context(event, folder)}
          onDragEnter={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            dragDepth.current++
            if (!busy) setDragging(true)
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1)
            if (dragDepth.current === 0) setDragging(false)
          }}
          onDrop={(event) => dropFiles(event, folder)}>
          {(loading || busy) && <p className="muted" role="status">{busy ? 'Operazione in corso…' : 'Caricamento…'}</p>}
          {!loading && !visible.length && !error && <p className="muted">{filter ? 'Nessun risultato.' : 'La cartella è vuota.'}</p>}
          {!loading && visible.length > 0 && <FileListing root={root} entries={visible} folder={folder} view={view} selected={selectedName}
            sort={sort} descending={descending}
            onSort={(next) => setPreferences((current) => ({
              ...current, sort: next, descending: current.sort === next && !current.descending,
            }))}
            onSelect={(entry) => setSelectedName(entry.name)} onOpen={open}
            onContext={(event, entry) => {
              if (!busy) setSelectedName(entry.name)
              context(event, joinPath(folder, entry.name), entry)
            }}
            onDropFiles={(event, entry) => dropFiles(event, entry.kind === 'directory' ? joinPath(folder, entry.name) : folder)} />}
        </div>
        <footer className="explorer-status">{visible.length === entries.length ? entries.length : `${visible.length} di ${entries.length}`} elementi
          {clipboard && <span> · {clipboard.move ? 'Tagliato' : 'Copiato'}: {fileRootLabels[clipboard.root]}/{clipboard.path}</span>}
        </footer>
      </section>
      {active && menu && <ExplorerMenu x={menu.x} y={menu.y} actions={menuActions(menu)} close={closeMenu} />}
      {selected && <FilePreview key={`${root}:${selectedPath}`} root={root} entry={selected} path={selectedPath} revision={refresh} active={active}
        onClose={() => setSelectedName('')} onEdit={() => onEdit({ root, path: selectedPath })} />}
    </div>
  )
}
