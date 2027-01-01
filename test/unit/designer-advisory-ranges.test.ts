import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const directory = resolve(import.meta.dirname, '../../docs/design/designer');

// GitHub npm advisory IDs. Alert numbers 1 to 10 are manifest alerts; the rest are pnpm
// alerts. Scan both lockfiles for every entry, regardless of where GitHub detected it.
type Advisory = readonly [
  name: string,
  range: string,
  alerts: Readonly<Record<string, readonly number[]>>,
];

const advisories: readonly Advisory[] = [
  [
    'brace-expansion',
    '<1.1.21 || >=2.0.0 <2.1.7 || >=3.0.0 <3.0.9 || >=4.0.0 <5.0.12',
    { 'q2hr-2g5m-vwhr': [1, 31] },
  ],
  ['next', '>=13.0.0 <=15.5.27 || >=16.0.0 <=16.4.0', { 'p3m5-59mp-jv5r': [2, 37] }],
  ['next', '>=10.0.0 <=15.5.27 || >=16.0.0 <=16.4.0', { '2464-fhr4-w9xw': [3, 38] }],
  ['next', '>=16.0.0 <=16.4.0', { '673q-mjm6-r5xr': [4, 40] }],
  ['next', '>=16.3.0 <=16.4.4', { 'mfr8-8qww-v76h': [5, 54] }],
  ['next', '>=16.2.0 <=16.4.4', { 'vc7v-qv4w-wrv8': [6, 55] }],
  ['next', '>=16.0.0 <=16.4.4', { 'rhh4-g77r-r9qj': [7, 56] }],
  ['next', '<=15.5.28 || >=16.0.0 <=16.4.4', { 'pc58-hwjq-p385': [8, 57] }],
  [
    'next',
    '>=15.0.0 <=15.5.28 || >=16.0.0 <=16.4.4',
    { 'f3mh-rxg3-f5g2': [9, 58], '7qx7-33qx-rqx2': [10, 59] },
  ],
  ['hono', '>=4.3.3 <4.12.27', { 'xgm2-5f3f-mvvc': [11] }],
  ['hono', '>=4.0.0 <4.12.27', { 'w62v-xxxg-mg59': [12] }],
  ['hono', '>=4.11.8 <4.12.27', { 'hvrm-45r6-mjfj': [13] }],
  ['hono', '<4.12.34', { '8j4g-w8fx-2239': [17] }],
  ['hono', '>=4.12.0 <4.12.34', { '54fx-42gc-7vw4': [18] }],
  ['hono', '>=4.7.0 <4.12.34', { '79qm-7rj5-m7r9': [19] }],
  ['hono', '>=3.8.0 <4.12.34', { 'f23p-vx2j-j53r': [20] }],
  ['hono', '<4.13.5', { 'crvj-82cr-hjcx': [26], 'g6gw-c38x-mqfc': [27], 'gqvv-2mrq-wpjv': [28] }],
  ['hono', '<4.13.7', { 'hxh3-vqpv-xpqv': [35] }],
  ['hono', '>=4.12.4 <4.13.11', { '5r4p-p66f-jhc7': [36] }],
  ['hono', '>=3.12.0 <=4.13.15', { '3gg2-335m-rxc6': [49] }],
  ['hono', '>=4.1.4 <=4.13.15', { 'h7mg-cq63-vhpq': [50] }],
  ['hono', '<=4.13.15', { '4m76-xfj5-7975': [51], '46wx-v44x-9hh2': [53] }],
  ['hono', '>=4.5.1 <=4.13.15', { '4h7h-rv7c-7m2v': [52] }],
  ['ip-address', '>=10.1.1 <=10.2.0', { '22jq-vg5j-6vgg': [14] }],
  ['ip-address', '>=10.1.1 <=10.2.1', { '4xrf-jv44-h6hh': [15] }],
  ['ip-address', '<=10.3.0', { 'mwp4-54f8-5fhr': [16] }],
  ['ip-address', '>=10.2.0 <=10.5.0', { '2vr4-cq9g-pvrc': [29] }],
  ['ip-address', '<=10.5.0', { 'rpw4-54j3-4h4q': [30] }],
  ['ip-address', '<=10.7.0', { 'h3mg-xc3c-68pw': [32], 'j6r3-76f7-8jcv': [33] }],
  ['ip-address', '<=10.7.3', { 'rxp7-6hxx-x8q5': [39] }],
  ['@hono/node-server', '<1.19.15 || >=2.0.0 <2.0.5', { 'frvp-7c67-39w9': [21] }],
  ['@hono/node-server', '>=1.19.10 <2.1.3', { 'rmxm-3fg6-px4f': [46] }],
  ['@hono/node-server', '<1.19.18 || >=2.0.0 <2.1.6', { 'jpvv-r467-5p4w': [48] }],
  ['postcss-selector-parser', '>=6.1.0 <6.1.3 || >=7.1.0 <7.1.3', { 'w9m9-85wc-3x92': [22] }],
  ['postcss-selector-parser', '<6.1.5 || >=7.0.0 <7.1.6', { 'rj75-hqrm-r3gf': [45] }],
  ['postcss-selector-parser', '>=4.0.0-rc.0 <6.1.6 || >=7.0.0 <7.1.8', { '67xj-gfww-g738': [63] }],
  ['browserslist', '<=4.28.6', { '73wf-gq98-2v4g': [23], 'c83g-rgw3-j3cx': [24] }],
  ['baseline-browser-mapping', '>=2.0.0 <2.11.0', { 'w5vr-8v7q-w6rv': [25] }],
  ['fast-uri', '<2.4.7 || >=3.0.0 <3.1.8 || >=4.0.0 <4.1.5', { 'hrr3-gc8f-f4qj': [34] }],
  [
    'fast-uri',
    '<2.4.8 || >=3.0.0 <3.1.9 || >=4.0.0 <4.2.3',
    {
      '333x-w4r6-6crp': [41],
      'xhq7-xmqj-769h': [43],
      'w74x-v6f9-j3xg': [44],
    },
  ],
  ['fast-uri', '>=2.4.2 <2.4.8 || >=3.1.3 <3.1.9 || >=4.0.1 <4.2.3', { 'wjr9-j795-jxcr': [42] }],
  ['minimatch', '>=7.0.0 <11.0.1', { 'g3hv-75wg-m249': [47] }],
  ['minimatch', '>=7.4.0 <=11.0.7', { 'c859-jr93-m5j4': [60] }],
  ['semver', '<5.7.3 || >=6.0.0 <6.3.2 || >=7.0.0 <7.8.6', { 'rfgr-cjwv-66j6': [61, 62] }],
  ['hono', '<4.13.26', { 'fchq-xxfc-3c5m': [64] }],
  ['@hono/aws-lambda', '<=1.0.2', { 'fchq-xxfc-3c5m': [64] }],
  ['@hono/lambda-edge', '<=1.0.2', { 'fchq-xxfc-3c5m': [64] }],
  ['js-yaml', '>=3.0.0 <3.15.3 || >=4.0.0 <4.3.3', { '2xrw-5p2q-h55j': [65] }],
];

const packages = new Set<string>(advisories.map(([name]) => name));

// Join these immediate dependency paths to the advisory rows by package. Each pair is
// the version before and after remediation, first for pnpm, then for Bun. A range
// that did not match the before version was already clear on that path, even if
// another advisory moved the same resolution. Empty version lists mean absent.
// `.` is the Designer importer/workspace. The other names are immediate parents.
const history = [
  ['next', '., @vercel/analytics', ['16.3.8', '16.4.5'], ['16.3.8', '16.4.5']],
  ['brace-expansion', '.', ['5.0.11', '5.0.12'], ['5.0.11', '5.0.12']],
  ['brace-expansion', 'minimatch', ['5.0.11', '5.0.12'], ['5.1.5', '5.1.5']],
  [
    'hono',
    '@modelcontextprotocol/sdk, @hono/node-server',
    ['4.12.25', '4.13.27'],
    ['4.13.27', '4.13.27'],
  ],
  ['@hono/node-server', '@modelcontextprotocol/sdk', ['1.19.14', '2.1.13'], ['2.1.13', '2.1.13']],
  ['ip-address', 'express-rate-limit', ['10.2.0', '10.7.7'], ['10.7.7', '10.7.7']],
  ['postcss-selector-parser', 'shadcn', ['7.1.1', '7.1.8'], ['7.2.1', '7.2.1']],
  [
    'browserslist',
    '@babel/helper-compilation-targets, shadcn, update-browserslist-db',
    ['4.28.1', '4.28.7'],
    ['4.29.6', '4.29.6'],
  ],
  ['baseline-browser-mapping', 'next, browserslist', ['2.9.19', '2.11.0'], ['2.11.44', '2.11.44']],
  ['fast-uri', 'ajv', ['3.1.7', '3.1.9'], ['3.1.9', '3.1.9']],
  ['minimatch', '@ts-morph/common', ['10.2.5', '11.0.8'], ['10.2.6', '11.0.8']],
  [
    'semver',
    '@babel/core, @babel/helper-compilation-targets, @babel/helper-create-class-features-plugin',
    ['6.3.1', '6.3.2'],
    ['6.3.2', '6.3.2'],
  ],
  ['semver', 'sharp', ['7.8.5', '7.8.6'], ['7.8.6', '7.8.6']],
  ['semver', 'conf', [], ['7.8.6', '7.8.6']],
  ['js-yaml', '., cosmiconfig', ['4.3.2', '4.3.3'], ['4.3.3', '4.3.3']],
  ['@hono/aws-lambda', '', [], []],
  ['@hono/lambda-edge', '', [], []],
] as const;
const versionPattern = /^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
const identityPattern = /^(@?[\w./-]+)@(\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)$/;

type Resolution = { name: string; version: string; path: string };

function recordIdentifier(ref: string, path: string, output: Resolution[]) {
  const match = identityPattern.exec(ref.replace(/^npm:/, ''));
  if (match) {
    const [, name, version] = match;
    if (name && version) output.push({ name, version, path });
  }
}

function recordPnpmRef(name: string, ref: string, path: string, output: Resolution[]) {
  const [main = '', ...peers] = ref.split(/[()]/);
  recordIdentifier(versionPattern.test(main) ? `${name}@${main}` : main, path, output);
  for (const peer of peers) recordIdentifier(peer, `${path} > peer ${peer}`, output);
}

function unquote(value: string): string {
  return value.trim().replace(/^(['"])(.*)\1$/, '$2');
}

function readPnpm(lock: string): Resolution[] {
  const output: Resolution[] = [];
  const required = new Set(['importers', 'packages', 'snapshots']);
  let section = '';
  let owner = '';
  let dependency = '';
  for (const line of lock.split('\n')) {
    // pnpm emits block mappings. Normalize scalar keys and values before matching refs.
    const mapping = /^( *)(\S.*?):(?:[ \t]+(.*))?$/.exec(line.trimEnd());
    if (!mapping) continue;
    const indent = mapping[1]?.length;
    const key = unquote(mapping[2] ?? '');
    const value = unquote((mapping[3] ?? '').split(/\s+#/, 1)[0] ?? '');
    const header = indent === 0 ? key : '';
    if (header) {
      section = header;
      owner = '';
      dependency = '';
    }
    if (indent === 2) {
      owner = key;
      dependency = '';
      required.delete(section);
      if (section === 'packages' || section === 'snapshots') {
        recordPnpmRef('', owner, `${section} > ${owner}`, output);
      }
    }
    if (section === 'importers' || section === 'snapshots') {
      if (indent === 6) {
        dependency = key;
        if (section === 'snapshots' && value) {
          recordPnpmRef(dependency, value, `${owner} > ${dependency}`, output);
        }
      }
      if (section === 'importers' && indent === 8 && key === 'version' && dependency) {
        recordPnpmRef(dependency, value, `importer ${owner} > ${dependency}`, output);
      }
    }
  }
  if (required.size) throw new Error(`Missing pnpm sections: ${[...required].join(', ')}`);
  return output;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readBun(lock: string): Resolution[] {
  // Strip JSONC trivia without altering quoted strings.
  const parsed: unknown = JSON.parse(
    lock
      .replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (token) =>
        token.startsWith('"') ? token : ' ',
      )
      .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (token) => (token === ',' ? '' : token)),
  );
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.workspaces) ||
    !Object.keys(parsed.workspaces).length ||
    !isRecord(parsed.packages) ||
    !Object.keys(parsed.packages).length
  ) {
    throw new Error('Missing Bun workspaces or package resolutions');
  }
  const output: Resolution[] = [];
  for (const [path, tuple] of Object.entries(parsed.packages)) {
    if (!Array.isArray(tuple) || typeof tuple[0] !== 'string') {
      throw new Error(`Malformed Bun resolution: ${path}`);
    }
    recordIdentifier(tuple[0], path, output);
  }
  return output;
}

function compareRelease(left: string, right: string): number {
  const a = left.split('+')[0]?.split('.').map(Number) ?? [];
  const b = right.split('.').map(Number);
  return (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0);
}

function matches(version: string, range: string): boolean {
  return range.split(' || ').some((branch) =>
    branch.split(' ').every((constraint) => {
      const [, operator, bound] = /^(<=|>=|<)(\d+\.\d+\.\d+(?:-[\w.-]+)?)$/.exec(constraint) ?? [];
      if (!bound) throw new Error(`Unsupported advisory constraint: ${constraint}`);
      // Callers already reject prerelease resolutions. A stable release sorts after
      // prerelease bounds on the same core version.
      const diff =
        compareRelease(version, bound.split('-')[0] ?? '') || (bound.includes('-') ? 1 : 0);
      if (operator === '<=') return diff <= 0;
      if (operator === '<') return diff < 0;
      return diff >= 0;
    }),
  );
}

function violations(graph: Resolution[]): string[] {
  const result = new Set<string>();
  for (const { name, version, path } of graph) {
    if (!packages.has(name)) continue;
    if (version.split('+')[0]?.includes('-')) {
      result.add(`${path}: unverified prerelease ${name}@${version}`);
      continue;
    }
    for (const [target, range, ids] of advisories) {
      if (target !== name || !matches(version, range)) continue;
      for (const [ghsa, alerts] of Object.entries(ids)) {
        for (const alert of alerts) {
          const source = alert <= 10 ? 'manifest' : 'pnpm';
          result.add(
            `#${alert} (${source}, GHSA-${ghsa}): ${path}: ${name}@${version} matches ${range}`,
          );
        }
      }
    }
  }
  return [...result];
}

const read = (file: string) => readFileSync(resolve(directory, file), 'utf8');

describe('Designer advisory regressions', () => {
  // Bun already had a nested 5.1.5 on main. Preserve it rather than lowering that path.
  it.each([
    { file: 'pnpm-lock.yaml', parse: readPnpm, braces: ['5.0.12'] },
    { file: 'bun.lock', parse: readBun, braces: ['5.0.12', '5.1.5'] },
  ])('uses minimum compatible remediation in $file', ({ file, parse, braces }) => {
    const graph = parse(read(file));
    for (const [name, versions] of [
      ['brace-expansion', braces],
      ['minimatch', ['11.0.8']],
      ['@isaacs/nonrecursive-glob-match', ['1.1.0']],
    ] as const) {
      const resolved = graph.filter((entry) => entry.name === name).map((entry) => entry.version);
      expect([...new Set(resolved)].sort()).toEqual(versions);
    }
  });

  it('covers all 65 alert numbers', () => {
    const numbers = new Set(advisories.flatMap(([, , ids]) => Object.values(ids).flat()));
    expect([...numbers].sort((a, b) => a - b)).toEqual(Array.from({ length: 65 }, (_, i) => i + 1));
  });

  it.each([
    { manager: 'pnpm', file: 'pnpm-lock.yaml', parse: readPnpm },
    { manager: 'bun', file: 'bun.lock', parse: readBun },
  ] as const)(
    '$manager remediation records match the resolved graph',
    ({ manager, file, parse }) => {
      const graph = parse(read(file));
      for (const [name, parents, pnpm, bun] of history) {
        const [, after] = manager === 'pnpm' ? pnpm : bun;
        if (!after) continue;
        expect(
          graph.some((entry) => entry.name === name && entry.version === after),
          `${manager}: ${parents} > ${name}@${after} is missing from ${file}`,
        ).toBe(true);
      }
    },
  );

  it('records remediation by alert and manager using the original affected range', () => {
    expect(new Set(history.map(([name]) => name))).toEqual(packages);
    const changes = { pnpm: new Set<number>(), bun: new Set<number>() };
    for (const [name, range, ids] of advisories) {
      const alerts = Object.values(ids).flat();
      for (const [target, parents, pnpm, bun] of history) {
        if (target !== name) continue;
        for (const [manager, [before, after]] of [
          ['pnpm', pnpm],
          ['bun', bun],
        ] as const) {
          if (!before || !after) continue;
          const status = matches(before, range) ? 'changed' : 'already clear';
          const label = `${manager} #${alerts.join(', #')}: ${parents} > ${name} ${before} -> ${after} (${status})`;
          expect(matches(after, range), label).toBe(false);
          if (status === 'changed') {
            for (const alert of alerts) changes[manager].add(alert);
          }
        }
      }
    }
    expect(changes.pnpm.has(65)).toBe(true);
    expect(changes.bun.has(65)).toBe(false);
  });

  it('does not apply the latest Hono floor to earlier advisories', () => {
    const hono = [{ name: 'hono', version: '4.12.27', path: 'hono' }];
    expect(violations(hono).some((message) => message.startsWith('#11 '))).toBe(false);
    expect(violations(hono).some((message) => message.startsWith('#17 '))).toBe(true);
  });

  it.each([
    { file: 'pnpm-lock.yaml', parse: readPnpm },
    { file: 'bun.lock', parse: readBun },
  ])('$file has no affected resolutions', ({ file, parse }) => {
    const graph = parse(read(file));
    const names = new Set(graph.map(({ name }) => name));
    for (const name of ['next', 'brace-expansion', 'js-yaml']) {
      expect(names.has(name), `Missing direct resolution for ${name}`).toBe(true);
    }
    expect(violations(graph)).toEqual([]);
  });

  it('does not conflate patched branches with affected ones', () => {
    const yaml = (version: string) => [{ name: 'js-yaml', version, path: 'yaml' }];
    expect(violations(yaml('3.15.2'))).toHaveLength(1);
    expect(violations(yaml('3.15.3'))).toEqual([]);
    expect(violations(yaml('4.3.2'))).toHaveLength(1);
    expect(violations(yaml('4.3.3'))).toEqual([]);
  });

  it('finds a stale alias and a stale peer among fixed pnpm entries', () => {
    const lock = read('pnpm-lock.yaml').replace(
      'snapshots:\n',
      'snapshots:\n  example@1.0.0(next@16.3.8) :\n    dependencies:\n      "yaml-alias" : "js-yaml@4.3.2" # stale\n',
    );
    const found = violations(readPnpm(lock));
    expect(found).toContain(
      '#65 (pnpm, GHSA-2xrw-5p2q-h55j): example@1.0.0(next@16.3.8) > yaml-alias: js-yaml@4.3.2 matches >=3.0.0 <3.15.3 || >=4.0.0 <4.3.3',
    );
    expect(found.some((message) => message.includes('> peer next@16.3.8: next@16.3.8'))).toBe(true);
  });

  it('finds a stale aliased Bun tuple beside the fixed copy', () => {
    const lock = read('bun.lock').replace(
      '"packages": {',
      '"packages": {\n    "example/yaml-alias": ["js-yaml@4.3.2", ""],',
    );
    expect(violations(readBun(lock))).toContain(
      '#65 (pnpm, GHSA-2xrw-5p2q-h55j): example/yaml-alias: js-yaml@4.3.2 matches >=3.0.0 <3.15.3 || >=4.0.0 <4.3.3',
    );
  });

  it.each(['js-yaml@4.3.2', "'js-yaml@4.3.2'", '"js-yaml@4.3.2"'])(
    'finds a stale pnpm mapping key with whitespace before its colon: %s',
    (key) => {
      const lock = read('pnpm-lock.yaml').replace('snapshots:\n', `snapshots:\n  ${key} : {}\n`);
      expect(violations(readPnpm(lock))).toContain(
        '#65 (pnpm, GHSA-2xrw-5p2q-h55j): snapshots > js-yaml@4.3.2: js-yaml@4.3.2 matches >=3.0.0 <3.15.3 || >=4.0.0 <4.3.3',
      );
    },
  );

  it('fails closed without the lockfile graphs', () => {
    expect(() => readPnpm('')).toThrow('Missing pnpm sections');
    expect(() => readBun('{}')).toThrow('Missing Bun workspaces');
  });
});
