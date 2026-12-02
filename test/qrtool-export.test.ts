// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
// jsdom never loads images, so a centre image would hang qr-code-styling; those run in the browser QA instead.
import { designSvg, START } from '../src/app/QrTool';

describe('qr generator export', () => {
  it('a framed design carries the names, caption, link and the code', async () => {
    const d = await designSvg({ ...START, centre: 'none', names: 'Ana & Sam', caption: 'Scan to RSVP' }, 'https://ourwedding.com/rsvp', '');
    expect(d.svg).toContain('Ana &amp; Sam');
    expect(d.svg).toContain('SCAN TO RSVP');
    expect(d.svg).toContain('ourwedding.com/rsvp');
    expect(d.svg.match(/<svg/g)!.length).toBe(2); // the card wraps the code
    expect(d.h).toBeGreaterThan(d.w);
  });
  it('without a frame it is just the square code', async () => {
    const d = await designSvg({ ...START, frame: false, centre: 'none' }, 'https://ourwedding.com', '');
    expect(d.w).toBe(d.h);
    expect(d.svg).not.toContain('x="X"');
    expect(d.svg).not.toContain('SCAN');
  });
  it('escapes names so a design can never inject markup', async () => {
    const d = await designSvg({ ...START, centre: 'none', names: '<script>x</script>' }, 'https://a.com', '');
    expect(d.svg).not.toContain('<script>');
  });
});
