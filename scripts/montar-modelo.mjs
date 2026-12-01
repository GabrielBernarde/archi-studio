// Monta data/modelo.json a partir de um clone do repositório do coArchi.
// Uso: node scripts/montar-modelo.mjs <pasta-do-clone-coarchi> <saida.json> [usuario/repositorio]
// Formato lido pelo site (WP.SiteSource em workplayer.js):
//   { "commit": { sha, short, repo, branch, author, date, message, url }, "files": { "model/...xml": "<texto>" } }
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

const [, , cloneDir, outFile, repoArg] = process.argv;
if (!cloneDir || !outFile) {
  console.error('Uso: node scripts/montar-modelo.mjs <pasta-do-clone-coarchi> <saida.json> [usuario/repositorio]');
  process.exit(2);
}

const modelDir = join(cloneDir, 'model');
try { if (!statSync(modelDir).isDirectory()) throw 0; } catch {
  console.error(`Pasta model/ não encontrada em ${cloneDir}. Este é o repositório do coArchi?`);
  process.exit(1);
}

const git = (...args) => execFileSync('git', ['-C', cloneDir, ...args], { encoding: 'utf8' }).trim();

function listXml(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...listXml(p));
    else if (e.isFile() && e.name.toLowerCase().endsWith('.xml')) out.push(p);
  }
  return out;
}

const files = {};
for (const p of listXml(modelDir).sort()) {
  const rel = relative(cloneDir, p).split(sep).join('/');
  files[rel] = readFileSync(p, 'utf8').replace(/^﻿/, '');
}

const sha = git('rev-parse', 'HEAD');
const [author, date, message] = git('log', '-1', '--format=%an%x1f%cI%x1f%s').split('\x1f');
let branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch === 'HEAD') branch = process.env.COARCHI_BRANCH || '';
const repo = repoArg || process.env.COARCHI_REPO || '';

const data = {
  commit: { sha, short: sha.slice(0, 7), repo, branch, author, date, message, url: repo ? `https://github.com/${repo}/commit/${sha}` : '' },
  files
};

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(data), 'utf8');
console.log(`OK: ${Object.keys(files).length} arquivos do modelo · commit ${sha.slice(0, 7)} · ${outFile}`);
