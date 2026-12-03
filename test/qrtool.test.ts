import { describe, it, expect } from 'vitest';
import { normaliseUrl, scanRisk } from '../src/app/QrTool';

describe('qr generator link', () => {
  it('adds https and keeps real web links', () => {
    expect(normaliseUrl('ourwedding.com/rsvp')).toBe('https://ourwedding.com/rsvp');
    expect(normaliseUrl('  http://example.org  ')).toBe('http://example.org/');
    expect(normaliseUrl('https://open.spotify.com/playlist/abc?si=1')).toBe('https://open.spotify.com/playlist/abc?si=1');
  });
  it('refuses scripts, data, mail and nonsense', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,hi', 'mailto:a@b.com', 'ftp://x.com', '', '   ', 'not a link', 'localhost'])
      expect(normaliseUrl(bad), bad).toBeNull();
  });
});

describe('qr generator scan warning', () => {
  it('passes dark dots on light backgrounds', () => {
    expect(scanRisk('#000000', '#ffffff')).toBe(false);
    expect(scanRisk('#2c2c26', '#f7f0dc')).toBe(false);
  });
  it('warns on light dots, inverted codes and close colors', () => {
    expect(scanRisk('#ffffff', '#000000')).toBe(true);
    expect(scanRisk('#bbbbbb', '#ffffff')).toBe(true);
    expect(scanRisk('#ff0000', '#ff3333')).toBe(true);
  });
  it('every preset scans', () => {
    for (const [fg, bg] of [['#000000', '#ffffff'], ['#4f5a43', '#f3f4ee'], ['#7a3b46', '#fbf1f1'], ['#1f2a44', '#f7f0dc'], ['#5a4a2f', '#fbf7ee']]) expect(scanRisk(fg, bg), fg).toBe(false);
  });
});
