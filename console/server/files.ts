import { accessSync, chmodSync, linkSync, constants, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { cp, link, open, unlink } from 'node:fs/promises'
import { basename, dirname, extname, join, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createHash } from 'node:crypto'
import { archiveType, MAX_EDIT_BYTES, mediaType, type FileEntry } from '../model'

const temporaryPrefix = '.front-console-upload-'

class FileError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

function validName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..'
    && !/[\/\x00]/.test(name) && !name.startsWith(temporaryPrefix)
}

function inspect(path: string) {
  const stat = lstatSync(path)
  if (!stat.isDirectory() && !stat.isFile()) {
    throw new FileError(403, 'Elemento non accessibile.')
  }
  return stat
}

// Public documents are served by a separate Nginx user. Add only the read
// and directory traversal bits needed to serve them, preserving write modes.
function makePublicReadable(path: string) {
  const stat = inspect(path)
  const required = stat.isDirectory() ? 0o555 : 0o444
  if ((stat.mode & required) !== required) chmodSync(path, (stat.mode & 0o7777) | required)
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if ((entry.isFile() || entry.isDirectory()) && !entry.name.startsWith(temporaryPrefix)) {
        makePublicReadable(join(path, entry.name))
      }
    }
  }
}

function resolvePath(root: string, value: string, allowNew = false) {
  if (!value) return root
  const parts = value.split('/')
  let path = root
  for (const [index, part] of parts.entries()) {
    if (!validName(part)) throw new FileError(400, 'Percorso non valido.')
    path = join(path, part)
    if (!allowNew || index < parts.length - 1) inspect(path)
  }
  return path
}

function checkNew(path: string) {
  const existing = lstatSync(path, { throwIfNoEntry: false })
  if (existing) throw new FileError(409, 'Esiste già un elemento con questo nome.')
}

function list(path: string) {
  const items: FileEntry[] = []
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (!validName(entry.name) || (!entry.isDirectory() && !entry.isFile())) continue
    const stat = lstatSync(join(path, entry.name), { throwIfNoEntry: false })
    if (!stat || (!stat.isDirectory() && !stat.isFile())) continue
    items.push({ name: entry.name, kind: stat.isDirectory() ? 'directory' : 'file', size: stat.size, modified: stat.mtimeMs })
  }
  return items.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'it'))
}

async function upload(request: Request, path: string, publicFiles: boolean) {
  checkNew(path)
  const temp = join(dirname(path), temporaryPrefix + crypto.randomUUID())
  const file = await open(temp, 'wx', 0o666)
  try {
    const destination = file.createWriteStream()
    if (request.body) await pipeline(Readable.fromWeb(request.body), destination)
    else await pipeline(Readable.from([]), destination)
    if (publicFiles) makePublicReadable(temp)
    // Publish the completed upload without overwriting an existing file.
    await link(temp, path)
  } finally {
    await file.close()
    await unlink(temp)
  }
}

async function download(path: string, inline = false) {
  const format = inline ? mediaType(path) : undefined
  if (inline && !format) throw new FileError(415, 'Anteprima non disponibile.')
  if (!inspect(path).isFile()) throw new FileError(400, 'Seleziona un file.')
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const stat = await file.stat()
  if (!stat.isFile()) {
    await file.close()
    throw new FileError(400, 'Seleziona un file.')
  }
  if (format?.[0] === 'pdf') {
    const header = Buffer.alloc(5)
    const { bytesRead } = await file.read(header, 0, 5, 0)
    if (bytesRead !== 5 || header.toString() !== '%PDF-') {
      await file.close()
      throw new FileError(415, 'PDF non valido.')
    }
  }
  const name = encodeURIComponent(basename(path)).replace(/['()*]/g, (char) => '%' + char.charCodeAt(0).toString(16))
  return new Response(Readable.toWeb(file.createReadStream()), {
    headers: {
      'Content-Type': format?.[1] || 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
      'Content-Length': String(stat.size),
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
}

function readText(path: string) {
  const stat = inspect(path)
  if (!stat.isFile() || mediaType(path)) throw new FileError(415, 'Il file non è modificabile come testo.')
  if (stat.size > MAX_EDIT_BYTES) throw new FileError(413, 'Il file supera il limite di 1 MiB per i file di testo.')
  const bytes = readFileSync(path, { flag: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK })
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (/[\x00-\x08\x0e-\x1f]/.test(content)) throw new Error()
  } catch {
    throw new FileError(415, 'Il file non contiene testo UTF-8 modificabile.')
  }
  return { content, version: createHash('sha256').update(bytes).digest('hex') }
}

async function editText(request: Request, root: string, value: string, publicFiles: boolean) {
  if (!value) throw new FileError(400, 'Indica il nome del file.')
  if (request.method === 'GET') {
    return Response.json(readText(resolvePath(root, value)), { headers: { 'Cache-Control': 'no-store' } })
  }
  if (request.method !== 'PUT') return new Response(null, { status: 405 })
  const input = await request.json().catch(() => null)
  if (typeof input?.content !== 'string' || (input.version !== null && typeof input.version !== 'string')) {
    throw new FileError(400, 'Contenuto o versione non validi.')
  }

  const bytes = Buffer.from(input.content, 'utf8')
  if (bytes.length > MAX_EDIT_BYTES) throw new FileError(413, 'Il testo supera il limite di 1 MiB.')
  const create = input.version === null
  const path = resolvePath(root, value, create)
  if (mediaType(path) || /[\x00-\x08\x0e-\x1f]/.test(input.content)) {
    throw new FileError(415, 'Il file non è modificabile come testo.')
  }
  if (create) checkNew(path)
  else if (readText(path).version !== input.version) {
    throw new FileError(409, 'Il file è cambiato sul disco. Riaprilo per leggere la versione aggiornata.')
  }

  const mode = create ? 0o666 : inspect(path).mode & 0o777
  // Check write access to the existing file before replacing it atomically.
  if (!create) accessSync(path, constants.W_OK)
  const temp = join(dirname(path), temporaryPrefix + crypto.randomUUID())
  writeFileSync(temp, bytes, { flag: 'wx', mode })
  try {
    if (!create) chmodSync(temp, publicFiles ? mode | 0o444 : mode)
    else if (publicFiles) makePublicReadable(temp)
    if (create) {
      linkSync(temp, path)
      unlinkSync(temp)
    } else {
      renameSync(temp, path)
    }
  } catch (error) {
    unlinkSync(temp)
    throw error
  }
  return Response.json({ content: input.content, version: createHash('sha256').update(bytes).digest('hex') })
}

async function paste(root: string, folder: string, sourcePath: unknown, move: boolean, publicFiles: boolean) {
  if (typeof sourcePath !== 'string' || !sourcePath) throw new FileError(400, 'Origine non valida.')
  const source = resolvePath(root, sourcePath)
  if (folder === source || folder.startsWith(source + sep)) {
    throw new FileError(400, 'Impossibile incollare una cartella dentro sé stessa.')
  }
  let destination = join(folder, basename(source))
  if (source === destination && move) {
    if (publicFiles) makePublicReadable(source)
    return
  }
  const sourceInfo = inspect(source)
  if (source === destination) {
    const suffix = sourceInfo.isFile() ? extname(source) : ''
    const stem = basename(source, suffix)
    let index = 1
    do {
      destination = join(folder, `${stem} - copia${index === 1 ? '' : ` ${index}`}${suffix}`)
      index++
    } while (lstatSync(destination, { throwIfNoEntry: false }))
  }
  checkNew(destination)
  if (move) {
    if (publicFiles) makePublicReadable(source)
    renameSync(source, destination)
    return
  }

  const staging = mkdtempSync(join(folder, temporaryPrefix))
  const copy = join(staging, 'item')
  try {
    await cp(source, copy, {
      recursive: sourceInfo.isDirectory(),
      force: false,
      errorOnExist: true,
      filter(path) {
        inspect(path)
        return !basename(path).startsWith(temporaryPrefix)
      },
    })
    checkNew(destination)
    if (publicFiles) makePublicReadable(copy)
    renameSync(copy, destination)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

async function extract(path: string, publicFiles: boolean) {
  const name = basename(path)
  const kind = archiveType(name)
  if (!kind || !inspect(path).isFile()) throw new FileError(415, 'Seleziona un archivio ZIP o TGZ.')
  const folder = dirname(path)
  const destination = join(folder, (name.replace(/\.(zip|tgz|tar\.gz)$/i, '') || 'Archivio') + ' - estratto')
  checkNew(destination)
  const staging = mkdtempSync(join(folder, temporaryPrefix))
  try {
    const python = Bun.which('python3')
    if (!python) throw new FileError(503, 'Python 3 è necessario per estrarre gli archivi.')
    const process = Bun.spawn([python, '-I', join(import.meta.dir, 'extract.py'), path, kind, staging], {
      stdout: 'ignore',
      stderr: 'pipe',
    })
    const [exit, message] = await Promise.all([process.exited, new Response(process.stderr).text()])
    if (exit !== 0) throw new FileError(422, message.trim() || 'Estrazione non riuscita.')
    checkNew(destination)
    if (publicFiles) makePublicReadable(staging)
    else chmodSync(staging, 0o750)
    renameSync(staging, destination)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

const errors: Record<string, [number, string]> = {
  EACCES: [403, 'Permessi insufficienti.'],
  EPERM: [403, 'Permessi insufficienti.'],
  EROFS: [403, 'Il filesystem è in sola lettura.'],
  ENOENT: [404, 'Elemento non trovato.'],
  ENOTDIR: [404, 'Cartella non trovata.'],
  EEXIST: [409, 'Esiste già un elemento con questo nome.'],
  ENOTEMPTY: [409, 'La cartella non è vuota.'],
  ENAMETOOLONG: [400, 'Il nome è troppo lungo.'],
  ENOSPC: [507, 'Spazio su disco insufficiente.'],
}

export async function files(request: Request, root: string, operation: string, value: string, publicFiles = false) {
  try {
    if (operation === 'document') return await editText(request, root, value, publicFiles)
    if ((operation === 'download' || operation === 'preview') && request.method === 'GET') {
      return await download(resolvePath(root, value), operation === 'preview')
    }
    if (operation !== 'files') return new Response(null, { status: 405 })

    const path = resolvePath(root, value, request.method === 'PUT')
    switch (request.method) {
      case 'GET':
        return Response.json(list(path), { headers: { 'Cache-Control': 'no-store' } })
      case 'PUT':
        if (!value) throw new FileError(400, 'Indica il nome del file.')
        await upload(request, path, publicFiles)
        break
      case 'DELETE':
        if (!value) throw new FileError(400, 'La cartella data è protetta.')
        if (inspect(path).isDirectory()) {
          if (new URL(request.url).searchParams.get('recursive') === '1') rmSync(path, { recursive: true })
          else rmdirSync(path)
        } else unlinkSync(path)
        break
      case 'POST': {
        const input = await request.json().catch(() => null)
        if (input?.action === 'paste' && typeof input.move === 'boolean') {
          await paste(root, path, input.source, input.move, publicFiles)
          break
        }
        if (input?.action === 'extract' && value) {
          await extract(path, publicFiles)
          break
        }
        if (!validName(input?.name)) throw new FileError(400, 'Nome non valido.')
        if (input.action === 'mkdir') {
          const folder = join(path, input.name)
          mkdirSync(folder)
          if (publicFiles) makePublicReadable(folder)
        } else if (input.action === 'rename' && value) {
          const destination = join(dirname(path), input.name)
          checkNew(destination)
          if (publicFiles) makePublicReadable(path)
          renameSync(path, destination)
        } else {
          throw new FileError(400, 'Operazione non valida.')
        }
        break
      }
      default:
        return new Response(null, { status: 405 })
    }
    return new Response(null, { status: 204 })
  } catch (error) {
    const [status, message] = error instanceof FileError
      ? [error.status, error.message]
      : errors[(error as NodeJS.ErrnoException).code ?? ''] ?? [500, 'Operazione non riuscita.']
    return Response.json({ error: message }, { status })
  }
}
