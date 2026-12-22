import { fileRootLabels, type FileRoot, type FileView, type SortField } from '../model'
import FileDownload from './FileDownload'

export default function ExplorerToolbar({ root, folder, busy, selected, filter, view, sort, descending, onNavigate,
  onFilter, onView, onSort, onDirection, onCreate, onUpload, onRefresh, onRename, onRemove }: {
  root: FileRoot
  folder: string
  busy: boolean
  selected?: { path: string; directory: boolean }
  filter: string
  view: FileView
  sort: SortField
  descending: boolean
  onNavigate: (path: string) => void
  onFilter: (filter: string) => void
  onView: (view: FileView) => void
  onSort: (field: SortField) => void
  onDirection: () => void
  onCreate: (directory: boolean) => void
  onUpload: () => void
  onRefresh: () => void
  onRename: () => void
  onRemove: () => void
}) {
  const parts = folder ? folder.split('/') : []
  return <>
    <div className="explorer-bar">
      <button onClick={() => onNavigate(parts.slice(0, -1).join('/'))} disabled={busy || !folder}
        aria-label="Cartella superiore" title="Cartella superiore">↑</button>
      <nav className="breadcrumbs" aria-label="Percorso della cartella">
        <button disabled={busy || !folder} onClick={() => onNavigate('')}>{fileRootLabels[root]}</button>
        {parts.map((part, index) => <button key={index} disabled={busy || index === parts.length - 1}
          onClick={() => onNavigate(parts.slice(0, index + 1).join('/'))}>{part}</button>)}
      </nav>
      <label className="explorer-search">
        <span aria-hidden="true">⌕</span>
        <input type="search" aria-label="Filtra file" placeholder="Filtra file" value={filter}
          onChange={(event) => onFilter(event.target.value)} />
      </label>
    </div>
    <div className="explorer-bar commands">
      <div className="actions">
        <button disabled={busy} onClick={() => onCreate(true)}>＋ Cartella</button>
        <button disabled={busy} onClick={() => onCreate(false)}>＋ File</button>
        <button disabled={busy} onClick={onUpload}>↑ Carica</button>
        <button disabled={busy} onClick={onRefresh} aria-label="Aggiorna" title="Aggiorna">⟳</button>
        {selected && <>
          <button disabled={busy} onClick={onRename}>Rinomina</button>
          <button disabled={busy} onClick={onRemove}>Elimina</button>
          {!selected.directory && <FileDownload root={root} path={selected.path} />}
        </>}
      </div>
      <div className="actions view-options">
        <select aria-label="Vista" value={view} onChange={(event) => onView(event.target.value as FileView)}>
          <option value="details">Dettagli</option>
          <option value="list">Elenco</option>
          <option value="grid">Griglia</option>
        </select>
        <select aria-label="Ordina per" value={sort} onChange={(event) => onSort(event.target.value as SortField)}>
          <option value="name">Nome</option><option value="kind">Tipo</option>
          <option value="size">Dimensione</option><option value="modified">Modifica</option>
        </select>
        <button onClick={onDirection} aria-label={descending ? 'Ordine decrescente' : 'Ordine crescente'}
          title="Inverti ordinamento">{descending ? '↓' : '↑'}</button>
      </div>
    </div>
  </>
}
