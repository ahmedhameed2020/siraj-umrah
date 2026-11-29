const MAX_SIDE = 2000

/** Phone cameras produce 5–12 MB photos: shrink them in the browser so the upload is quick on mobile data. */
export async function prepareImage(file: File): Promise<Blob> {
  if (file.type === 'application/pdf') return file
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el); el.onerror = () => reject(new Error('decode')); el.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('encode')
    return blob
  } finally { URL.revokeObjectURL(url) }
}
