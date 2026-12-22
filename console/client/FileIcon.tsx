import { extension, mediaType } from '../model'

export default function FileIcon({ name, directory = false }: { name: string; directory?: boolean }) {
  const format = mediaType(name)?.[0]
  if (directory) return <span className="file-icon folder-icon" aria-hidden="true" />
  const symbol = format === 'image' ? '▧' : format === 'video' ? '▶' : format === 'audio' ? '♫'
    : format === 'pdf' ? 'PDF' : extension(name).slice(0, 4) || 'TXT'
  return <span className={`file-icon document-icon ${format || ''}`} aria-hidden="true">{symbol}</span>
}
