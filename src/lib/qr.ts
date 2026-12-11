import qrcode from 'qrcode-generator'

/** A QR code as inline SVG, so it prints sharply at any size. */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#14402F"')
}

/** Where a printed paper's code leads: a public page that says whether the paper is genuine. */
export const verifyUrl = (kind: 'c' | 'r' | 'f' | 'o' | 's' | 'k', id: string) => `https://sirajumrah.com/v/${kind}/${id}`
