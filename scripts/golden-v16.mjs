// Gera tests/golden/v16-cases.json correndo o diagCompute() original da v1.6.0
// (recortado de `git show v1.6.0:src/index.html`) sobre os casos de tests/golden/inputs.json.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = execSync('git show v1.6.0:src/index.html', {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
});

function slice(from, to) {
  const a = html.indexOf(from);
  const b = html.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`recorte não encontrado: ${from} … ${to}`);
  return html.slice(a, b);
}

// Constantes DIAG_CFG / DIAG_CTRLS / DIAG_BRANDS (/ DIAG_PAL), até antes do estado de UI (`let diagSections`).
// O bloco intermédio (setLayer, zoom, renderSections, …) é só UI/DOM e não é usado pelo cálculo.
const consts = slice('const DIAG_CFG = {', 'let diagSections');
// signalChainTiles + diagCompute, até antes de wiringOrder.
let compute = slice('function signalChainTiles(', 'function wiringOrder(');

compute = compute.replace(
  /document\.getElementById\('(brandD|redunD|mountD|ctrlD|gapD)'\)\.value/g,
  (_, id) => `inputs.${id}`,
);
compute = compute.replace(/\bdiagSections\b/g, 'inputs.sections');

const text = consts + '\n' + compute;
const leftover = text.indexOf('document.');
if (leftover >= 0) {
  throw new Error('extração incompleta: ' + text.slice(Math.max(0, leftover - 60), leftover + 80));
}

const run = new Function('inputs', text + '\nreturn diagCompute();');

function findNonFinite(v, path) {
  if (typeof v === 'number' && !Number.isFinite(v)) return path;
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const p = findNonFinite(x, `${path}.${k}`);
      if (p) return p;
    }
  }
  return null;
}

const inputs = JSON.parse(readFileSync(join(root, 'tests/golden/inputs.json'), 'utf8'));
const cases = inputs.map((input) => {
  const output = run(input);
  const bad = findNonFinite(output, 'output');
  if (bad) console.warn(`AVISO: ${input.name} tem valor não finito em ${bad}`);
  return { name: input.name, input, output };
});

const out = join(root, 'tests/golden/v16-cases.json');
writeFileSync(out, JSON.stringify(cases, null, 2) + '\n');
console.log(`golden: ${cases.length} casos escritos em tests/golden/v16-cases.json`);
