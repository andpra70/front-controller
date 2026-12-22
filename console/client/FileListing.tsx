import type { DragEvent, MouseEvent } from 'react'
import { extension, joinPath, type FileEntry, type FileRoot, type FileView, type SortField } from '../model'
import EntryThumbnail from './EntryThumbnail'
import FileIcon from './FileIcon'

const number = new Intl.NumberFormat('it')
const date = new Intl.DateTimeFormat('it', { dateStyle: 'short', timeStyle: 'short' })
const columns: { key: SortField; title: string }[] = [
  { key: 'name', title: 'Nome' },
  { key: 'kind', title: 'Tipo' },
  { key: 'size', title: 'Dimensione' },
  { key: 'modified', title: 'Modificato' },
]

export default function FileListing({ root, entries, folder, view, selected, sort, descending, onSort, onSelect, onOpen, onContext, onDropFiles }: {
  root: FileRoot
  entries: FileEntry[]
  folder: string
  view: FileView
  selected?: string
  sort: SortField
  descending: boolean
  onSort: (field: SortField) => void
  onSelect: (entry: FileEntry) => void
  onOpen: (entry: FileEntry) => void
  onContext: (event: MouseEvent, entry: FileEntry) => void
  onDropFiles: (event: DragEvent, entry: FileEntry) => void
}) {
  function nameButton(entry: FileEntry) {
    return <button className="entry-name" aria-pressed={selected === entry.name} title={entry.name}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(entry)
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onOpen(entry)
      }}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          const { left, bottom } = event.currentTarget.getBoundingClientRect()
          event.currentTarget.dispatchEvent(new globalThis.MouseEvent('contextmenu', {
            bubbles: true, cancelable: true, clientX: left, clientY: bottom,
          }))
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          onOpen(entry)
        }
      }}>
      {view === 'grid' ? <EntryThumbnail root={root} key={joinPath(folder, entry.name)} entry={entry} path={joinPath(folder, entry.name)} />
        : <FileIcon name={entry.name} directory={entry.kind === 'directory'} />}
      <span>{entry.name}</span>
    </button>
  }

  if (view !== 'details') {
    return <ul className={`explorer-items ${view}`}>
      {entries.map((entry) => <li key={entry.name} className={selected === entry.name ? 'selected' : ''}
        onContextMenu={(event) => onContext(event, entry)} onDrop={(event) => onDropFiles(event, entry)}>
        {nameButton(entry)}
      </li>)}
    </ul>
  }

  return <table className="explorer-table">
    <thead><tr>{columns.map(({ key, title }) => (
      <th key={key} scope="col" aria-sort={sort === key ? (descending ? 'descending' : 'ascending') : undefined}>
        <button onClick={() => onSort(key)}>{title}{sort === key && (descending ? ' ▾' : ' ▴')}</button>
      </th>
    ))}</tr></thead>
    <tbody>{entries.map((entry) => (
      <tr key={entry.name} className={selected === entry.name ? 'selected' : ''}
        onClick={() => onSelect(entry)} onDoubleClick={() => onOpen(entry)}
        onContextMenu={(event) => onContext(event, entry)} onDrop={(event) => onDropFiles(event, entry)}>
        <td>{nameButton(entry)}</td>
        <td>{entry.kind === 'directory' ? 'Cartella' : extension(entry.name).toUpperCase() || 'File'}</td>
        <td>{entry.kind === 'directory' ? '—' : `${number.format(entry.size)} B`}</td>
        <td>{entry.modified ? date.format(entry.modified) : '—'}</td>
      </tr>
    ))}</tbody>
  </table>
}
