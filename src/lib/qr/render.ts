import QRCode from 'qrcode';
import jsQR from 'jsqr';

export const qrDataUrl = (text: string): Promise<string> =>
  QRCode.toDataURL(text, { errorCorrectionLevel: 'L', margin: 2, width: 720 });

export const scanImage = (d: ImageData): string | null => jsQR(d.data, d.width, d.height)?.data ?? null;
