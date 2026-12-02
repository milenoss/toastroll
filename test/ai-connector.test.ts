import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, PAGES } from '../src/app/prerender';
import { TOOLS } from '../src/worker/mcp';
import { TOOL_DOCS } from '../src/shared/connectorTools';

const CLASS_LABEL = { read: 'Read', write: 'Write', sensitive: 'Sensitive write' } as const;

describe('connector reference', () => {
  it('doc list names and classes equal TOOLS exactly', () => {
    expect(TOOL_DOCS.map(d => [d.name, d.cls])).toEqual(TOOLS.map(t => [t.name, t.cls]));
    for (const d of TOOL_DOCS) expect(d.scope, d.name).toBe(d.cls === 'read' ? 'wedding:read' : 'wedding:write');
  });
  it('each doc lists the tool inputs exactly', () => {
    for (const t of TOOLS) {
      const doc = TOOL_DOCS.find(d => d.name === t.name)!;
      expect(doc.inputs, t.name).toEqual(Object.keys((t.inputSchema as any).properties));
      for (const k of ['output', 'side_effects', 'errors'] as const) expect(doc[k].length, `${t.name} ${k}`).toBeGreaterThan(5);
    }
  });
  it('no doc field is a bare constant name', () => {
    for (const d of TOOL_DOCS) for (const k of ['output', 'side_effects', 'errors'] as const) expect(d[k], `${d.name} ${k}`).not.toMatch(/^[A-Z_]+$/);
  });
  it('reference page lists every tool with its class', () => {
    expect(PAGES['/ai-connector']).toBeDefined();
    const html = render('/ai-connector');
    for (const t of TOOLS) {
      const row = html.match(new RegExp(`<section[^>]*id="tool-${t.name}"[\\s\\S]*?</section>`))?.[0];
      expect(row, t.name).toBeDefined();
      expect(row).toContain(CLASS_LABEL[t.cls]);
      expect(row).toContain(t.cls === 'read' ? 'wedding:read' : 'wedding:write');
    }
    for (const s of ['1000 calls an hour', '150', 'two calls can still be chained', 'insufficient_scope']) expect(html).toContain(s);
    expect(html).not.toContain('—');
  });
  it('reference tables fit a phone, the intro names Muse, and the wording is assistant and connection', () => {
    const html = render('/ai-connector');
    const wraps = html.match(/<div class="tbl-wrap[^"]*">/g) ?? [];
    expect(wraps.length).toBe(TOOLS.length);
    for (const w of wraps) expect(w).toBe('<div class="tbl-wrap ref-tbl">');
    const css = readFileSync('src/app/styles.css', 'utf8');
    expect(css).toMatch(/\.ref-tbl table\.cmp[^{]*\{ min-width: 0; \}/);
    expect(html).toContain('AI assistants such as Claude or Muse');
    expect(html).not.toMatch(/sign-in/i);
    expect(html).toContain('read-only connection');
  });
  it('segmented control focus ring sits inside and is light on the selected button', () => {
    const css = readFileSync('src/app/styles.css', 'utf8');
    expect(css).toContain('.seg button:focus-visible { outline-offset: -4px; box-shadow: none; }');
    expect(css).toContain('.seg button[aria-checked="true"]:focus-visible { outline-color: var(--paper); }');
  });
});
