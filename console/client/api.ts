import { joinPath, type FileEntry, type FileRoot } from '../model'
import { opfsRequest } from './opfs'

const base = new URL('./api/', document.baseURI)

export function apiUrl(route: string, path?: string, root: FileRoot = 'data') {
  const url = new URL(route, base)
  if (path !== undefined) url.searchParams.set('path', path)
  if (root !== 'data') url.searchParams.set('root', root)
  return url
}

export async function fileRequest(
  path: string, options: RequestInit = {}, route = 'files', recursive = false, root: FileRoot = 'data',
) {
  if (root === 'opfs') return opfsRequest(path, options, route, recursive)
  const url = apiUrl(route, path, root)
  if (recursive) url.searchParams.set('recursive', '1')
  const response = await fetch(url, options)
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('front-console:unauthorized'))
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Operazione non riuscita (${response.status})`)
  }
  return response
}

export async function copyBetweenRoots(
  sourceRoot: FileRoot, sourcePath: string, entry: Pick<FileEntry, 'name' | 'kind'>,
  destinationRoot: FileRoot, destinationFolder: string,
) {
  const destinationPath = joinPath(destinationFolder, entry.name)
  if (entry.kind === 'file') {
    const response = await fileRequest(sourcePath, undefined, 'download', false, sourceRoot)
    if (Number(response.headers.get('Content-Length')) > 100 * 1024 * 1024) {
      await response.body?.cancel()
      throw new Error('Il file supera il limite di 100 MiB.')
    }
    await fileRequest(destinationPath, { method: 'PUT', body: await response.blob() }, 'files', false, destinationRoot)
    return
  }
  await fileRequest(destinationFolder, {
    method: 'POST', body: JSON.stringify({ action: 'mkdir', name: entry.name }),
  }, 'files', false, destinationRoot)
  try {
    const entries: FileEntry[] = await fileRequest(sourcePath, undefined, 'files', false, sourceRoot)
      .then((response) => response.json())
    for (const child of entries) {
      await copyBetweenRoots(sourceRoot, joinPath(sourcePath, child.name), child, destinationRoot, destinationPath)
    }
  } catch (error) {
    try {
      await fileRequest(destinationPath, { method: 'DELETE' }, 'files', true, destinationRoot)
    } catch {
      throw new Error(`Copia non completata. Verifica la cartella parziale “${destinationPath}”.`)
    }
    throw error
  }
}
