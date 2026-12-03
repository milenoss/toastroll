// @vitest-environment jsdom
// Free tools polish: saved settings, copy message, QR middle, card preview.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, screen, cleanup, act } from '@testing-library/react';
import { loadSaved } from '../src/app/ui';
import { centreImage, START as QR } from '../src/app/QrTool';
import { previewOf } from '../src/app/CardTool';
import { HashtagTool } from '../src/app/HashtagTool';

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe('saved tool settings', () => {
  const start = { a: 'Ana', b: 'Sam', n: 1 };
  it('keeps only fields whose type matches the default', () => {
    localStorage.setItem('k', JSON.stringify({ a: null, b: 'Kim', n: '2', extra: 1 }));
    expect(loadSaved('k', start)).toEqual({ a: 'Ana', b: 'Kim', n: 1 });
  });
  it('falls back on bad or missing data', () => {
    localStorage.setItem('k', '{not json');
    expect(loadSaved('k', start)).toEqual(start);
    localStorage.setItem('k', 'null');
    expect(loadSaved('k', start)).toEqual(start);
    expect(loadSaved('none', start)).toEqual(start);
  });
});

describe('hashtag copy message', () => {
  const clip = (impl: () => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(impl) }, configurable: true });
  const tag = () => screen.getAllByRole('listitem')[0].querySelector('button')!;
  const click = async () => { await act(async () => { fireEvent.click(tag()); }); };

  it('says Copied when the clipboard works', async () => {
    clip(() => Promise.resolve()); render(<HashtagTool />);
    await click();
    expect(tag().textContent).toMatch(/Copied$/);
  });
  it('says Selected when nothing could copy, then Copied once it works', async () => {
    clip(() => Promise.reject(new Error('no'))); document.execCommand = vi.fn(() => false);
    render(<HashtagTool />);
    await click();
    expect(tag().textContent).toMatch(/Selected$/);
    expect(screen.getByRole('status').textContent).toMatch(/Press Ctrl\+C/);
    clip(() => Promise.resolve());
    await click();
    expect(tag().textContent).toMatch(/Copied$/);
  });
  it('moves a past saved year on to next year, keeps a future one', () => {
    const now = new Date().getFullYear();
    localStorage.setItem('toastroll.hashtags', JSON.stringify({ year: String(now - 1) }));
    render(<HashtagTool />);
    expect((screen.getByLabelText(/Year/) as HTMLInputElement).value).toBe(String(now + 1));
    cleanup();
    localStorage.setItem('toastroll.hashtags', JSON.stringify({ year: String(now + 2) }));
    render(<HashtagTool />);
    expect((screen.getByLabelText(/Year/) as HTMLInputElement).value).toBe(String(now + 2));
  });
});

describe('qr middle', () => {
  it('shows the initials when Logo is picked but no logo is loaded', () => {
    const img = centreImage({ ...QR, centre: 'logo' }, '')!;
    expect(decodeURIComponent(img)).toContain('T&amp;K');
    expect(centreImage({ ...QR, centre: 'logo' }, 'data:image/png;base64,x')).toBe('data:image/png;base64,x');
  });
});

describe('card preview picks what may not fit', () => {
  it('first table when all are numbers, else the longest (earlier on a tie)', () => {
    expect(previewOf(['1', '2', '10'], []).table).toBe('1');
    expect(previewOf([], []).table).toBe('1');
    expect(previewOf(['1', 'Lavender Fields', 'Rosemary Hill'], []).table).toBe('Lavender Fields');
    expect(previewOf(['Oak', 'Fern Hall', 'Rose Hall'], []).table).toBe('Fern Hall');
  });
  it('two longest guests; blanks when there are fewer', () => {
    expect(previewOf([], []).guests).toEqual(['', '']);
    expect(previewOf([], ['Al']).guests).toEqual(['Al', '']);
    expect(previewOf([], ['Al', 'Alexandra Smith', 'Bo', 'Christopher']).guests).toEqual(['Alexandra Smith', 'Christopher']);
  });
});
