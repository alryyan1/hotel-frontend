import { toast } from 'sonner'

/** Saves a blob response as a file. */
export function saveBlob(data: BlobPart, filename: string, type: string) {
  const url = window.URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
}

/** Opens a PDF blob in a new tab. */
export function openPdfBlob(data: BlobPart) {
  const url = window.URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
  const win = window.open(url, '_blank')
  if (!win) {
    toast.error('يرجى السماح بالنوافذ المنبثقة لعرض PDF')
    window.URL.revokeObjectURL(url)
    return
  }
  win.addEventListener('load', () => setTimeout(() => window.URL.revokeObjectURL(url), 1000))
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
