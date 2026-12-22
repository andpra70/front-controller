import { MAX_EDIT_BYTES, mediaType, type FileEntry } from '../model'

type Directory = FileSystemDirectoryHandle
type Entry = FileSystemFileHandle | FileSystemDirectoryHandle
const fileLimit = 100 * 1024 * 1024

function parts(path: string) {
  if (!path) return []
  const names = path.split('/')
  if (names.some((name) => !name || name === '.' || name === '..' || /[\\\x00]/.test(name))) {
    throw new Error('Percorso OPFS non valido.')
  }
  return names
}

async function directory(root: Directory, names: string[]) {
  for (const name of names) root = await root.getDirectoryHandle(name)
  return root
}

async function child(parent: Directory, name: string): Promise<Entry | undefined> {
  try {
    return await parent.getFileHandle(name)
  } catch (error) {
    if ((error as Error).name === 'NotFoundError') return undefined
    if ((error as Error).name !== 'TypeMismatchError') throw error
    return parent.getDirectoryHandle(name)
  }
}

async function newName(parent: Directory, name: string) {
  if (parts(name).length !== 1) throw new Error('Nome non valido.')
  if (await child(parent, name)) throw new Error('Esiste già un elemento con questo nome.')
}

async function list(parent: Directory) {
  const entries: FileEntry[] = []
  for await (const [name, handle] of parent.entries()) {
    const file = handle.kind === 'file' ? await handle.getFile() : undefined
    entries.push({ name, kind: handle.kind, size: file?.size ?? 0, modified: file?.lastModified ?? 0 })
  }
  return entries
}

async function write(handle: FileSystemFileHandle, content: FileSystemWriteChunkType) {
  const stream = await handle.createWritable()
  try {
    await stream.write(content)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => undefined)
    throw error
  }
}

async function createFile(parent: Directory, name: string, content: FileSystemWriteChunkType) {
  await newName(parent, name)
  const handle = await parent.getFileHandle(name, { create: true })
  try {
    await write(handle, content)
  } catch (error) {
    await parent.removeEntry(name).catch(() => undefined)
    throw error
  }
}

async function copyEntry(source: Entry, destination: Directory, name: string) {
  await newName(destination, name)
  if (source.kind === 'file') {
    await createFile(destination, name, await source.getFile())
    return
  }
  const folder = await destination.getDirectoryHandle(name, { create: true })
  try {
    for await (const [childName, handle] of source.entries()) {
      await copyEntry(handle, folder, childName)
    }
  } catch (error) {
    await destination.removeEntry(name, { recursive: true }).catch(() => undefined)
    throw error
  }
}

async function version(bytes: BufferSource) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

async function readDocument(file: File) {
  if (mediaType(file.name) || file.size > MAX_EDIT_BYTES) throw new Error('Il file non è modificabile come testo UTF-8 fino a 1 MiB.')
  const bytes = await file.arrayBuffer()
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (/[\x00-\x08\x0e-\x1f]/.test(content)) throw new Error()
  } catch {
    throw new Error('Il file non contiene testo UTF-8 modificabile.')
  }
  return { content, version: await version(bytes) }
}

async function localRequest(root: Directory, path: string, options: RequestInit, route: string, recursive: boolean) {
  options.signal?.throwIfAborted()
  const names = parts(path)
  const method = options.method || 'GET'
  const name = names.at(-1) || ''
  const parent = await directory(root, names.slice(0, -1))
  const done = () => new Response(null, { status: 204 })

  if (route === 'document') {
    if (method === 'GET') return Response.json(await readDocument(await (await parent.getFileHandle(name)).getFile()))
    const input = JSON.parse(String(options.body))
    const bytes = new TextEncoder().encode(input.content)
    if (mediaType(name) || bytes.length > MAX_EDIT_BYTES || /[\x00-\x08\x0e-\x1f]/.test(input.content)) {
      throw new Error('Il contenuto deve essere testo UTF-8 fino a 1 MiB.')
    }
    if (input.version === null) await createFile(parent, name, bytes)
    else {
      const handle = await parent.getFileHandle(name)
      const current = await readDocument(await handle.getFile())
      if (current.version !== input.version) throw new Error('Il file è cambiato. Ricaricalo prima di salvare.')
      await write(handle, bytes)
    }
    return Response.json({ content: input.content, version: await version(bytes) })
  }
  if (route === 'download' || route === 'preview') {
    const file = await (await parent.getFileHandle(name)).getFile()
    const mime = route === 'preview' ? mediaType(file.name)?.[1] : 'application/octet-stream'
    if (!mime) throw new Error('Anteprima non disponibile.')
    if (mime === 'application/pdf' && await file.slice(0, 5).text() !== '%PDF-') {
      throw new Error('PDF non valido.')
    }
    return new Response(file, { headers: { 'Content-Type': mime } })
  }
  if (method === 'GET') return Response.json(await list(await directory(root, names)))
  if (method === 'DELETE') {
    if (!name) throw new Error('La radice è protetta.')
    await parent.removeEntry(name, { recursive })
    return done()
  }
  if (method === 'PUT') {
    const body = options.body
    if (!(body instanceof Blob)) throw new Error('File OPFS non valido.')
    if (body.size > fileLimit) throw new Error('Il file supera il limite di 100 MiB.')
    await createFile(parent, name, body)
    return done()
  }

  const input = JSON.parse(String(options.body))
  if (input.action === 'mkdir') {
    const folder = await directory(root, names)
    await newName(folder, input.name)
    await folder.getDirectoryHandle(input.name, { create: true })
  } else if (input.action === 'rename') {
    const source = await child(parent, name)
    if (!source) throw new Error('Elemento non trovato.')
    await copyEntry(source, parent, input.name)
    await parent.removeEntry(name, { recursive: true })
  } else if (input.action === 'paste') {
    if (path === input.source || path.startsWith(input.source + '/')) {
      throw new Error('Impossibile incollare una cartella dentro sé stessa.')
    }
    const sourceNames = parts(input.source)
    const sourceName = sourceNames.pop()!
    const sourceFolder = await directory(root, sourceNames)
    const source = await child(sourceFolder, sourceName)
    if (!source) throw new Error('Elemento non trovato.')
    const destination = await directory(root, names)
    let target = sourceName
    if (path === sourceNames.join('/')) {
      if (input.move) return done()
      const index = source.kind === 'file' ? sourceName.lastIndexOf('.') : -1
      const stem = index > 0 ? sourceName.slice(0, index) : sourceName
      const extension = index > 0 ? sourceName.slice(index) : ''
      let copy = 0
      do {
        copy++
        target = `${stem} - copia${copy === 1 ? '' : ` ${copy}`}${extension}`
      } while (await child(destination, target))
    }
    await copyEntry(source, destination, target)
    if (input.move) await sourceFolder.removeEntry(sourceName, { recursive: true })
  } else {
    throw new Error('Operazione OPFS non disponibile.')
  }
  return done()
}

export async function opfsRequest(path: string, options: RequestInit, route: string, recursive: boolean) {
  if (!navigator.storage?.getDirectory) throw new Error('OPFS richiede un browser compatibile e un contesto sicuro.')
  const root = await navigator.storage.getDirectory()
  const operation = () => localRequest(root, path, options, route, recursive)
  if (navigator.locks && options.method && options.method !== 'GET') {
    return navigator.locks.request('front-controller-opfs', operation)
  }
  return operation()
}
