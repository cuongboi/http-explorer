import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';

/* eslint-disable @typescript-eslint/no-explicit-any */
type FakerModule = Record<string, any>;

let modulePromise: Promise<FakerModule | undefined> | undefined;
const instances = new Map<string, any>();

/**
 * Faker is built into its own file (dist/faker.js) and required only on first
 * use, so it costs nothing at activation. In dev/tests it falls back to the
 * npm package.
 */
async function loadModule(): Promise<FakerModule | undefined> {
  const req = createRequire(__filename);
  const candidates = [path.join(__dirname, 'faker.js'), path.join(__dirname, '..', 'faker.js')];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        return req(c);
      } catch { /* try next */ }
    }
  }
  try {
    return req('@faker-js/faker');
  } catch {
    return undefined;
  }
}

/** Returns a Faker instance for a locale like "en", "vi", "pt_BR"; undefined if Faker is unavailable. */
export async function getFaker(locale = 'en', seed?: number | null): Promise<any | undefined> {
  modulePromise ??= loadModule();
  const mod = await modulePromise;
  if (!mod) return undefined;
  const key = `faker${locale.replace('-', '_').toUpperCase()}`;
  let inst = instances.get(key);
  if (!inst) {
    inst = mod[key] ?? mod.faker;
    instances.set(key, inst);
  }
  if (seed !== undefined && seed !== null) inst.seed(seed);
  return inst;
}

/** Calls a faker path like "person.fullName" with optional args; returns stringified samples. */
export async function sampleFaker(fakePath: string, count: number, locale?: string): Promise<string[]> {
  const f = await getFaker(locale);
  if (!f) return [];
  const parts = fakePath.replace(/^fake\./, '').replace(/\(.*\)$/, '').split('.');
  let target: any = f;
  for (const p of parts.slice(0, -1)) target = target?.[p];
  const fn = target?.[parts[parts.length - 1]];
  if (typeof fn !== 'function') return [];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    try {
      const v = fn.call(target);
      out.push(typeof v === 'object' ? JSON.stringify(v) : String(v));
    } catch {
      break;
    }
  }
  return out;
}

export interface FakerCatalogEntry {
  path: string; // e.g. "person.fullName"
  module: string;
  sample?: string;
}

/** Reads the build-time catalog (dist/faker-catalog.json). */
export function readFakerCatalog(): FakerCatalogEntry[] {
  const candidates = [path.join(__dirname, 'faker-catalog.json'), path.join(__dirname, '..', 'faker-catalog.json')];
  for (const c of candidates) {
    try {
      return JSON.parse(fs.readFileSync(c, 'utf8'));
    } catch { /* next */ }
  }
  return [];
}

/** Picks a faker expression for an OpenAPI/JSON field, by format first, then by name. */
export function fakeForField(name: string, schema: { type?: string; format?: string; enum?: unknown[] } = {}): string | undefined {
  const n = name.toLowerCase();
  const byFormat: Record<string, string> = {
    email: 'fake.internet.email()',
    uuid: 'fake.string.uuid()',
    uri: 'fake.internet.url()',
    url: 'fake.internet.url()',
    hostname: 'fake.internet.domainName()',
    ipv4: 'fake.internet.ipv4()',
    ipv6: 'fake.internet.ipv6()',
    'date-time': 'fake.date.recent().toISOString()',
    date: "fake.date.past().toISOString().slice(0, 10)",
    password: 'fake.internet.password()',
    phone: 'fake.phone.number()',
  };
  if (schema.format && byFormat[schema.format]) return byFormat[schema.format];
  const byName: [RegExp, string][] = [
    [/email/, 'fake.internet.email()'],
    [/^(first_?name|given_?name)$/, 'fake.person.firstName()'],
    [/^(last_?name|family_?name|surname)$/, 'fake.person.lastName()'],
    [/^(full_?name|name|display_?name)$/, 'fake.person.fullName()'],
    [/user_?name|login/, 'fake.internet.username()'],
    [/phone|mobile/, 'fake.phone.number()'],
    [/^(city)$/, 'fake.location.city()'],
    [/country/, 'fake.location.country()'],
    [/zip|postal/, 'fake.location.zipCode()'],
    [/street|address/, 'fake.location.streetAddress()'],
    [/company|organi[sz]ation/, 'fake.company.name()'],
    [/avatar|image|photo/, 'fake.image.avatar()'],
    [/url|website|homepage/, 'fake.internet.url()'],
    [/^(title|subject)$/, 'fake.lorem.sentence()'],
    [/description|bio|summary|content|text|comment/, 'fake.lorem.paragraph()'],
    [/price|amount|cost/, 'fake.commerce.price()'],
    [/^id$|_id$|uuid/, 'fake.string.uuid()'],
  ];
  if (schema.type === 'string' || schema.type === undefined) {
    for (const [re, expr] of byName) if (re.test(n)) return expr;
  }
  if (schema.type === 'integer') return 'fake.number.int({ min: 1, max: 1000 })';
  if (schema.type === 'number') return 'fake.number.float({ min: 0, max: 1000, fractionDigits: 2 })';
  if (schema.type === 'boolean') return 'fake.datatype.boolean()';
  if (schema.type === 'string') return 'fake.lorem.word()';
  return undefined;
}
