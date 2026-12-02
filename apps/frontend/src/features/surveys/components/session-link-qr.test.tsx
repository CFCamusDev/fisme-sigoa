import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SessionLinkQr } from './SessionLinkQr';

describe('SessionLinkQr (HU-037, T-037-07)', () => {
  it('renders an accessible svg qr code for the url', () => {
    render(<SessionLinkQr url="https://sigoa.example.com/encuesta/sesion/abc" />);

    const qr = screen.getByRole('img', { name: 'Código QR del enlace de la encuesta' });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    expect(qr.querySelectorAll('path').length).toBeGreaterThan(0);
    expect(qr.getAttribute('width')).toBe('256');
  });

  it('draws a different code for a different url and honors the size', () => {
    const { rerender } = render(<SessionLinkQr url="https://sigoa.example.com/a" size={128} />);
    const first = screen.getByRole('img').innerHTML;
    expect(screen.getByRole('img').getAttribute('width')).toBe('128');

    rerender(<SessionLinkQr url="https://sigoa.example.com/b" size={128} />);

    expect(screen.getByRole('img').innerHTML).not.toBe(first);
  });

  it('uses theme colors instead of fixed ones', () => {
    render(<SessionLinkQr url="https://sigoa.example.com/encuesta/sesion/abc" />);

    const html = screen.getByRole('img').outerHTML;
    expect(html).toContain('currentColor');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
