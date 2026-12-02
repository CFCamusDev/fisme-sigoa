import { QRCodeSVG } from 'qrcode.react';

export interface SessionLinkQrProps {
  readonly url: string;
  /** Rendered size in pixels (the SVG scales, so it stays sharp when projected). */
  readonly size?: number;
}

/**
 * QR code of the session link, generated in the browser (HU-037, RF-037).
 * Dark modules inherit the text color of the container and the background is transparent
 * so the container (`bg-card`) provides the contrast and the quiet zone.
 */
export function SessionLinkQr({ url, size = 256 }: SessionLinkQrProps) {
  return (
    <div className="bg-card text-card-foreground inline-block rounded-lg p-4">
      <QRCodeSVG
        value={url}
        size={size}
        level="M"
        marginSize={0}
        fgColor="currentColor"
        bgColor="transparent"
        role="img"
        aria-label="Código QR del enlace de la encuesta"
      />
    </div>
  );
}
