import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Only refusals are tested. PATH holds nothing but a stub npx, so even a refusal that regressed can never reach wrangler or a database.
let dir = '';
const called = () => existsSync(join(dir, 'called'));
const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/oauth-client.mjs', '--name', 'Muse', ...args],
  { env: { PATH: dir, PEPPER: 'pep' }, encoding: 'utf8' });

describe('oauth-client script', () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'oauth-client-'));
    writeFileSync(join(dir, 'npx'), `#!/bin/sh\ntouch "${join(dir, 'called')}"\nexit 1\n`);
    chmodSync(join(dir, 'npx'), 0o755);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('refuses redirect URLs with a username or password', () => {
    for (const r of ['https://user@muse.example/cb', 'https://user:pass@muse.example/cb', 'https://:pass@muse.example/cb']) {
      const p = run('--redirect', r);
      expect(p.status, r).toBe(1);
      expect(p.stderr, r).toContain('must not contain a username or password');
    }
    expect(called()).toBe(false);
  });
  it('still refuses fragments and plain http', () => {
    expect(run('--redirect', 'https://muse.example/cb#x').stderr).toContain('fragment');
    expect(run('--redirect', 'http://muse.example/cb').stderr).toContain('must be https');
    expect(called()).toBe(false);
  });
  it('without PEPPER, stores a sha256: hash instead of refusing (runs last: it reaches the stub npx)', () => {
    writeFileSync(join(dir, 'npx'), `#!/bin/sh\nfor a; do last="$a"; done\nprintf '%s' "$last" > "${join(dir, 'called')}"\nexit 1\n`);
    const p = spawnSync(process.execPath, ['scripts/oauth-client.mjs', '--name', 'Muse', '--redirect', 'https://muse.example/cb'], { env: { PATH: dir }, encoding: 'utf8' });
    expect(p.stderr).not.toContain('PEPPER');
    expect(readFileSync(join(dir, 'called'), 'utf8')).toMatch(/'sha256:[0-9a-f]{64}'/);
    expect(p.status).toBe(1); // the stub wrangler failed, so nothing was added
  });
});
