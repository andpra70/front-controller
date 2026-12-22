import { useState } from 'react'
import { mediaType, type FileEntry, type FileRoot } from '../model'
import { useFileUrl } from './useFileUrl'
import FileIcon from './FileIcon'

export default function EntryThumbnail({ root, entry, path }: { root: FileRoot; entry: FileEntry; path: string }) {
  const [failed, setFailed] = useState(false)
  const image = entry.kind === 'file' && mediaType(entry.name)?.[0] === 'image'
  const url = useFileUrl(path, root, 'preview', image && !failed)
  if (url && !failed) {
    return <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
  }
  return <FileIcon name={entry.name} directory={entry.kind === 'directory'} />
}
