import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const IGNORE = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.next', '.venv', 'target']);

/** Lists .http/.rest files under a root (used by the MCP server). */
export async function listHttpFiles(root: string, limit = 500): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, depth: number) {
    if (out.length >= limit || depth > 8) return;
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!IGNORE.has(e.name) && !e.name.startsWith('.')) await walk(path.join(dir, e.name), depth + 1);
      } else if (/\.(http|rest)$/i.test(e.name)) {
        out.push(path.relative(root, path.join(dir, e.name)));
      }
    }
  }
  await walk(root, 0);
  return out.sort();
}

/** Resolves a user/agent supplied path and refuses anything outside the root. */
export function safeResolve(root: string, p: string): string {
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Path is outside the workspace: ${p}`);
  return abs;
}
