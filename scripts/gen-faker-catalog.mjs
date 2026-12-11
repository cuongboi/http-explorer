// Builds dist/faker-catalog.json (used by completions, diagnostics and the
// Fake picker) and the skill reference skills/http-file-authoring/references/faker-catalog.md.
import * as fs from 'node:fs';
import { faker } from '@faker-js/faker';

const SKIP_MODULES = new Set(['helpers', 'rawDefinitions', 'definitions', '_randomizer', '_defaultRefDate']);
const entries = [];
faker.seed(42);
for (const mod of Object.keys(faker).sort()) {
  const m = faker[mod];
  if (SKIP_MODULES.has(mod) || mod.startsWith('_') || !m || typeof m !== 'object') continue;
  const proto = Object.getPrototypeOf(m);
  const names = new Set([...Object.getOwnPropertyNames(proto), ...Object.keys(m)]);
  for (const name of [...names].sort()) {
    if (name === 'constructor' || name.startsWith('_') || typeof m[name] !== 'function') continue;
    let sample;
    try {
      const v = m[name]();
      sample = typeof v === 'object' ? JSON.stringify(v) : String(v);
      if (sample.length > 60) sample = sample.slice(0, 57) + '...';
    } catch {
      sample = undefined; // needs arguments
    }
    entries.push({ path: `${mod}.${name}`, module: mod, sample });
  }
}

fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/faker-catalog.json', JSON.stringify(entries));

const md = ['# Faker catalog', '', 'Use inside templates as `{{ fake.<module>.<method>() }}`. Samples are for locale `en`.', ''];
let current = '';
for (const e of entries) {
  if (e.module !== current) {
    current = e.module;
    md.push('', `## ${current}`, '');
  }
  md.push(`- \`fake.${e.path}()\`${e.sample ? ` — e.g. \`${e.sample.replace(/`/g, "'")}\`` : ''}`);
}
fs.writeFileSync('skills/http-file-authoring/references/faker-catalog.md', md.join('\n') + '\n');
console.log(`faker catalog: ${entries.length} methods`);
