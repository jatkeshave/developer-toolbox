import QRCode from 'qrcode'

export async function generateQrSvg(text: string): Promise<string> {
  if (text.length === 0) {
    throw new Error('Cannot generate a QR code for empty text')
  }
  return QRCode.toString(text, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2
  })
}
