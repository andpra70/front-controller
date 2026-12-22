import { useState } from 'react'
import type { FileRoot } from '../model'
import { apiUrl, fileRequest } from './api'

export default function FileDownload({ root, path }: { root: FileRoot; path: string }) {
  const [error, setError] = useState('')
  if (root !== 'opfs') return <a className="tool-button" href={apiUrl('download', path, root).href} download>Scarica</a>

  async function download() {
    setError('')
    try {
      const file = await fileRequest(path, undefined, 'download', false, root).then((response) => response.blob())
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = path.split('/').at(-1) || 'file'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) {
      setError((failure as Error).message)
    }
  }
  return <>
    <button onClick={download}>Scarica</button>
    {error && <span role="alert">{error}</span>}
  </>
}
