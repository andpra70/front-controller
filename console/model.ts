export type Tab = 'terminal' | 'files' | 'editor'

export interface FileEntry {
  name: string
  kind: 'directory' | 'file'
  size: number
  modified: number
}

export type TerminalRequest =
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number }

export type TerminalResponse =
  | { type: 'output' | 'error'; data: string }
  | { type: 'exit'; code: number }

export type FileView = 'details' | 'list' | 'grid'
export type SortField = 'name' | 'size' | 'modified' | 'kind'
export type PreviewKind = 'image' | 'pdf' | 'audio' | 'video' | 'text'

export interface TextDocument {
  content: string
  version: string
}

export const MAX_EDIT_BYTES = 1024 * 1024

const mediaTypes: Record<string, [PreviewKind, string]> = {
  png: ['image', 'image/png'], jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'],
  gif: ['image', 'image/gif'], webp: ['image', 'image/webp'], avif: ['image', 'image/avif'],
  bmp: ['image', 'image/bmp'], ico: ['image', 'image/x-icon'],
  pdf: ['pdf', 'application/pdf'],
  mp3: ['audio', 'audio/mpeg'], wav: ['audio', 'audio/wav'], ogg: ['audio', 'audio/ogg'],
  flac: ['audio', 'audio/flac'], mp4: ['video', 'video/mp4'], webm: ['video', 'video/webm'],
}

export function extension(name: string) {
  return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
}

export function mediaType(name: string) {
  return Object.hasOwn(mediaTypes, extension(name)) ? mediaTypes[extension(name)] : undefined
}

export function joinPath(folder: string, name: string) {
  return folder ? `${folder}/${name}` : name
}

export interface EditorTarget {
  root: FileRoot
  path: string
  create?: boolean
}

export function archiveType(name: string) {
  const lower = name.toLowerCase()
  if (lower.endsWith('.zip')) return 'zip'
  if (lower.endsWith('.tgz') || lower.endsWith('.tar.gz')) return 'tgz'
}

export interface ExplorerContext {
  x: number
  y: number
  path: string
  entry?: FileEntry
}

export interface FileClipboard {
  root: FileRoot
  kind: FileEntry['kind']
  path: string
  move: boolean
}

export type FileRoot = 'data' | 'public' | 'opfs'

export const fileRootLabels: Record<FileRoot, string> = {
  data: 'data',
  public: 'public-files',
  opfs: 'OPFS locale',
}

