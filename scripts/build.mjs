// Bundles the extension host, the MCP server and Faker (lazy) with esbuild.
// Everything is bundled, so the .vsix needs no node_modules.
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  logLevel: 'info',
};

const contexts = await Promise.all([
  // Faker stays out of these bundles: it's loaded on first use from dist/faker.js
  esbuild.context({ ...common, entryPoints: ['src/extension/extension.ts'], outfile: 'dist/extension.js', external: ['vscode', '@faker-js/faker'] }),
  esbuild.context({ ...common, entryPoints: ['src/mcp/server.ts'], outfile: 'dist/mcp/server.js', external: ['@faker-js/faker'] }),
  esbuild.context({ ...common, entryPoints: ['src/core/fakerBundle.ts'], outfile: 'dist/faker.js', minify: true, sourcemap: false }),
]);

if (watch) {
  await Promise.all(contexts.map((c) => c.watch()));
} else {
  await Promise.all(contexts.map((c) => c.rebuild()));
  await Promise.all(contexts.map((c) => c.dispose()));
}
