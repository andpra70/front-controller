import { useEffect, useState, type DragEvent, type MouseEvent } from 'react'
import { joinPath, type FileEntry, type FileRoot } from '../model'
import { fileRequest } from './api'
import FileIcon from './FileIcon'

export interface TreeProps {
  root: FileRoot
  folder: string
  onNavigate: (path: string) => void
  revision: number
  active: boolean
  onContext: (event: MouseEvent, path: string, name: string) => void
  onDropFiles: (event: DragEvent, path: string) => void
}

interface NodeProps extends TreeProps {
  path: string
  name: string
}

export default function FolderNode({ root, path, name, folder, onNavigate, revision, active, onContext, onDropFiles }: NodeProps) {
  const selected = path === folder
  const ancestor = !path || folder.startsWith(path + '/')
  const [expanded, setExpanded] = useState(!path)
  const [children, setChildren] = useState<FileEntry[]>([])
  const [error, setError] = useState('')
  const open = expanded || !path

  useEffect(() => {
    if (path && (ancestor || selected)) setExpanded(true)
  }, [path, folder, ancestor, selected])

  useEffect(() => {
    if (!active || !open) return
    const controller = new AbortController()
    setError('')
    fileRequest(path, { signal: controller.signal }, 'files', false, root).then((response) => response.json())
      .then((entries: FileEntry[]) => setChildren(entries.filter((entry) => entry.kind === 'directory')))
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setChildren([])
          setError(failure.message)
        }
      })
    return () => controller.abort()
  }, [path, active, open, revision, root])

  return (
    <li>
      <div className={`tree-row ${selected ? 'selected' : ''}`}
        onContextMenu={(event) => onContext(event, path, name)}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault()
        }}
        onDrop={(event) => onDropFiles(event, path)}>
        {path ? <button className="tree-toggle" aria-label={`Espandi o comprimi ${name}`}
          aria-expanded={open} onClick={() => setExpanded(!expanded)}>
          {open ? '▾' : '▸'}
        </button> : <span className="tree-toggle" aria-hidden="true">▾</span>}
        <button className="tree-label" title={name} aria-current={selected ? 'location' : undefined}
          onClick={() => {
            if (path) setExpanded(true)
            onNavigate(path)
          }}>
          <FileIcon name={name} directory /><span>{name}</span>
        </button>
      </div>
      {open && error && <small className="tree-error">{error}</small>}
      {open && children.length > 0 && <ul>
        {children.map((child) => (
          <FolderNode key={child.name} root={root} path={joinPath(path, child.name)} name={child.name}
            folder={folder} onNavigate={onNavigate} revision={revision} active={active} onContext={onContext} onDropFiles={onDropFiles} />
        ))}
      </ul>}
    </li>
  )
}

