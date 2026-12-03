// Publishes every public @pianomg package whose version is not on npm yet.
//
// Run by .github/workflows/publish.yml. Each package is packed with pnpm (which swaps
// "workspace:^" for real version numbers), checked, then handed to `npm stage publish`.
// Staged versions stay hidden until a maintainer approves them on npmjs.com with 2FA.
//
//   node scripts/publish.mjs            practice run: pack and check, publish nothing
//   node scripts/publish.mjs --publish  stage the new versions on npm
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const publish = process.argv.includes('--publish');
const root = path.resolve(import.meta.dirname, '..');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pianomg-pack-'));

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();

const packages = fs
  .readdirSync(path.join(root, 'packages'))
  .map((dir) => ({ dir: path.join(root, 'packages', dir), pkg: JSON.parse(fs.readFileSync(path.join(root, 'packages', dir, 'package.json'), 'utf8')) }))
  .filter(({ pkg }) => !pkg.private);

// Publish a package's @pianomg dependencies before the package itself.
const ordered = [];
const visit = (p) => {
  if (ordered.includes(p)) return;
  for (const dep of Object.keys(p.pkg.dependencies ?? {})) {
    const inner = packages.find((q) => q.pkg.name === dep);
    if (inner) visit(inner);
  }
  ordered.push(p);
};
packages.forEach(visit);

const onNpm = (name, version) => {
  try {
    return run('npm', ['view', `${name}@${version}`, 'version'], { stdio: ['ignore', 'pipe', 'ignore'] }) === version;
  } catch {
    return false; // not found (a new package or a new version)
  }
};

const problems = [];
const staged = [];
for (const { dir, pkg } of ordered) {
  const id = `${pkg.name}@${pkg.version}`;
  if (onNpm(pkg.name, pkg.version)) {
    console.log(`- ${id} is already on npm, skipping`);
    continue;
  }
  for (const field of ['description', 'license', 'repository', 'files']) {
    if (!pkg[field]) problems.push(`${id}: package.json has no "${field}"`);
  }
  if (pkg.publishConfig?.access !== 'public') problems.push(`${id}: publishConfig.access must be "public"`);
  if (!fs.existsSync(path.join(dir, 'LICENSE'))) problems.push(`${id}: no LICENSE file`);
  if (!fs.existsSync(path.join(dir, 'README.md'))) problems.push(`${id}: no README.md`);
  if (!fs.existsSync(path.join(dir, 'dist', 'index.js'))) problems.push(`${id}: not built (run pnpm build first)`);

  const before = new Set(fs.readdirSync(outDir));
  run('pnpm', ['pack', '--pack-destination', outDir], { cwd: dir });
  const tarball = fs.readdirSync(outDir).find((f) => !before.has(f));
  const tgz = path.join(outDir, tarball);
  const packedJson = run('tar', ['-xzOf', tgz, 'package/package.json']);
  if (packedJson.includes('workspace:')) problems.push(`${id}: packed package.json still says "workspace:"`);

  const args = ['stage', 'publish', tgz, '--access', 'public'];
  if (publish) args.push('--provenance');
  else args.push('--dry-run');
  console.log(`\n# ${id}`);
  if (!problems.some((p) => p.startsWith(`${id}:`))) {
    console.log(run('npm', args, { stdio: ['ignore', 'pipe', 'inherit'] }));
    staged.push(id);
  }
}

if (problems.length) {
  console.error(`\nProblems found:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(
  staged.length === 0
    ? '\nNothing new to publish.'
    : publish
      ? `\nStaged ${staged.length} package(s). Approve them on npmjs.com (account settings, "Staged Packages" tab) to make them public:\n  ${staged.join('\n  ')}`
      : `\nPractice run passed for ${staged.length} package(s). Nothing was published:\n  ${staged.join('\n  ')}`,
);
