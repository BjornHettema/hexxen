import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIRS = ['apps', 'packages', 'tests', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.wrangler', 'coverage', 'artifacts']);
const CODE_EXT = /\.(ts|tsx|js|mjs)$/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (CODE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

function findComments(src) {
  const hits = [];
  let line = 1;
  let i = 0;
  let state = 'code';
  let prev = '';

  const isRegexStart = (ch) => {
    if (!ch) return true;
    return '([{:;,=!?&|+-*%^~<>'.includes(ch);
  };

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1] ?? '';

    if (state === 'code') {
      if (ch === '\n') {
        line += 1;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '/') {
        hits.push({ line, kind: '//' });
        i += 2;
        while (i < src.length && src[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        hits.push({ line, kind: '/*' });
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          if (src[i] === '\n') line += 1;
          i += 1;
        }
        i += 2;
        continue;
      }
      if (ch === "'") {
        state = 'sq';
        i += 1;
        continue;
      }
      if (ch === '"') {
        state = 'dq';
        i += 1;
        continue;
      }
      if (ch === '`') {
        state = 'tpl';
        i += 1;
        continue;
      }
      if (ch === '/' && isRegexStart(prev)) {
        state = 're';
        i += 1;
        continue;
      }
      if (!/\s/.test(ch)) prev = ch;
      i += 1;
      continue;
    }

    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? "'" : '"';
      if (ch === '\\') {
        if (next === '\n') line += 1;
        i += 2;
        continue;
      }
      if (ch === '\n') line += 1;
      if (ch === q) {
        state = 'code';
        prev = 'x';
      }
      i += 1;
      continue;
    }

    if (state === 'tpl') {
      if (ch === '\\') {
        if (next === '\n') line += 1;
        i += 2;
        continue;
      }
      if (ch === '\n') line += 1;
      if (ch === '`') {
        state = 'code';
        prev = 'x';
      }
      i += 1;
      continue;
    }

    if (state === 're') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '[') {
        state = 're-class';
        i += 1;
        continue;
      }
      if (ch === '/' || ch === '\n') {
        if (ch === '\n') line += 1;
        state = 'code';
        prev = 'x';
      }
      i += 1;
      continue;
    }

    if (state === 're-class') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === ']') state = 're';
      i += 1;
    }
  }

  return hits;
}

function checkZeroComments(errors) {
  for (const dir of SOURCE_DIRS) {
    for (const file of walk(path.join(ROOT, dir))) {
      const rel = path.relative(ROOT, file);
      const src = fs.readFileSync(file, 'utf8');
      const hits = findComments(src);
      for (const h of hits) {
        errors.push(`comment (${h.kind}) in ${rel}:${h.line}`);
      }
    }
  }
}

function checkI18nParity(errors) {
  const file = path.join(ROOT, 'apps/web/src/i18n/index.ts');
  const src = fs.readFileSync(file, 'utf8');
  const nlMatch = src.match(/const nl = \{([\s\S]*?)\n\} as const;/);
  const enMatch = src.match(/const en: Record<Key, string> = \{([\s\S]*?)\n\};/);
  if (!nlMatch || !enMatch) {
    errors.push('could not parse nl/en dictionaries in apps/web/src/i18n/index.ts');
    return;
  }
  const extractKeys = (block) => {
    const keys = [];
    const re = /^\s+'([^']+)':/gm;
    let m;
    while ((m = re.exec(block)) !== null) keys.push(m[1]);
    return keys;
  };
  const nlKeys = new Set(extractKeys(nlMatch[1]));
  const enKeys = new Set(extractKeys(enMatch[1]));
  for (const k of nlKeys) {
    if (!enKeys.has(k)) errors.push(`i18n key missing in en: ${k}`);
  }
  for (const k of enKeys) {
    if (!nlKeys.has(k)) errors.push(`i18n key missing in nl: ${k}`);
  }
}

function checkEnginePurity(errors) {
  const engineDir = path.join(ROOT, 'packages/engine/src');
  const banned = [
    ['Math.random', /\bMath\.random\b/],
    ['window', /\bwindow\b/],
    ['document', /\bdocument\b/],
    ['fetch(', /\bfetch\s*\(/],
    ['localStorage', /\blocalStorage\b/],
  ];
  for (const file of walk(engineDir)) {
    const rel = path.relative(ROOT, file);
    const src = fs.readFileSync(file, 'utf8');
    for (const [label, re] of banned) {
      if (re.test(src)) errors.push(`engine impurity (${label}) in ${rel}`);
    }
  }
}

function checkDutchLeaks(errors) {
  const allowed = new Set([
    path.normalize('apps/web/src/i18n/index.ts'),
    path.normalize('apps/web/src/content/rules.ts'),
    path.normalize('apps/worker/src/helpers.ts'),
    path.normalize('apps/worker/src/index.ts'),
  ]);
  const leakWords = /\b(Zonder locatie|Totaaloverzicht|Meeste slokken|Langste spel|Speelgeschiedenis|Jouw beurt)\b/;
  for (const dir of ['apps/web/src', 'packages']) {
    for (const file of walk(path.join(ROOT, dir))) {
      const rel = path.normalize(path.relative(ROOT, file));
      if (allowed.has(rel)) continue;
      const src = fs.readFileSync(file, 'utf8');
      const m = src.match(leakWords);
      if (m) errors.push(`Dutch string leak ("${m[0]}") in ${rel}`);
    }
  }
}

const errors = [];
checkZeroComments(errors);
checkI18nParity(errors);
checkEnginePurity(errors);
checkDutchLeaks(errors);

if (errors.length > 0) {
  console.error('Convention checks failed:');
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}

console.log('[lint] All convention checks passed.');
