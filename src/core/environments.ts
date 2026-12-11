import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseDotenv } from './dotenv';

export interface EnvironmentSet {
  /** Environment names found (from http-client.env.json and .env.<name> files). */
  names: string[];
  /** Variables for one environment (shared + .env + named). */
  variables(name: string | undefined): Record<string, string>;
  /** Variable keys marked as secret (from http-client.private.env.json), redacted for agents. */
  secretKeys: Set<string>;
}

const ENV_JSON = ['http-client.env.json'];
const PRIVATE_JSON = ['http-client.private.env.json'];

function readJson(file: string): Record<string, Record<string, string>> {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function readText(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

/** Directories from the .http file's folder up to (and including) the root. */
function searchDirs(fileDir: string, rootDir?: string): string[] {
  const dirs: string[] = [];
  let dir = path.resolve(fileDir);
  const root = rootDir ? path.resolve(rootDir) : undefined;
  for (let i = 0; i < 20; i++) {
    dirs.push(dir);
    const parent = path.dirname(dir);
    if (dir === root || parent === dir) break;
    dir = parent;
  }
  return dirs.reverse(); // root first, so nearer folders override
}

export function loadEnvironments(fileDir: string, rootDir?: string): EnvironmentSet {
  const dirs = searchDirs(fileDir, rootDir);
  const json: Record<string, Record<string, string>> = {};
  const secretKeys = new Set<string>();
  const dotenvDefault: Record<string, string> = {};
  const dotenvNamed: Record<string, Record<string, string>> = {};

  for (const dir of dirs) {
    for (const f of ENV_JSON) mergeEnvJson(json, readJson(path.join(dir, f)));
    for (const f of PRIVATE_JSON) {
      const priv = readJson(path.join(dir, f));
      for (const env of Object.values(priv)) for (const k of Object.keys(env ?? {})) secretKeys.add(k);
      mergeEnvJson(json, priv);
    }
    const def = readText(path.join(dir, '.env'));
    if (def) Object.assign(dotenvDefault, parseDotenv(def));
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(dir);
    } catch { /* ignore */ }
    for (const e of entries) {
      const m = /^\.env\.([\w-]+)$/.exec(e) ?? /^([\w-]+)\.env$/.exec(e);
      if (m && m[1] !== 'example') {
        const t = readText(path.join(dir, e));
        if (t) dotenvNamed[m[1]] = { ...(dotenvNamed[m[1]] ?? {}), ...parseDotenv(t) };
      }
    }
  }

  const names = [...new Set([...Object.keys(json).filter((n) => n !== '$shared'), ...Object.keys(dotenvNamed)])].sort();
  return {
    names,
    secretKeys,
    variables(name) {
      return {
        ...(json['$shared'] ?? {}),
        ...dotenvDefault,
        ...(name ? json[name] ?? {} : {}),
        ...(name ? dotenvNamed[name] ?? {} : {}),
      };
    },
  };
}

function mergeEnvJson(target: Record<string, Record<string, string>>, src: Record<string, Record<string, string>>) {
  for (const [env, vars] of Object.entries(src ?? {})) {
    if (vars && typeof vars === 'object') target[env] = { ...(target[env] ?? {}), ...vars };
  }
}

/** Glob-ish match for blocked environment patterns, e.g. "prod*". */
export function matchesPattern(name: string, pattern: string): boolean {
  const re = new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
  return re.test(name);
}
