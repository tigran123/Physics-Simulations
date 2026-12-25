#!/usr/bin/env node
// Says what the site is, file by file: the list the service worker (sw.js) keeps its
// copy by, which the server sends as /build.json.
//
//     node tools/build-list.mjs [REVISION]  > somewhere/build.json
//
//     { "build": "3f1c…",              sixteen hex digits of the hash of `files`
//       "rev": "a2bc3e6",              the commit, as deploy.sh names it
//       "made": "2026-12-25T10:00:00Z",
//       "files": { "index.html": "<its SHA-256>", "emrad/js/main.js": "…", … } }
//
// Which files: the ones a deploy copies, and it is rsync that is asked, with the
// deploy's own filter (deploy/rsync-filter) and nothing copied, so that there is one
// word on what the site is and this file has none of its own.  `build` is of the files
// alone, so the same tree listed twice is the same build, and a browser that has it
// fetches nothing.
//
// deploy.sh makes the list and sends it last.  It is never written into the checkout: a
// stale one served from here (tools/serve.sh) would have the worker answer a file that
// has been edited since with its copy of it.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The files a deploy would copy, by rsync's own word, as paths from the root. */
export async function siteFiles() {
  const empty = await mkdtemp(join(tmpdir(), 'site-list-'));
  try {
    const out = execFileSync('rsync', ['-rlt', '--dry-run', '--out-format=%n',
      '--filter=merge deploy/rsync-filter', './', empty + '/'], { cwd: ROOT, encoding: 'utf8' });
    return out.split('\n').filter((line) => line && !line.endsWith('/')).sort();
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
}

/**
 * The list.  `read(path)` gives a file's bytes, the checkout's unless told otherwise:
 * the check (tools/check-app.mjs) lists a site with a file changed, as a deploy would
 * leave it.
 */
export async function buildList({ rev = 'unknown', made = new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
                                  paths = null, read = (path) => readFile(join(ROOT, path)) } = {}) {
  const files = {};
  for (const path of paths || await siteFiles()) files[path] = sha256(await read(path));
  return { build: sha256(JSON.stringify(files)).slice(0, 16), rev, made, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = await buildList({ rev: process.argv[2] });
  process.stdout.write(JSON.stringify(list, null, 1) + '\n');
}
