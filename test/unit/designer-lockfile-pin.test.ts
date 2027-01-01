import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// A GUARD, not a behavioural test — "make the machine careful" (00-philosophy.md §5): a rule in a
// comment is advice the next agent can miss, a failing test is a fact it cannot.
//
// WHAT IT PROTECTS: registry integrity and dependency wiring in the Designer preview lockfiles.
// No CI job installs this directory. Check the generated lockfiles independently of the manifest.
// PR #384 review verification, 2027-01-01, in docs/design/designer:
// pnpm 10.34.9 install --frozen-lockfile: exit 0, 393 packages, lockfile unchanged.
// Bun 1.5.0 install --frozen-lockfile: exit 0, 405 packages, lockfile unchanged.
// bun run build (next build), CPU affinity limited to two CPUs: exit 0, Next 16.4.6,
// compiled successfully, TypeScript finished, 3/3 static pages generated.
// Warnings: pnpm ignored msw's build script; Next inferred the root from multiple lockfiles.
//
// SOURCE guard on purpose: the defect is one version string (and the sha512 beside it) in
// docs/design/designer/pnpm-lock.yaml, which is where the next agent is looking. A version alone is
// not the whole pin — pnpm verifies the tarball against the recorded integrity, so a hand-typed hash
// with one wrong character fails `pnpm install --frozen-lockfile` with EINTEGRITY while a
// version-only guard stays green. Shape follows test/unit/waitlist-image-pin.test.ts:
// read the file as text, extract the part that matters into a pure function, assert a fact about
// it — then prove the matcher can still fail.

const read = (rel: string): string =>
  readFileSync(resolve(import.meta.dirname, '../../', rel), 'utf8');

const LOCKFILE = 'docs/design/designer/pnpm-lock.yaml';

const MANIFEST = 'docs/design/designer/package.json';
const NEXT_RANGE = '~16.4.5';
const NEXT_VERSION = '16.4.6';
// Registry dist.integrity from https://registry.npmjs.org/<package>/16.4.6.
// Pin the bytes too: matching version strings alone cannot prevent EINTEGRITY.
const NEXT_INTEGRITIES = {
  next: 'sha512-QZJiYhaZLJMo2KpkQGQIwvmd79WVsAWeYIU554a8d7zArS3si/IRy3lBNV/rtYhE70oLwdLYhPAXLPx8HwcwtA==',
  '@next/env':
    'sha512-SunBjJ6t+oBtecS3dTjdVuMhUogP5wD/vrGL5EVuQYM1iS4O5ilL51HkiJ3sPjMzRHiCChvr4dbaSJbR7F3lxA==',
  '@next/swc-darwin-arm64':
    'sha512-kJ4VVZkley17xKaJx72QN2IBqjrj7zenCQZaUF0l9ShS/1Mt2kW4+Z5KGG6vgr3L/J562xTOizVyM1iA/u5nlg==',
  '@next/swc-darwin-x64':
    'sha512-eIPGZIqC+8JKaeZmvnCANJQF4xWkkHqSnAAajtFxgwDMAOnCgxNvP52SeWZ41PyVwoe+Le/NQuZSaQ8j7YshSA==',
  '@next/swc-linux-arm64-gnu':
    'sha512-9nI6O8vvczH2D9ZNdMGqb/3NuT15T9ksOZnAmx9/gjF2cOi74+xxyf1Hk96uIMfm14c9y6wHeBq6SH8g6udvcA==',
  '@next/swc-linux-arm64-musl':
    'sha512-7/qPhTxDp2ScluOJOhLuhWmlA17o1yZ0SIgpISBCpBxXgtnK4+KGywBpFkfLPiU1rnSM1faFGzYkH6i7JdTrqA==',
  '@next/swc-linux-x64-gnu':
    'sha512-oOpbNa8XOW1qCGd9VvzC4fbkkRxEls7/WI6tz+YHC0xRA7KpV1U7DrAnCPjzVyOk/karzWEepCOcTIDmwK8FwQ==',
  '@next/swc-linux-x64-musl':
    'sha512-aM8CZ+OR2EwXaAYw7KGkW2GDmNDsLBIRe1MMRZCJPTdw/xhTD0IMUVO4sf3KqrzuRouGzwwLZn34+gFeVXiUQA==',
  '@next/swc-win32-arm64-msvc':
    'sha512-U0p7/tEtqvHX2crhd841CDwKtp5CFkKXVjOhmfccR3Pvp64sj8KBwRqsvltqLOwVBbj0NtkxwXSDpEHYGbxeXQ==',
  '@next/swc-win32-x64-msvc':
    'sha512-3ZG15/5WIdlTQsIEvc9sPTTSL5XFrlLklIKmfF4fwsDnoAhu6NcBDXsk3mbGxNyo6aVLEGex+fHCv2MahY7a9g==',
};

/** Read pnpm's two-space package entries without depending on a YAML parser. */
function lockEntries(section: string): Map<string, string> {
  return new Map(
    [...section.matchAll(/^ {2}'?([^\n]+?)'?:([^\n]*(?:\n(?: {4}[^\n]*|))*)/gm)].map((match) => [
      match[1] ?? '',
      match[2] ?? '',
    ]),
  );
}

function nextViolations(manifest: string, lockfile: string): string[] {
  const violations: string[] = [];
  const check = (ok: boolean, label: string) => {
    if (!ok) violations.push(label);
  };
  check(JSON.parse(manifest).dependencies?.next === NEXT_RANGE, 'manifest range');
  const importer = /^ {6}next:\n {8}specifier: ([^\n]+)\n {8}version: ([^\n]+)/m.exec(
    lockfile.split('\npackages:')[0] ?? '',
  );
  check(importer?.[1] === NEXT_RANGE, 'importer specifier');
  check(importer?.[2]?.split('(')[0] === NEXT_VERSION, 'importer resolution');
  const packages = lockEntries(lockfile.split('\npackages:\n')[1]?.split('\nsnapshots:')[0] ?? '');
  const snapshots = lockEntries(lockfile.split('\nsnapshots:\n')[1] ?? '');
  const nextSnapshot = snapshots.get(`next@${importer?.[2]}`);
  check(nextSnapshot !== undefined, 'Next snapshot matches importer');
  for (const [name, integrity] of Object.entries(NEXT_INTEGRITIES)) {
    const key = `${name}@${NEXT_VERSION}`;
    check(packages.get(key)?.includes(`resolution: {integrity: ${integrity}}`) === true, key);
    if (name === 'next') continue;
    check(snapshots.has(key), `${name} snapshot`);
    check(nextSnapshot?.includes(`      '${name}': ${NEXT_VERSION}\n`) === true, `${name} wiring`);
  }
  // Includes peer-qualified analytics importer/snapshot keys, not just standalone Next entries.
  for (const ref of lockfile.matchAll(
    /(?:\bnext@|@next\/[\w-]+@|(?:next|'@next\/[\w-]+'): )(\d[^\s'():]*)/g,
  )) {
    check(ref[1] === NEXT_VERSION, `stale reference: ${ref[0]}`);
  }
  const analytics = /'@vercel\/analytics':\n {8}specifier: [^\n]+\n {8}version: ([^\n]+)/.exec(
    lockfile,
  )?.[1];
  check(analytics?.includes(`(next@${importer?.[2]})`) === true, 'analytics peer importer');
  check(
    snapshots.get(`@vercel/analytics@${analytics}`)?.includes(`      next: ${importer?.[2]}\n`) ===
      true,
    'analytics peer snapshot',
  );
  return violations;
}

describe('designer Next pin and complete lock closure', () => {
  const manifest = () => read(MANIFEST);
  const lock = () => read(LOCKFILE);

  it('pins the supplied verified target with registry integrities and matching peers', () => {
    expect(nextViolations(manifest(), lock())).toEqual([]);
  });

  it.each(['16.3.0', '16.3.8', '16.4.4'])('rejects %s, even in a consistent old lock', (old) => {
    expect(
      nextViolations(
        manifest().replace(NEXT_RANGE, `~${old}`),
        lock().replace(NEXT_RANGE, `~${old}`).replaceAll(NEXT_VERSION, old),
      ),
    ).not.toEqual([]);
  });

  it.each(['^16.3.8', '~16.3.8', '16.3.3'])('rejects manifest-only drift to %s', (pin) => {
    expect(nextViolations(manifest().replace(NEXT_RANGE, pin), lock())).toContain('manifest range');
  });

  it('rejects every individually stale version reference', () => {
    const fixed = lock();
    const refs = [...fixed.matchAll(new RegExp(NEXT_VERSION.replaceAll('.', '\\.'), 'g'))];
    expect(refs.length).toBeGreaterThan(30);
    for (const ref of refs) {
      const mixed = `${fixed.slice(0, ref.index)}16.3.8${fixed.slice(ref.index + NEXT_VERSION.length)}`;
      expect(nextViolations(manifest(), mixed), mixed).not.toEqual([]);
    }
  });

  it('rejects missing package/snapshot entries, wiring and corrupt integrity for every companion', () => {
    const fixed = lock();
    for (const [name, integrity] of Object.entries(NEXT_INTEGRITIES)) {
      expect(
        nextViolations(manifest(), fixed.replace(integrity, `${integrity.slice(0, -3)}x==`)),
      ).not.toEqual([]);
      const lines = fixed.split('\n');
      const indexes = lines.flatMap((line, index) =>
        line.startsWith(`  ${name}@${NEXT_VERSION}`) ||
        line.startsWith(`  '${name}@${NEXT_VERSION}`) ||
        line === `      '${name}': ${NEXT_VERSION}`
          ? [index]
          : [],
      );
      expect(indexes.length).toBeGreaterThanOrEqual(2);
      for (const index of indexes) {
        expect(
          nextViolations(manifest(), lines.filter((_, i) => i !== index).join('\n')),
        ).not.toEqual([]);
      }
    }
    expect(nextViolations(manifest(), '')).not.toEqual([]);
  });
});

/** The floor: every fast-uri reference in the designer's lockfile must be at least this version. */
const MIN_FAST_URI = '3.1.9';

/**
 * The registry sha512 for fast-uri@3.1.9 (npm packument `dist.integrity`, from
 * https://registry.npmjs.org/fast-uri/3.1.9). The lockfile records it verbatim, and pnpm fails the
 * frozen install if it does not match the published tarball — so it is a pin in its own right and is
 * asserted here beside the version.
 */
const FAST_URI_INTEGRITY =
  'sha512-hS/0Wt3Ya043oKXs0sIxrMpKQITXhMLIrVAKKXi4gozGC9v7YRWVnXIZzjNPTO02M9BdxLCWqK1yRXgNziVyJQ==';

/** A `packages:` / `snapshots:` key line: `  fast-uri@X.Y.Z:` (pnpm indents entries by two). */
const FAST_URI_KEY = /^ {2}fast-uri@(\d+\.\d+\.\d+):/;
/** A dependency ref inside another package's snapshot: `      fast-uri: X.Y.Z`. */
const FAST_URI_DEP = /^\s+fast-uri: (\d+\.\d+\.\d+)\s*$/;
/** A column-0 block header — `packages:` — so a failure can say WHERE the ref sits. */
const TOP_LEVEL_BLOCK = /^([a-z][a-z-]*):\s*$/;
/** The `resolution` line pnpm indents under a package key: `    resolution: {integrity: sha512-…}`. */
const INTEGRITY_LINE = /^ {4}resolution: \{integrity: (sha512-\S+)\}/;

type Section = 'packages' | 'snapshots' | 'dependency';
type FastUriRef = { section: Section; version: string };

const parseVersion = (version: string): [number, number, number] => {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  return [major, minor, patch];
};

/** `a` >= `b`, compared numerically — string compare would call 3.1.10 older than 3.1.9. */
function isAtLeast(a: string, b: string): boolean {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

/**
 * Every fast-uri version this lockfile records, wherever it records it. Throws on an empty result
 * rather than returning [] — a matcher that finds NOTHING must not read as "nothing wrong", or the
 * guard would pass forever on a renamed or relocated lockfile.
 */
function fastUriRefs(lockfile: string): FastUriRef[] {
  const refs: FastUriRef[] = [];
  let block = '';
  for (const raw of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(raw);
    if (header?.[1]) {
      block = header[1];
      continue;
    }
    const key = FAST_URI_KEY.exec(raw)?.[1];
    if (key) {
      refs.push({ section: block === 'snapshots' ? 'snapshots' : 'packages', version: key });
      continue;
    }
    const dep = FAST_URI_DEP.exec(raw)?.[1];
    if (dep) refs.push({ section: 'dependency', version: dep });
  }
  if (refs.length === 0) throw new Error(`no fast-uri reference in ${LOCKFILE}`);
  return refs;
}

/**
 * The sha512 recorded for the fast-uri package entry, or null when the entry carries none. Only the
 * `packages:` entry has a `resolution` block — the `snapshots:` entry is a bare key — so this reads
 * the lines under the package key until the next entry begins.
 */
function fastUriIntegrity(lockfile: string): string | null {
  let block = '';
  let inPackagesEntry = false;
  for (const raw of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(raw);
    if (header?.[1]) {
      block = header[1];
      inPackagesEntry = false;
      continue;
    }
    if (FAST_URI_KEY.test(raw)) {
      inPackagesEntry = block !== 'snapshots';
      continue;
    }
    // A two-space-indented line is the next package key, so this entry has ended.
    if (inPackagesEntry && /^ {2}\S/.test(raw)) inPackagesEntry = false;
    if (!inPackagesEntry) continue;
    const integrity = INTEGRITY_LINE.exec(raw)?.[1];
    if (integrity) return integrity;
  }
  return null;
}

/**
 * Every reason the recorded floor is not held. Empty = every fast-uri ref reads >= MIN_FAST_URI and
 * the lockfile still carries all three shapes ajv's tree produces (a resolved package entry, its
 * snapshot, and the dependency ref that pulls it in) — so a partially re-resolved lockfile that
 * drops one of them is a defect too, not a quietly smaller file.
 */
function floorViolations(lockfile: string): string[] {
  const refs = fastUriRefs(lockfile);
  const violations: string[] = [];
  for (const ref of refs) {
    if (!isAtLeast(ref.version, MIN_FAST_URI)) {
      violations.push(`${ref.section}: fast-uri ${ref.version} < ${MIN_FAST_URI}`);
    }
  }
  for (const section of ['packages', 'snapshots', 'dependency'] as const) {
    if (!refs.some((ref) => ref.section === section)) {
      violations.push(`no fast-uri ${section} entry — the lockfile no longer records this floor`);
    }
  }
  return violations;
}

describe(`the designer lockfile pins fast-uri at or above ${MIN_FAST_URI}`, () => {
  it('every resolution and dependency ref meets the floor', () => {
    expect(floorViolations(read(LOCKFILE))).toEqual([]);
  });

  it('records the registry sha512 for the resolved version, not just its number', () => {
    expect(fastUriIntegrity(read(LOCKFILE))).toBe(FAST_URI_INTEGRITY);
  });
});

describe('the guard itself detects what it claims to', () => {
  // A guard that cannot fail is worse than no guard: it reads as protection and provides none.
  const fixed = [
    'lockfileVersion: 9.0',
    '',
    'packages:',
    '',
    `  fast-uri@${MIN_FAST_URI}:`,
    `    resolution: {integrity: ${FAST_URI_INTEGRITY}}`,
    '',
    'snapshots:',
    '',
    '  ajv@8.20.0:',
    '    dependencies:',
    `      fast-uri: ${MIN_FAST_URI}`,
    '',
    `  fast-uri@${MIN_FAST_URI}: {}`,
    '',
  ].join('\n');

  it('accepts the shape the lockfile ships', () => {
    expect(floorViolations(fixed)).toEqual([]);
    expect(fastUriRefs(fixed)).toEqual([
      { section: 'packages', version: MIN_FAST_URI },
      { section: 'dependency', version: MIN_FAST_URI },
      { section: 'snapshots', version: MIN_FAST_URI },
    ]);
  });

  it('reads the integrity under the packages entry, and rejects a mistyped hash', () => {
    expect(fastUriIntegrity(fixed)).toBe(FAST_URI_INTEGRITY);
    // One character of the hand-typed hash: pnpm would fail the frozen install with EINTEGRITY.
    const typo = fixed.replace('sha512-hS/', 'sha512-hX/');
    expect(typo).not.toBe(fixed);
    expect(fastUriIntegrity(typo)).not.toBe(FAST_URI_INTEGRITY);
    // No resolution block at all — the matcher finds nothing and says so, not "nothing wrong".
    expect(fastUriIntegrity(fixed.replace('    resolution:', '    # resolution:'))).toBeNull();
  });

  it('flags the former 3.1.7 floor in every place it can hide', () => {
    const old = fixed.replaceAll(MIN_FAST_URI, '3.1.7');
    const violations = floorViolations(old);
    expect(violations).toHaveLength(3);
    expect(violations).toContain(`packages: fast-uri 3.1.7 < ${MIN_FAST_URI}`);
    expect(violations).toContain(`snapshots: fast-uri 3.1.7 < ${MIN_FAST_URI}`);
    expect(violations).toContain(`dependency: fast-uri 3.1.7 < ${MIN_FAST_URI}`);
  });

  it('flags one stale ref left behind in an otherwise fixed lockfile', () => {
    // The realistic re-resolve: the packages entry moves, a snapshot ref does not.
    const mixed = fixed.replace(`      fast-uri: ${MIN_FAST_URI}`, '      fast-uri: 3.1.5');
    const violations = floorViolations(mixed);
    expect(violations).toEqual([`dependency: fast-uri 3.1.5 < ${MIN_FAST_URI}`]);
  });

  it('flags a lockfile that dropped one of the three recorded shapes', () => {
    const withoutSnapshot = fixed.replace(`  fast-uri@${MIN_FAST_URI}: {}\n`, '');
    expect(floorViolations(withoutSnapshot).join('\n')).toContain('no fast-uri snapshots entry');
  });

  it('compares numerically, not as strings — 3.1.10 is newer than 3.1.9', () => {
    expect(isAtLeast('3.1.10', '3.1.9')).toBe(true);
    expect(isAtLeast('3.10.0', '3.9.0')).toBe(true);
    expect(isAtLeast(MIN_FAST_URI, MIN_FAST_URI)).toBe(true);
    expect(isAtLeast('3.1.6', MIN_FAST_URI)).toBe(false);
    expect(isAtLeast('4.0.0', MIN_FAST_URI)).toBe(true);
  });

  it('throws instead of passing when there is no fast-uri line to read', () => {
    expect(() => fastUriRefs('packages:\n\n  zod@3.23.8: {}\n')).toThrow(/no fast-uri reference/);
  });
});

const SOURCE_MAP_VERSION = '1.2.4';
// GHSA-68fv-2mgg-jv7q affects source-map-js >=1.0.0 <1.2.2 (osv.dev/vulnerability/GHSA-68fv-2mgg-jv7q).
// Every resolved copy, including nested ones, must be at or above the fixed release.
const MIN_BUN_SOURCE_MAP_VERSION = '1.2.2';
// Verified dist.integrity values from https://registry.npmjs.org/source-map-js/<version>.
// A new resolution needs a reviewed entry here, not just a bumped floor: pinning the bytes for each
// accepted version keeps an arbitrary tarball from passing on a convincing version string.
const BUN_SOURCE_MAP_INTEGRITIES: Record<string, string> = {
  // https://registry.npmjs.org/source-map-js/1.2.2
  '1.2.2':
    'sha512-KGj/8Y43x35aZVDtt+J4mK1hoLGHULMYfSkODJNQjNDC3oW1PqPoxMwo0pLUsWM/UEGzON/NxeHywEfNXNP3Vw==',
  // https://registry.npmjs.org/source-map-js/1.2.4
  '1.2.4':
    'sha512-J7ZjMvHd9O1fcT/5V09QWaaSl2BbWx3F6O08spde82Namf9UB0GxRVIPiNbVsdKkoizHiSpTodo3vp2bAy91MA==',
  // https://registry.npmjs.org/source-map-js/1.3.0
  '1.3.0':
    'sha512-pdUVfIWcK0kCgK831ibqkZDcL7I9zljjOu0TQFnA+fiQ6y1CYqYB7RkTOHHO45FGMg5P/Mvk/+4ToQ7gAYAL5Q==',
};
// Shared integrity for the pnpm fixtures below and the inline Bun fixtures in this suite.
const SOURCE_MAP_INTEGRITY = BUN_SOURCE_MAP_INTEGRITIES[SOURCE_MAP_VERSION]!;

function bunSourceMapViolations(lockfile: string): string[] {
  // Only resolution tuples, not consumers' compatible dependency ranges. Include nested copies.
  const entries = [...lockfile.matchAll(/^\s*"(?:[^"\n]+\/)?source-map-js": \[(.+)\],?\s*$/gm)];
  if (entries.length === 0) return ['missing Bun source-map-js resolution'];
  const violations: string[] = [];
  let rootResolution = false;
  for (const entry of entries) {
    const tuple = JSON.parse(`[${entry[1]}]`) as unknown[];
    const resolved = typeof tuple[0] === 'string' ? tuple[0].replace(/^source-map-js@/, '') : '';
    const integrity = tuple[3];
    if (/^\s*"source-map-js":/.test(entry[0])) rootResolution = true;
    if (!/^\d+\.\d+\.\d+$/.test(resolved) || !isAtLeast(resolved, MIN_BUN_SOURCE_MAP_VERSION)) {
      violations.push(`Bun source-map-js ${resolved} < ${MIN_BUN_SOURCE_MAP_VERSION}`);
      continue;
    }
    const expected = BUN_SOURCE_MAP_INTEGRITIES[resolved];
    if (expected === undefined) {
      violations.push(`Bun source-map-js ${resolved}: no verified registry integrity`);
    } else if (integrity !== expected) {
      violations.push('Bun source-map-js integrity mismatch');
    }
  }
  if (!rootResolution) violations.push('missing root Bun source-map-js resolution');
  return violations;
}

function pnpmSourceMapViolations(lockfile: string): string[] {
  const violations: string[] = [];
  const counts = { packages: 0, snapshots: 0, dependency: 0 };
  let block = '';
  let inPackage = false;
  let integrityFound = false;
  const finishPackage = () => {
    if (inPackage && !integrityFound) violations.push('missing source-map-js integrity');
    inPackage = false;
    integrityFound = false;
  };
  for (const line of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(line)?.[1];
    if (header || /^ {2}\S/.test(line)) finishPackage();
    if (header) block = header;
    const key = /^ {2}source-map-js@([^:]+):/.exec(line)?.[1];
    if (key && (block === 'packages' || block === 'snapshots')) {
      counts[block] += 1;
      if (key !== SOURCE_MAP_VERSION) violations.push(`${block}: source-map-js version mismatch`);
      inPackage = block === 'packages';
    }
    const integrity = inPackage ? INTEGRITY_LINE.exec(line)?.[1] : undefined;
    if (integrity) {
      integrityFound = true;
      if (integrity !== SOURCE_MAP_INTEGRITY) violations.push('source-map-js integrity mismatch');
    }
    const dep = /^\s+source-map-js: (\S+)\s*$/.exec(line)?.[1];
    if (dep && block === 'snapshots') {
      counts.dependency += 1;
      if (dep !== SOURCE_MAP_VERSION) violations.push('dependency: source-map-js version mismatch');
    }
  }
  finishPackage();
  for (const section of ['packages', 'snapshots', 'dependency'] as const) {
    if (counts[section] === 0) violations.push(`missing source-map-js ${section}`);
  }
  return violations;
}

const SDK = '@modelcontextprotocol/sdk';
const SDK_VERSION = '1.32.0';
// Verified dist.integrity: https://registry.npmjs.org/@modelcontextprotocol%2fsdk/1.32.0
const SDK_INTEGRITY =
  'sha512-8BviX/hK4Gd2eL1KdTwm0gfl4d3wdoErW0Jd00h6nomUAtk6IJk5vwQJc6kfWtJTzN5OEV/lgIiJKI8fiDGAlA==';
const SDK_PEER = `${SDK_VERSION}(zod@4.6.6)`;
const SDK_OVERRIDE = `  '${SDK}': ${SDK_VERSION}`;
const SDK_PACKAGE = `  '${SDK}@${SDK_VERSION}':`;
const SDK_SNAPSHOT = `  '${SDK}@${SDK_PEER}':`;
const SDK_EDGE = `      '${SDK}': ${SDK_PEER}`;

function sdkViolations(manifest: string, lockfile: string): string[] {
  const violations: string[] = [];
  const pkg = JSON.parse(manifest);
  if (pkg.pnpm?.overrides?.[SDK] !== SDK_VERSION) violations.push('manifest override');
  if (pkg.dependencies?.[SDK] !== SDK_VERSION) violations.push('manifest dependency');
  if (
    !lockfile.includes(
      `      '${SDK}':\n        specifier: ${SDK_VERSION}\n        version: ${SDK_PEER}\n`,
    )
  ) {
    violations.push('importer dependency');
  }
  let section = '';
  let entry = '';
  const found = new Set<string>();
  for (const line of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(line)?.[1];
    if (header) {
      section = header;
      entry = '';
    }
    if (/^ {2}\S/.test(line)) entry = line;
    if (section === 'packages' && entry === SDK_PACKAGE) {
      const integrity = INTEGRITY_LINE.exec(line)?.[1];
      if (integrity === SDK_INTEGRITY) found.add('integrity');
    }
    if (!line.includes(SDK)) continue;
    if (section === 'overrides' && line === SDK_OVERRIDE) found.add('lock override');
    else if (section === 'overrides' && line.startsWith(`  '${SDK}>@hono/node-server': `)) {
      // This selector governs the child dependency, not the SDK resolution.
      continue;
    } else if (section === 'importers' && line === `      '${SDK}':`) continue;
    else if (section === 'packages' && line === SDK_PACKAGE) found.add('package');
    else if (section === 'snapshots' && line === SDK_SNAPSHOT) found.add('snapshot');
    else if (section === 'snapshots' && line === SDK_EDGE) {
      if (/^ {2}shadcn@/.test(entry)) found.add('shadcn edge');
    } else violations.push(`unexpected SDK reference: ${line.trim()}`);
  }
  for (const required of ['lock override', 'package', 'integrity', 'snapshot', 'shadcn edge']) {
    if (!found.has(required)) violations.push(`missing SDK ${required}`);
  }
  return violations;
}

// Registry dist.integrity and dependency edges from each package's version endpoint at
// https://registry.npmjs.org/<name>/<version>. Keep these offline: CI must not depend on npm.
const BODY_PARSER_INTEGRITY =
  'sha512-Ifk1KcLrxaGt1occQagQNFNNOqRt1LFuehEnHHzB8Z6cRgIxRU1TBaiIsUiCdA+gy5PL7Y1IX31DNKkRmxtXjQ==';
const BODY_SUBTREE = {
  'body-parser@2.4.0': {
    integrity: BODY_PARSER_INTEGRITY,
    dependencies: {
      bytes: '3.1.2',
      'content-type': '2.1.0',
      debug: '4.4.3',
      'http-errors': '2.0.1',
      'iconv-lite': '0.7.3',
      'on-finished': '2.4.1',
      qs: '6.16.1',
      'raw-body': '3.0.2',
      'type-is': '2.1.0',
    },
  },
  'content-type@2.1.0': {
    integrity:
      'sha512-mj7UPXE0jaqaOsukNZRUEfEi2AcL7C/vwmwcHV0O97eO1E1pxBZuyjlZrx5seTaNBg1U6+o35wpa35Qfcc+7ag==',
    dependencies: {},
  },
  'iconv-lite@0.7.3': {
    integrity:
      'sha512-IKXpvIzjnC9XTAUbVBcMfGS0EPaIXtW6v+zr+RRp+hqULEpo0owZax6wyRwPOJbWbzjYspQwusTsfVr0ifh4uQ==',
    dependencies: { 'safer-buffer': '2.1.2' },
  },
  'qs@6.16.1': {
    integrity:
      'sha512-5Px6J7rfHBAGUhNQ3es4YzcOdBBw0SDcVtThJml4RdnKw4tKs2epA0kPZ+K8X+WiHktT93RHVcQ/3ym5aTCgtg==',
    dependencies: { 'es-define-property': '1.0.1', 'side-channel': '1.1.1' },
  },
  'side-channel@1.1.1': {
    integrity:
      'sha512-6x6dK6zJdpTzF4sQeNYxwtvBzf6Eg4GtlesS94HOvTudUeyK2WXAaIfmDgsyslYrRBeFIlsi54AYsFGUuhmvrQ==',
    dependencies: {
      'es-errors': '1.3.0',
      'object-inspect': '1.13.4',
      'side-channel-list': '1.0.1',
      'side-channel-map': '1.0.1',
      'side-channel-weakmap': '1.0.2',
    },
  },
};

function sectionEntries(lockfile: string, section: string): Map<string, string> {
  const entries = new Map<string, string>();
  let block = '';
  let key = '';
  for (const line of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(line)?.[1];
    if (header) {
      block = header;
      key = '';
    }
    if (block !== section) continue;
    const entry = /^ {2}([^\s]+):(?: \{\})?$/.exec(line)?.[1];
    if (entry) {
      key = entry;
      entries.set(key, '');
    } else if (key) {
      entries.set(key, `${entries.get(key)}${line}\n`);
    }
  }
  return entries;
}

function bodyParserViolations(lockfile: string): string[] {
  const violations: string[] = [];
  const packages = sectionEntries(lockfile, 'packages');
  const snapshots = sectionEntries(lockfile, 'snapshots');
  const refs = [...lockfile.matchAll(/^ +body-parser: (\S+)$/gm)].map((ref) => ref[1] ?? '');
  for (const [section, versions] of [
    [
      'packages',
      [...packages.keys()]
        .filter((key) => key.startsWith('body-parser@'))
        .map((key) => key.slice(12)),
    ],
    [
      'snapshots',
      [...snapshots.keys()]
        .filter((key) => key.startsWith('body-parser@'))
        .map((key) => key.slice(12)),
    ],
    ['dependency', refs],
  ] as const) {
    if (versions.length === 0) violations.push(`no body-parser ${section} entry`);
    for (const version of versions) {
      if (!/^\d+\.\d+\.\d+$/.test(version) || !isAtLeast(version, '2.4.0')) {
        violations.push(`${section}: body-parser ${version} < 2.4.0`);
      }
      if (!packages.has(`body-parser@${version}`) || !snapshots.has(`body-parser@${version}`)) {
        violations.push(`unresolved body-parser@${version}`);
      }
    }
  }
  // A new release requires refreshing the recorded registry metadata, not only the floor.
  for (const [key, metadata] of Object.entries(BODY_SUBTREE)) {
    if (!packages.get(key)?.includes(`resolution: {integrity: ${metadata.integrity}}`)) {
      violations.push(`${key}: registry integrity mismatch or missing package`);
    }
    const snapshot = snapshots.get(key);
    if (snapshot === undefined) violations.push(`${key}: missing snapshot`);
    for (const [name, version] of Object.entries(metadata.dependencies)) {
      if (!snapshot?.split('\n').includes(`      ${name}: ${version}`)) {
        violations.push(`${key}: expected ${name}: ${version}`);
      }
      if (!packages.has(`${name}@${version}`) || !snapshots.has(`${name}@${version}`)) {
        violations.push(`${key}: unresolved ${name}@${version}`);
      }
    }
  }
  return violations;
}

const MIN_ZOD = '4.6.6';
// Registry dist.integrity: https://registry.npmjs.org/zod/4.6.6
const ZOD_INTEGRITY =
  'sha512-4UmzQUF5fxvfcYHlbjBmejU+w+hbDnWFx4aS8kBx7nPBHcO2SqPbpAG8snbdg+Xse4pRefR98hgjFgIMCI/UhA==';

/** Only resolved entries, not peer ranges or zod-to-json-schema's own version. */
function zodFloorViolations(lockfile: string): string[] {
  const refs: { section: Section | 'peer'; version: string }[] = [];
  const violations: string[] = [];
  let block = '';
  let packageVersion: string | undefined;
  let integrity: string | undefined;
  const finishPackage = () => {
    if (!packageVersion) return;
    if (!integrity || (packageVersion === MIN_ZOD && integrity !== ZOD_INTEGRITY)) {
      violations.push(`incorrect integrity for zod@${packageVersion}`);
    }
    packageVersion = undefined;
    integrity = undefined;
  };
  for (const line of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(line)?.[1];
    if (header || /^ {2}\S/.test(line)) finishPackage();
    if (header) block = header;
    if (block !== 'packages' && block !== 'snapshots') continue;
    const key = /^ {2}['"]?zod@([^:('\s]+)(?=[:('"])/.exec(line)?.[1];
    if (key) {
      refs.push({ section: block, version: key });
      if (block === 'packages') packageVersion = key;
    }
    if (packageVersion) integrity = INTEGRITY_LINE.exec(line)?.[1] ?? integrity;
    if (block !== 'snapshots') continue;
    const dep = /^ {6}zod: ['"]?([^\s('"]+)/.exec(line)?.[1];
    if (dep) refs.push({ section: 'dependency', version: dep });
    for (const match of line.matchAll(/\(zod@([^()]+)\)/g)) {
      refs.push({ section: 'peer', version: match[1] ?? '' });
    }
  }
  finishPackage();
  for (const ref of refs) {
    if (!/^\d+\.\d+\.\d+$/.test(ref.version) || !isAtLeast(ref.version, MIN_ZOD)) {
      violations.push(`${ref.section}: zod ${ref.version} < ${MIN_ZOD}`);
    }
  }
  for (const section of ['packages', 'snapshots', 'dependency', 'peer'] as const) {
    if (!refs.some((ref) => ref.section === section)) violations.push(`no zod ${section} entry`);
  }
  return violations;
}

describe('source-map-js resolutions pin the version and registry integrity', () => {
  const bun = `    "source-map-js": ["source-map-js@${SOURCE_MAP_VERSION}", "", {}, "${SOURCE_MAP_INTEGRITY}"],`;
  const pnpm = [
    'packages:',
    `  source-map-js@${SOURCE_MAP_VERSION}:`,
    `    resolution: {integrity: ${SOURCE_MAP_INTEGRITY}}`,
    'snapshots:',
    `  source-map-js@${SOURCE_MAP_VERSION}: {}`,
    '  consumer@1.0.0:',
    '    dependencies:',
    `      source-map-js: ${SOURCE_MAP_VERSION}`,
    '  other@1.0.0:',
    '    dependencies:',
    `      source-map-js: ${SOURCE_MAP_VERSION}`,
  ].join('\n');

  it('guards both shipped lockfiles', () => {
    expect(bunSourceMapViolations(read('bun.lock'))).toEqual([]);
    expect(pnpmSourceMapViolations(read(LOCKFILE))).toEqual([]);
  });

  it('accepts a verified nested resolution required by a newer consumer range', () => {
    // PR #355: postcss@8.5.35 declares source-map-js ^1.3.0, so the nested designer lockfile
    // resolves 1.3.0 while the root stays on the advisory-fixed 1.2.2. Both integrities are the
    // published registry values for their exact versions.
    const nested = `    "postcss/source-map-js": ["source-map-js@1.3.0", "", {}, "${BUN_SOURCE_MAP_INTEGRITIES['1.3.0']}"],`;
    const consumer =
      '    "postcss": ["postcss@8.5.35", "", { "dependencies": { "source-map-js": "^1.3.0" } }, "sha512-postcss"],';
    expect(bunSourceMapViolations(`${consumer}\n${bun}\n${nested}`)).toEqual([]);
    // A newer-but-unverified resolution is not silently trusted.
    expect(bunSourceMapViolations(`${bun}\n${nested.replaceAll('1.3.0', '1.4.0')}`)).toContain(
      'Bun source-map-js 1.4.0: no verified registry integrity',
    );
  });

  it('accepts fixed fixtures and ignores Bun dependency ranges', () => {
    const consumer =
      '    "consumer": ["consumer@1.0.0", "", { "dependencies": { "source-map-js": "^1.2.1" } }, "sha512-other"],';
    expect(bunSourceMapViolations(`${consumer}\n${bun}`)).toEqual([]);
    expect(pnpmSourceMapViolations(pnpm)).toEqual([]);
    expect(bunSourceMapViolations(consumer)).toEqual(['missing Bun source-map-js resolution']);
  });

  it('rejects affected and unverified resolutions, including nested Bun copies', () => {
    expect(bunSourceMapViolations(bun.replace('1.2.4', '1.2.1'))).toContain(
      'Bun source-map-js 1.2.1 < 1.2.2',
    );
    const nested = bun
      .replace('"source-map-js":', '"consumer/source-map-js":')
      .replace('1.2.4', '1.2.1');
    const nestedViolations = bunSourceMapViolations(`${bun}\n${nested}`);
    expect(nestedViolations).toHaveLength(1);
    expect(nestedViolations[0]).toContain('1.2.1 < 1.2.2');
    expect(
      pnpmSourceMapViolations(pnpm.replaceAll('source-map-js@1.2.4', 'source-map-js@1.2.1')),
    ).toEqual([
      'packages: source-map-js version mismatch',
      'snapshots: source-map-js version mismatch',
    ]);
  });

  it('rejects a single stale dependency reference', () => {
    expect(
      pnpmSourceMapViolations(pnpm.replace('source-map-js: 1.2.4', 'source-map-js: 1.2.1')),
    ).toEqual(['dependency: source-map-js version mismatch']);
  });

  it('rejects absent entries and missing integrity', () => {
    expect(bunSourceMapViolations('')).toEqual(['missing Bun source-map-js resolution']);
    expect(pnpmSourceMapViolations('')).toHaveLength(3);
    for (const line of [
      '  source-map-js@1.2.4:',
      '  source-map-js@1.2.4: {}',
      '      source-map-js: 1.2.4',
      `    resolution: {integrity: ${SOURCE_MAP_INTEGRITY}}`,
    ]) {
      const missing = pnpm
        .split('\n')
        .filter((raw) => raw !== line)
        .join('\n');
      expect(pnpmSourceMapViolations(missing)).not.toEqual([]);
    }
    expect(bunSourceMapViolations(bun.replace(SOURCE_MAP_INTEGRITY, ''))).toEqual([
      'Bun source-map-js integrity mismatch',
    ]);
  });

  it('rejects one-character integrity corruption in each lock format', () => {
    expect(bunSourceMapViolations(bun.replace('sha512-J7Z', 'sha512-X7Z'))).toEqual([
      'Bun source-map-js integrity mismatch',
    ]);
    expect(pnpmSourceMapViolations(pnpm.replace('sha512-J7Z', 'sha512-X7Z'))).toEqual([
      'source-map-js integrity mismatch',
    ]);
  });

  it('rejects a corrupt integrity on a nested 1.3.0 resolution', () => {
    const nested = `    "postcss/source-map-js": ["source-map-js@1.3.0", "", {}, "${BUN_SOURCE_MAP_INTEGRITIES['1.3.0']}"],`;
    expect(
      bunSourceMapViolations(`${bun}\n${nested.replace('sha512-pdUV', 'sha512-XdUV')}`),
    ).toEqual(['Bun source-map-js integrity mismatch']);
  });

  it('rejects a lockfile that dropped the root resolution but kept a nested copy', () => {
    const nested = `    "postcss/source-map-js": ["source-map-js@1.3.0", "", {}, "${BUN_SOURCE_MAP_INTEGRITIES['1.3.0']}"],`;
    expect(bunSourceMapViolations(nested)).toContain('missing root Bun source-map-js resolution');
  });
});

describe('the designer pins every SDK resolution to the verified registry package', () => {
  const manifest = JSON.stringify({
    pnpm: { overrides: { [SDK]: SDK_VERSION } },
    dependencies: { [SDK]: SDK_VERSION },
  });
  const fixture = [
    'overrides:',
    SDK_OVERRIDE,
    'importers:',
    '  .:',
    '    dependencies:',
    `      '${SDK}':`,
    `        specifier: ${SDK_VERSION}`,
    `        version: ${SDK_PEER}`,
    'packages:',
    SDK_PACKAGE,
    `    resolution: {integrity: ${SDK_INTEGRITY}}`,
    'snapshots:',
    SDK_SNAPSHOT,
    '    dependencies:',
    '      zod: 4.6.6',
    '  shadcn@4.10.0(@types/node@24.10.4)(typescript@5.7.3):',
    '    dependencies:',
    SDK_EDGE,
    '',
  ].join('\n');

  it('pins the manifest, lock overrides, package integrity, peer snapshot and shadcn edge', () => {
    expect(sdkViolations(read('docs/design/designer/package.json'), read(LOCKFILE))).toEqual([]);
    expect(sdkViolations(manifest, fixture)).toEqual([]);
  });

  it.each([SDK_OVERRIDE, SDK_PACKAGE, SDK_SNAPSHOT, SDK_EDGE])(
    'rejects a stale reference or absent reference: %s',
    (line) => {
      const stale = fixture.replace(line, line.replace(SDK_VERSION, '1.29.0'));
      expect(stale).not.toBe(fixture);
      expect(sdkViolations(manifest, stale).join('\n')).toContain('unexpected SDK reference');
      expect(sdkViolations(manifest, fixture.replace(`${line}\n`, ''))).not.toEqual([]);
    },
  );

  it('rejects stale and missing manifest overrides', () => {
    expect(sdkViolations(manifest.replace(SDK_VERSION, '1.29.0'), fixture)).toContain(
      'manifest override',
    );
    expect(sdkViolations('{}', fixture)).toContain('manifest override');
  });

  it('rejects corrupt or missing integrity and an empty lockfile', () => {
    for (const integrity of [SDK_INTEGRITY.replace('8Bvi', 'XBvi'), '']) {
      expect(sdkViolations(manifest, fixture.replace(SDK_INTEGRITY, integrity))).toContain(
        'missing SDK integrity',
      );
    }
    expect(sdkViolations(manifest, '')).toHaveLength(6);
  });

  it('requires the SDK edge to belong to shadcn', () => {
    expect(sdkViolations(manifest, fixture.replace('  shadcn@', '  unrelated@'))).toContain(
      'missing SDK shadcn edge',
    );
  });
});

describe('designer body-parser resolution and registry subtree', () => {
  const fixed = read(LOCKFILE);

  it('holds the floor, published integrities, dependency edges and matching entries', () => {
    expect(bodyParserViolations(fixed)).toEqual([]);
  });

  it('rejects 2.2.2 in every shape and a single stale dependency ref', () => {
    const old = fixed
      .replaceAll('body-parser@2.4.0', 'body-parser@2.2.2')
      .replaceAll('body-parser: 2.4.0', 'body-parser: 2.2.2');
    expect(old).not.toBe(fixed);
    for (const section of ['packages', 'snapshots', 'dependency']) {
      expect(bodyParserViolations(old)).toContain(`${section}: body-parser 2.2.2 < 2.4.0`);
    }
    expect(
      bodyParserViolations(fixed.replace('body-parser: 2.4.0', 'body-parser: 2.2.2')),
    ).toContain('dependency: body-parser 2.2.2 < 2.4.0');
  });

  it.each(['packages', 'snapshots', 'dependency'])('rejects missing %s shapes', (section) => {
    const missing =
      section === 'dependency'
        ? fixed.replace(/^ +body-parser: .*\n/gm, '')
        : fixed.replace(`${section}:`, `${section}-removed:`);
    expect(bodyParserViolations(missing)).toContain(`no body-parser ${section} entry`);
  });

  it.each(Object.entries(BODY_SUBTREE))('rejects wrong integrity for %s', (key, metadata) => {
    const wrong = fixed.replace(metadata.integrity, 'sha512-wrong');
    expect(wrong).not.toBe(fixed);
    expect(bodyParserViolations(wrong)).toContain(
      `${key}: registry integrity mismatch or missing package`,
    );
  });

  it.each(
    Object.entries(BODY_SUBTREE).filter(
      ([, metadata]) => Object.keys(metadata.dependencies).length,
    ),
  )('rejects stale or missing dependency edges for %s', (key, metadata) => {
    for (const [name, version] of Object.entries(metadata.dependencies)) {
      const snapshot = `  ${key}:\n${sectionEntries(fixed, 'snapshots').get(key) ?? ''}`;
      const stale = fixed.replace(
        snapshot,
        snapshot.replace(`      ${name}: ${version}`, `      ${name}: 0.0.0`),
      );
      expect(stale).not.toBe(fixed);
      expect(bodyParserViolations(stale)).toContain(`${key}: expected ${name}: ${version}`);
      const missing = fixed.replaceAll(`  ${name}@${version}:`, `  missing-${name}@${version}:`);
      expect(missing).not.toBe(fixed);
      expect(bodyParserViolations(missing)).toContain(`${key}: unresolved ${name}@${version}`);
    }
  });
});

const BUN_LOCKFILE = 'docs/design/designer/bun.lock';

/**
 * The pnpm guard above cannot see the Bun lockfile: two package managers, two resolutions, and
 * PR #355 fixed only one. Read the Bun resolution tuple directly so a stale copy fails CI.
 * Returns a list of violations (empty = the shipped tuple is on the verified release).
 */
function bunZodViolations(lockfile: string): string[] {
  const violations: string[] = [];
  // Preserve quoted strings while removing JSONC comments and trailing commas.
  const json = lockfile
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (token) =>
      token.startsWith('"') ? token : ' ',
    )
    .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (token) => (token === ',' ? '' : token));
  let parsed: { packages?: unknown };
  try {
    parsed = JSON.parse(json);
  } catch {
    return ['malformed Bun lockfile'];
  }
  const packages: unknown = parsed?.packages;
  if (!packages || typeof packages !== 'object' || Array.isArray(packages)) {
    return ['missing Bun packages'];
  }
  const entries = Object.entries(packages);
  if (!Object.hasOwn(packages, 'zod')) violations.push('missing Bun zod resolution');
  for (const [key, tuple] of entries) {
    const zodKey = key === 'zod' || key?.endsWith('/zod');
    if (
      !zodKey &&
      !(Array.isArray(tuple) && typeof tuple[0] === 'string' && tuple[0].startsWith('zod@'))
    ) {
      continue;
    }
    if (!Array.isArray(tuple) || typeof tuple[0] !== 'string' || typeof tuple[3] !== 'string') {
      violations.push(`malformed Bun zod resolution: ${key}`);
      continue;
    }
    const resolved = tuple[0].replace(/^zod@/, '');
    if (!/^\d+\.\d+\.\d+$/.test(resolved) || !isAtLeast(resolved, MIN_ZOD)) {
      violations.push(`Bun zod ${resolved} < ${MIN_ZOD}`);
    }
    if (tuple[0] !== `zod@${MIN_ZOD}`) violations.push(`Bun zod identifier mismatch: ${key}`);
    if (tuple[3] !== ZOD_INTEGRITY) violations.push('Bun zod integrity mismatch');
  }
  return violations;
}

describe('designer bun.lock zod resolution', () => {
  const bunTuple = (version: string, integrity: string) =>
    `    "zod": ["zod@${version}", "", {}, "${integrity}"],`;
  const lock = (entries: string) => `{ "packages": { ${entries} } }`;
  const fixed = bunTuple(MIN_ZOD, ZOD_INTEGRITY);

  it('resolves zod to the verified release with its registry integrity', () => {
    expect(bunZodViolations(read(BUN_LOCKFILE))).toEqual([]);
  });

  it('rejects a stale resolution and a mistyped integrity', () => {
    expect(bunZodViolations(lock(fixed))).toEqual([]);
    expect(bunZodViolations(lock(bunTuple('3.25.76', ZOD_INTEGRITY)))).toContain(
      'Bun zod 3.25.76 < 4.6.6',
    );
    expect(
      bunZodViolations(lock(bunTuple(MIN_ZOD, ZOD_INTEGRITY.replace('4Umz', '4Umx')))),
    ).toContain('Bun zod integrity mismatch');
  });

  it('rejects nested stale copies even when the root resolution is valid', () => {
    const nested = bunTuple('3.25.76', ZOD_INTEGRITY).replace('"zod":', '"consumer/zod":');
    expect(bunZodViolations(lock(`${fixed}\n${nested}`))).not.toEqual([]);
  });

  it('rejects an aliased stale resolution even when the root is valid', () => {
    const alias = bunTuple('3.25.76', ZOD_INTEGRITY).replace('"zod":', '"zod-legacy":');
    expect(bunZodViolations(lock(`${fixed}\n${alias}`))).toContain('Bun zod 3.25.76 < 4.6.6');
  });

  it('rejects a multiline aliased stale resolution in a JSONC lockfile', () => {
    const alias = `"zod-legacy": [\n "zod@3.25.76",\n "", {}, "${ZOD_INTEGRITY}"\n],`;
    expect(
      bunZodViolations(`{/* comment */ "packages": {\n${fixed}\n// alias\n${alias}\n}}`),
    ).toContain('Bun zod 3.25.76 < 4.6.6');
  });

  it('rejects malformed JSONC and a missing packages object', () => {
    expect(bunZodViolations('{')).toContain('malformed Bun lockfile');
    expect(bunZodViolations('{}')).toContain('missing Bun packages');
  });

  it('rejects a different identifier paired with the verified integrity', () => {
    expect(bunZodViolations(lock(bunTuple('4.6.7', ZOD_INTEGRITY)))).not.toEqual([]);
  });

  it('rejects a missing resolution', () => {
    expect(
      bunZodViolations(lock('    "other": ["other@1.0.0", "", {}, "sha512-other"],')),
    ).toContain('missing Bun zod resolution');
  });
});

describe('designer zod resolution floor', () => {
  it('holds every resolved reference and the registry integrity', () => {
    expect(zodFloorViolations(read(LOCKFILE))).toEqual([]);
  });

  it('holds the override in both manifest and lockfile', () => {
    const manifest = JSON.parse(read('docs/design/designer/package.json'));
    expect(manifest.pnpm.overrides.zod).toBe(MIN_ZOD);
    const overrides = read(LOCKFILE).split('overrides:\n')[1]?.split('\n\n')[0];
    expect(overrides).toContain(`  zod: ${MIN_ZOD}`);
  });

  const fixed = [
    'packages:',
    `  zod@${MIN_ZOD}:`,
    `    resolution: {integrity: ${ZOD_INTEGRITY}}`,
    '  zod-to-json-schema@3.25.2:',
    '    peerDependencies:',
    '      zod: ^3.25.28 || ^4',
    'snapshots:',
    `  zod@${MIN_ZOD}: {}`,
    `  sdk@1.0.0(zod@${MIN_ZOD}):`,
    '    dependencies:',
    `      zod: ${MIN_ZOD}`,
    `      zod-to-json-schema: 3.25.2(zod@${MIN_ZOD})`,
  ].join('\n');

  it('accepts resolved versions without confusing peer ranges or similarly named packages', () => {
    expect(zodFloorViolations(fixed)).toEqual([]);
    expect(zodFloorViolations(fixed.replaceAll(MIN_ZOD, '4.10.0'))).toEqual([]);
  });

  it.each([
    [`  zod@${MIN_ZOD}:\n`, 'packages'],
    [`  zod@${MIN_ZOD}: {}`, 'snapshots'],
    [`      zod: ${MIN_ZOD}`, 'dependency'],
    [`  sdk@1.0.0(zod@${MIN_ZOD}):`, 'peer'],
    [`      zod-to-json-schema: 3.25.2(zod@${MIN_ZOD})`, 'peer'],
  ])('rejects an independently stale reference: %s', (line, section) => {
    const stale = fixed.replace(line, line.replace(MIN_ZOD, '3.25.76'));
    expect(stale).not.toBe(fixed);
    expect(zodFloorViolations(stale)).toContain(`${section}: zod 3.25.76 < ${MIN_ZOD}`);
  });

  it.each(['packages', 'snapshots', 'dependency', 'peer'])(
    'rejects missing %s entries',
    (section) => {
      const without = fixed
        .split('\n')
        .filter((line) => {
          if (section === 'packages') return line !== `  zod@${MIN_ZOD}:`;
          if (section === 'snapshots') return line !== `  zod@${MIN_ZOD}: {}`;
          if (section === 'dependency') return line !== `      zod: ${MIN_ZOD}`;
          return !line.includes('(zod@');
        })
        .join('\n');
      expect(zodFloorViolations(without)).toContain(`no zod ${section} entry`);
    },
  );

  it('rejects absent matches, prereleases and missing or mistyped integrity', () => {
    expect(zodFloorViolations('packages:\nsnapshots:\n')).toHaveLength(4);
    expect(zodFloorViolations(fixed.replaceAll(MIN_ZOD, '4.6.6-beta.1'))).not.toEqual([]);
    for (const hash of ['', ZOD_INTEGRITY.replace('4Umz', '4Umx')]) {
      expect(zodFloorViolations(fixed.replace(ZOD_INTEGRITY, hash))).toContain(
        `incorrect integrity for zod@${MIN_ZOD}`,
      );
    }
  });
});

// A transitive resolution: no manifest specifier names it, so the lockfile and this guard are the
// only record of the pin. Pin the sha512 alongside the version so a hand-edited hash cannot pass
// `pnpm install --frozen-lockfile` with EINTEGRITY while the version guard stays green.
const CROSS_SPAWN_VERSION = '7.1.1';
// Registry dist.integrity: https://registry.npmjs.org/cross-spawn/7.1.1
const CROSS_SPAWN_INTEGRITY =
  'sha512-5C1f5EJPk6MZcJQRmWrfv8T5Vo+9H/OIZTOJdrTAZlmQDeMdmZxMQD6IHJMkvmF253SajbDvJ8UHJy3xjj9tyA==';
const CROSS_SPAWN_KEY = /^ {2}(['"]?)cross-spawn@(\d+\.\d+\.\d+)\1\s*:/;
const CROSS_SPAWN_DEP = /^ {6}(['"]?)cross-spawn\1\s*:\s+(['"]?)(\d+\.\d+\.\d+)\2\s*(?:#.*)?$/;

/**
 * Every reason the pinned resolution is not held. Empty = the package and snapshot entries exist
 * at the pinned version, the package carries the verified integrity, and no stale reference is
 * left anywhere in the file. Throws if no resolution exists so a renamed or relocated lockfile
 * cannot make the guard vacuously pass.
 */
function crossSpawnViolations(lockfile: string): string[] {
  const violations: string[] = [];
  const keys: string[] = [];
  const deps: string[] = [];
  let block = '';
  let integrity: string | undefined;
  let inPackage = false;
  for (const line of lockfile.split('\n')) {
    const header = TOP_LEVEL_BLOCK.exec(line)?.[1];
    if (header || /^ {2}\S/.test(line)) {
      inPackage = false;
    }
    if (header) block = header;
    const key = CROSS_SPAWN_KEY.exec(line)?.[2];
    if (key) {
      keys.push(`${block}: ${key}`);
      if (block === 'packages') inPackage = true;
    }
    if (inPackage) integrity = INTEGRITY_LINE.exec(line)?.[1] ?? integrity;
    const dep = CROSS_SPAWN_DEP.exec(line)?.[3];
    if (dep) deps.push(dep);
  }
  if (keys.length === 0) throw new Error(`no cross-spawn resolution in ${LOCKFILE}`);
  for (const entry of keys) {
    if (!entry.endsWith(CROSS_SPAWN_VERSION)) violations.push(`stale key: ${entry}`);
  }
  for (const dep of deps) {
    if (dep !== CROSS_SPAWN_VERSION) violations.push(`stale dependency ref: ${dep}`);
  }
  for (const section of ['packages', 'snapshots']) {
    if (!keys.includes(`${section}: ${CROSS_SPAWN_VERSION}`)) {
      violations.push(`no cross-spawn ${section} entry`);
    }
  }
  if (deps.length === 0) violations.push('no cross-spawn dependency ref');
  if (!integrity) {
    violations.push(`missing integrity for cross-spawn@${CROSS_SPAWN_VERSION}`);
  } else if (integrity !== CROSS_SPAWN_INTEGRITY) {
    violations.push(`incorrect integrity for cross-spawn@${CROSS_SPAWN_VERSION}`);
  }
  return violations;
}

describe('designer cross-spawn resolution pins the verified version and integrity', () => {
  it('holds every resolution and dependency ref', () => {
    expect(crossSpawnViolations(read(LOCKFILE))).toEqual([]);
  });

  const fixed = [
    'packages:',
    `  cross-spawn@${CROSS_SPAWN_VERSION}:`,
    `    resolution: {integrity: ${CROSS_SPAWN_INTEGRITY}}`,
    'snapshots:',
    `  cross-spawn@${CROSS_SPAWN_VERSION}: {}`,
    '  execa@9.6.1:',
    '    dependencies:',
    `      cross-spawn: ${CROSS_SPAWN_VERSION}`,
  ].join('\n');

  it('accepts the pinned fixture', () => {
    expect(crossSpawnViolations(fixed)).toEqual([]);
  });

  it.each(['7.1.0', '7.2.0'])('rejects a lockfile resolved to %s', (old) => {
    const stale = fixed.replaceAll(CROSS_SPAWN_VERSION, old);
    expect(stale).not.toBe(fixed);
    expect(crossSpawnViolations(stale)).not.toEqual([]);
  });

  it.each(["'", '"'])('rejects mixed versions with %s quoted keys and refs', (quote) => {
    const mixed = fixed
      .replace('snapshots:', `  ${quote}cross-spawn@7.1.0${quote}: {}\nsnapshots:`)
      .replace('  execa@9.6.1:', `  ${quote}cross-spawn@7.1.0${quote}: {}\n  execa@9.6.1:`)
      .concat(`\n  other@1.0.0:\n    dependencies:\n      cross-spawn: ${quote}7.1.0${quote}`);
    expect(crossSpawnViolations(mixed)).toContain('stale key: packages: 7.1.0');
    expect(crossSpawnViolations(mixed)).toContain('stale key: snapshots: 7.1.0');
    expect(crossSpawnViolations(mixed)).toContain('stale dependency ref: 7.1.0');
  });

  it('rejects mixed versions with spaces before colons', () => {
    const mixed = fixed
      .replace('snapshots:', '  cross-spawn@7.1.0 : {}\nsnapshots:')
      .replace('  execa@9.6.1:', '  cross-spawn@7.1.0 : {}\n  execa@9.6.1:')
      .concat('\n  other@1.0.0:\n    dependencies:\n      cross-spawn : 7.1.0');
    expect(crossSpawnViolations(mixed)).toContain('stale key: packages: 7.1.0');
    expect(crossSpawnViolations(mixed)).toContain('stale key: snapshots: 7.1.0');
    expect(crossSpawnViolations(mixed)).toContain('stale dependency ref: 7.1.0');
  });

  it('rejects a commented stale dependency alongside a pinned edge', () => {
    const mixed = fixed.concat(
      "\n  other@1.0.0:\n    dependencies:\n      cross-spawn: '7.1.0' # legacy",
    );
    expect(crossSpawnViolations(mixed)).toContain('stale dependency ref: 7.1.0');
  });

  it('rejects a corrupted integrity even with the right version', () => {
    const corrupt = fixed.replace(
      CROSS_SPAWN_INTEGRITY,
      `${CROSS_SPAWN_INTEGRITY.slice(0, -3)}x==`,
    );
    expect(corrupt).not.toBe(fixed);
    expect(crossSpawnViolations(corrupt)).toContain(
      `incorrect integrity for cross-spawn@${CROSS_SPAWN_VERSION}`,
    );
  });

  it.each([
    [`  cross-spawn@${CROSS_SPAWN_VERSION}:`, 'no cross-spawn packages entry'],
    [`  cross-spawn@${CROSS_SPAWN_VERSION}: {}`, 'no cross-spawn snapshots entry'],
    [`      cross-spawn: ${CROSS_SPAWN_VERSION}`, 'no cross-spawn dependency ref'],
  ])('rejects a missing fixture line %s', (line, violation) => {
    const lines = fixed.split('\n');
    const index = lines.indexOf(line);
    expect(index).toBeGreaterThanOrEqual(0);
    lines.splice(index, 1);
    expect(crossSpawnViolations(lines.join('\n'))).toContain(violation);
  });

  it('rejects a missing resolution', () => {
    const without = fixed.replace(`    resolution: {integrity: ${CROSS_SPAWN_INTEGRITY}}\n`, '');
    expect(without).not.toBe(fixed);
    expect(crossSpawnViolations(without)).toContain(
      `missing integrity for cross-spawn@${CROSS_SPAWN_VERSION}`,
    );
  });
});
