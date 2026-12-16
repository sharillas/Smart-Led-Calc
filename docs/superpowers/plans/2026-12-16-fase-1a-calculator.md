# Smart Led Calc 2.0 — Fase 1a (base + Calculator) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir, no ramo `v2`, a base da app 2.0 (Vite + TypeScript, motor de cálculo puro com testes golden gerados da v1.6.0, catálogo JSON, identidade/tokens) e a **Calculator** completa (artboard aprovado), com PDF do plano, PWA e build Tauri com CSP — publicada só em `led.smartvideo.tech/beta/` e como pré-release, nunca em produção.

**Architecture:** App de página única sem framework: `src/core/` é puro (entrada: catálogo + projeto; saída: resultado), `src/ui/` renderiza por DOM direto a partir de um store mínimo, `src/pdf/` desenha com jsPDF a partir do resultado do core. Vite empacota tudo em `dist/` (um `index.html` + JS/CSS com hash, fontes e jsPDF embutidos, sem inline), que a PWA e o Tauri servem tal e qual. O ramo `v2` substitui `src/` da 1.6.0; a 1.6.0 continua em `main` e em produção.

**Tech Stack:** Vite 6, TypeScript 5 (strict), Vitest + happy-dom, Playwright (chromium, só para screenshots/smoke no PC), jsPDF 2, vite-plugin-pwa (Workbox generateSW), @fontsource/rajdhani + @fontsource/manrope, Tauri 2 (updater + opener já existentes), ajv (só em testes, para o schema do catálogo), Node 24 / npm 11 no PC do dono (Windows, PowerShell), git/gh já autenticados.

**Spec:** `docs/superpowers/specs/2026-12-16-smart-led-calc-2-design.md` (mockups vivos: https://claude.ai/artifact/9XrBGv4sXCzJA6JcpH6X2B — artboards "Calculator" e "Identidade final"; os ficheiros-fonte dos artboards estão na sessão de desenho em `/home/claude/mockups/project/Calculator.dc.html` e `Identidade.dc.html`; quando não acessíveis, o artboard aberto no canvas é a referência).

## Global Constraints

- Trabalho no PC do dono via Desktop Commander: repo em `H:\Smart-Led-Calc`, ramo `v2` (criado na Task 0 a partir de `main`). `main` não se toca nesta fase, exceto para o commit do próprio plano.
- Commits só com a identidade do dono (`git config user.name` = `sharillas`); nunca adicionar Claude como autor/co-autor nem "gerado por Claude" em commits, PRs, releases ou ficheiros. Commits por caminho explícito (`git add -- <paths>`; `git commit -m "…" -- <paths>`).
- Chaves fora do repo (`H:\Smart-Led-Calc-Keys`); nunca imprimir valores de segredos.
- **Nada vai para produção**: não tocar em `/var/www/led-calculator` nem no `latest.json` da release final; a publicação é só em `/beta/` e em pré-releases GitHub (`v2.0.0-beta.N`, `prerelease: true`).
- Sem JS/CSS inline em `dist/` (sem `onclick=`, sem `style=` escrito por JS, sem `<style>`/`<script>` inline): a CSP é `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'`.
- Sem rede em runtime: fontes e jsPDF empacotados; nenhum pedido a Google Fonts ou CDN.
- Tile = 0,5 m; 192 px por tile; 9 kg por tile; 230 V; conversão metros→tiles `ceil(m × 2)`; passo dos steppers 0,5 m.
- Regra de ficha: `A total ≤ 16` → "1× ficha 16 A monofásica"; senão primeiro de `[16, 32, 63, 125]` ≥ A da fase mais carregada → "1× ficha N A trifásica"; acima → "Mais de 125 A por fase · dividir em 2 quadros".
- "A por fase" = fase mais carregada com distribuição cíclica CE1+2=L1, CE3+4=L2, CE5+6=L3 (nunca `total/3`).
- Identidade: paleta ardósia, acento ciano, Rajdhani (600/700: título, números grandes, botões) + Manrope (500/600/700/800: resto), título "Smart Led Calc" em caixa normal com "Calc" em ciano, dígitos tabulares. Motion 150/200/300 ms, `cubic-bezier(.16,1,.3,1)`, só `transform`/`opacity`, `prefers-reduced-motion` desliga tudo. Sem tema claro.
- Português de Portugal em toda a UI e PDF; vírgula decimal nos textos (`fmt(54.8, 1)` → `54,8`).
- Calculator cabe em 390×844 sem scroll (verificado por screenshot).
- Versão da fase: `2.0.0-beta.1`; `package.json` é a fonte, sincronizada para `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` por script.

## Review Focus

1. **Metros que não são múltiplos de 0,5** (5,3 m; 2,49 m; e o erro de vírgula flutuante 0,1+0,2): a conversão tem de arredondar antes do `ceil` — 5,3 → 11 tiles, 2,49 → 5 tiles, 0,3 → 1 tile; nunca 0 tiles nem um tile a mais por `5.000000001`. (Task 3)
2. **Fronteiras da ficha**: 16,0 A total → monofásica; 16,01 A → trifásica; fase mais carregada exatamente 32,0 → "32 A"; 125,1 → "dividir em 2 quadros". (Task 4)
3. **Fronteiras das bandas de proporção**: 1,88 inclui 16:9, 1,45 exclui 4:3, 1,66 inclui, 1,2 inclui; em Custom, 1,0 → "mais perto de 4:3", 3,0 → "mais perto de 16:9", 1,55 (a meio) → o mais próximo pelo centro da banda. (Task 3)
4. **Stock exatamente igual aos tiles** (tt = 440 com Traulux Reto): tudo em stock, nenhum tile vermelho, caixa verde; 441 → 1 tile vermelho (o último), "faltam 1 tile" no singular. (Tasks 5 e 7)
5. **Partilhar sem Web Share** (WebView2 no Windows, Firefox): cai para a área de transferência e mostra confirmação; e PDF sem logos carregados (ficheiro em falta) continua a sair, só sem o carimbo gráfico. (Tasks 9 e 10)

---

## Estrutura de ficheiros (ramo `v2`)

```
package.json, vite.config.ts, tsconfig.json, vitest.config.ts, playwright.config.ts
index.html                      ← raiz do Vite (sem inline; só <link>/<script type=module>)
public/                         manifest.webmanifest, icons/*, logos/*.svg (movidos de src/)
src/
  app.ts                        arranque: catálogo, router por hash, nav, tema
  version.ts                    export const APP_VERSION (define do Vite)
  core/
    types.ts                    Catalog, Brand, Controller, Rules, ScreenInput, ProjectInput, ScreenResult, ProjectResult, Plug
    tiles.ts                    tilesFor
    ratio.ts                    ratioInfo
    circuits.ts                 circuitTiles, circuitSizes
    electrical.ts               assignPhases, plugFor
    controllers.ts              controllerUnits
    compute.ts                  compute, computeScreen
  data/
    catalog.json, catalog.schema.json, catalog.ts (getCatalog, brandById, controllerById)
  ui/
    shared/dom.ts               el(), text(), cls()
    shared/format.ts            fmt, fmtInt, plural
    shared/tauri.ts             tauriInvoke, isTauri
    shared/toast.ts             toast
    calculator/store.ts         CalcState, createCalcStore
    calculator/view.ts          mountCalculator
    calculator/stage3d.ts       mountStage, updateStage
    calculator/share.ts         summaryText, shareSummary
    placeholder.ts              página "em breve" para Setup e Draw
  pdf/
    logos.ts                    loadLogos
    header.ts                   pdfHeader, pdfTitleBlock
    plan.ts                     drawPlanPdf, savePlanPdf
  styles/
    tokens.css, base.css, calculator.css, nav.css
scripts/
  golden-v16.mjs                gera tests/golden/v16-cases.json a partir de git show v1.6.0:src/index.html
  sync-version.mjs              package.json → tauri.conf.json + Cargo.toml
  make-icons.mjs                SVG → PNG (PWA) via sharp; `tauri icon` para o resto
tests/
  golden/v16-cases.json, golden/inputs.json
  *.test.ts                     um ficheiro por módulo do core + ui
  e2e/calculator.spec.ts        Playwright: screenshots 390×844 e 1280×800
src-tauri/                      tauri.conf.json (frontendDist ../dist, CSP, versão), icons regenerados
.github/workflows/release.yml   npm test + build antes do tauri-action; prerelease para tags com "-"
```

Ficheiros da 1.6.0 removidos no ramo `v2`: `src/index.html`, `src/sw.js`, `src/manifest.webmanifest`, `src/vendor/**`, `src/icons/**` (regenerados em `public/icons`), `src/logo.svg`; `src/logos/*.svg` passam para `public/logos/`.

---

### Task 0: Ramo `v2`, scaffold Vite + TypeScript + Vitest

**Files:**
- Create: `package.json` (reescrever), `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `index.html`, `src/app.ts`, `src/version.ts`, `src/styles/base.css`, `tests/smoke.test.ts`
- Modify: `.gitignore` (acrescentar `dist/`, `tmp/`, `test-results/`, `playwright-report/`)
- Delete: `src/index.html`, `src/sw.js`, `src/manifest.webmanifest`, `src/logo.svg`, `src/vendor/`, `src/icons/`
- Move: `src/logos/` → `public/logos/`

**Interfaces:**
- Produces: `src/version.ts` → `export const APP_VERSION: string` (valor de `__APP_VERSION__` definido no Vite a partir de `package.json`); scripts npm `dev`, `build`, `preview`, `test`, `test:watch`, `typecheck`, `tauri`.

- [ ] **Step 1: Criar o ramo**

Run (PowerShell, em `H:\Smart-Led-Calc`): `git checkout -b v2 main; git branch --show-current`
Expected: `v2`

- [ ] **Step 2: Reescrever `package.json`**

```json
{
  "name": "smart-led-calc",
  "version": "2.0.0-beta.1",
  "description": "Smart Led Calc - calculadora e preparacao de ecrans LED",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "golden": "node scripts/golden-v16.mjs",
    "sync-version": "node scripts/sync-version.mjs",
    "version": "node scripts/sync-version.mjs && git add src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock",
    "tauri": "tauri"
  }
}
```
Depois: `npm i -D vite typescript vitest happy-dom @tauri-apps/cli@^2` (versões mais recentes; não fixar à mão).

- [ ] **Step 3: `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`**

`tsconfig.json`: `"strict": true, "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler", "lib": ["ES2022","DOM","DOM.Iterable"], "resolveJsonModule": true, "noUncheckedIndexedAccess": true, "types": ["vite/client"], "include": ["src","tests","scripts","vite.config.ts"]`, e `declare const __APP_VERSION__: string` em `src/vite-env.d.ts`.

`vite.config.ts`: `base: process.env.VITE_BASE ?? '/'`, `define: { __APP_VERSION__: JSON.stringify(pkg.version) }`, `build: { target: 'es2022', outDir: 'dist', sourcemap: false }`, `server: { port: 5173, strictPort: true }`.

`vitest.config.ts`: `environment: 'happy-dom'`, `include: ['tests/**/*.test.ts']`.

- [ ] **Step 4: `index.html` mínimo e `src/app.ts`**

`index.html`: `<!doctype html><html lang="pt-PT">` com `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `<meta name="theme-color" content="#2A303A">`, `<title>Smart Led Calc</title>`, `<link rel="stylesheet" href="/src/styles/base.css">` (o Vite reescreve), `<div id="app"></div>`, `<script type="module" src="/src/app.ts"></script>`. Nenhum atributo `style` nem `on*`.

`src/app.ts`: por agora escreve `Smart Led Calc ${APP_VERSION}` em `#app` com `textContent`.

- [ ] **Step 5: Teste de fumo e remoção da 1.6.0**

`tests/smoke.test.ts`: `test('versão exposta', () => expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/))` com `vi.stubGlobal`/`define` em `vitest.config.ts` (`define: { __APP_VERSION__: '"0.0.0-test"' }`).
Apagar e mover os ficheiros listados em **Delete/Move** (`git mv src/logos public/logos`). Atualizar `.gitignore`.

- [ ] **Step 6: Verificar**

Run: `npm test; npm run build; Get-ChildItem dist -Recurse -File | Select-Object Name,Length; Select-String -Path dist/index.html -Pattern 'onclick|style=' `
Expected: 1 teste PASS; `dist/index.html` + `dist/assets/*.js` + `*.css`; a pesquisa por inline não devolve nada.

- [ ] **Step 7: Commit**

```bash
git add -A -- package.json package-lock.json vite.config.ts tsconfig.json vitest.config.ts index.html src tests public .gitignore
git commit -m "v2: scaffold Vite + TypeScript + Vitest; remove monólito 1.6.0" -- package.json package-lock.json vite.config.ts tsconfig.json vitest.config.ts index.html src tests public .gitignore
```

---

### Task 1: Catálogo JSON + schema + loader

**Files:**
- Create: `src/data/catalog.json`, `src/data/catalog.schema.json`, `src/data/catalog.ts`, `src/core/types.ts`
- Test: `tests/catalog.test.ts`

**Interfaces:**
- Produces: tipos em `src/core/types.ts`:
  `Brand { id: string; name: string; short: string; powerW: number; perBox: number; stock: number }`,
  `Controller { id: string; name: string; ports: number; maxTiles: number; default?: boolean }`,
  `Rules { voltage: number; tilesPerPortCap: number; circuitsPerSocapex: number; stackEveryCols: number; pesosPerMeter: number; garrasPerStack: number; pesoKg: number; quadroOptionsA: number[]; plugOptionsA: number[]; singlePhaseMaxA: number; spensPerFrames: number; ratio: { r169: [number, number]; r43: [number, number] } }`,
  `Catalog { version: string; tile: { sizeMm: number; pxPerTile: number; weightKg: number }; brands: Brand[]; controllers: Controller[]; rules: Rules; cables: { id: string; name: string }[] }`;
  `src/data/catalog.ts`: `getCatalog(): Catalog`, `brandById(c: Catalog, id: string): Brand` (lança `Error('marca desconhecida: '+id)`), `controllerById(c, id): Controller`, `defaultController(c): Controller`.

- [ ] **Step 1: Teste falhado**

```ts
import Ajv from 'ajv';
import schema from '../src/data/catalog.schema.json';
import { getCatalog, brandById, defaultController } from '../src/data/catalog';
test('catálogo cumpre o schema', () => {
  const ok = new Ajv({ allErrors: true }).validate(schema, getCatalog());
  expect(ok).toBe(true);
});
test('valores aprovados', () => {
  const c = getCatalog();
  expect(c.brands.map(b => b.id)).toEqual(['reto', 'flex', 'omega', 'uni']);
  expect(brandById(c, 'reto')).toMatchObject({ powerW: 210, perBox: 8, stock: 440 });
  expect(brandById(c, 'uni')).toMatchObject({ powerW: 160, perBox: 6, stock: 80 });
  expect(defaultController(c)).toMatchObject({ id: 'mctrl4k', ports: 16, maxTiles: 128 });
  expect(c.rules).toMatchObject({ voltage: 230, tilesPerPortCap: 16, plugOptionsA: [16, 32, 63, 125], singlePhaseMaxA: 16 });
  expect(() => brandById(c, 'x')).toThrow('marca desconhecida');
});
```

- [ ] **Step 2: Correr e ver falhar** — `npm test -- catalog` → FAIL (módulos inexistentes).

- [ ] **Step 3: Escrever `catalog.json`** exatamente como a secção 6.1 do spec, `catalog.schema.json` (draft-07, `additionalProperties: false` em todos os objetos, `required` completos, `minItems: 1` em brands/controllers, `ratio.r169`/`r43` como arrays de 2 números), `types.ts` e `catalog.ts` (`import catalog from './catalog.json'` tipado com `satisfies Catalog`). `npm i -D ajv`.

- [ ] **Step 4: Correr e ver passar** — `npm test -- catalog` → PASS.

- [ ] **Step 5: Commit** — `git add -- src/data src/core/types.ts tests/catalog.test.ts package.json package-lock.json; git commit -m "core: catálogo JSON com schema e loader" -- src/data src/core/types.ts tests/catalog.test.ts package.json package-lock.json`

---

### Task 2: Golden files gerados da v1.6.0

**Files:**
- Create: `scripts/golden-v16.mjs`, `tests/golden/inputs.json`, `tests/golden/v16-cases.json` (gerado e commitado)
- Test: `tests/golden-script.test.ts`

**Interfaces:**
- Produces: `tests/golden/inputs.json` = array de casos `{ name, brandD: 'reto'|'flex'|'omegapix'|'unillumin', ctrlD: 'mctrl4k'|'mx40pro'|'r5', redunD: 'none'|'ports'|'unit', mountD: 'chao'|'suspenso', gapD: number, sections: { w: number; h: number }[] }`; `tests/golden/v16-cases.json` = array `{ name, input, output }` em que `output` é o objeto devolvido por `diagCompute()` da v1.6.0 (com `secs[]` incluindo `tw, th, tt, perSig, chainSizes, chains, watts, stacks, pesosCount, frames, garras, caixas`, e `chainsMain, portsMain, portsBackup, portsTotal, unitsMain, unitsBackup, units, chainsPerUnit, tilesPerUnit, capacityWarn, chainsPwr, socapex, polvos, watts, ampsTotal, phaseLoads, maxPhaseAmps, assign, quadro, totals, maxCircuitAmps, warnOver16`).

- [ ] **Step 1: Casos de entrada** — `tests/golden/inputs.json` com, pelo menos: `calc-5x3` (reto, mctrl4k, none, chao, 0.5, [{w:5,h:3}]); `calc-7x1` ([{w:7,h:1}]); `tall-8x4.5` ([{w:8,h:4.5}]); `composite-ports` (reto, mctrl4k, ports, chao, 0.5, [1×3, 2×4, 8×4.5, 2×4, 1×3]); `composite-unit` (igual, redunD `unit`); `composite-suspenso` (igual, mountD `suspenso`, redunD `ports`); `uni-6x3-r5` (unillumin, r5, none, chao, 0.5, [{w:6,h:3}]); `omega-10x5-mx40` (omegapix, mx40pro, ports, chao, 1, [{w:10,h:5}]); `flex-440` (flex, mctrl4k, none, chao, 0.5, [{w:22,h:5}]); `calc-0.5x0.5` ([{w:0.5,h:0.5}]).

- [ ] **Step 2: Script de extração** — `scripts/golden-v16.mjs`:
  1. `execSync('git show v1.6.0:src/index.html', { encoding: 'utf8' })`.
  2. Recortar o texto de `const DIAG_CFG = {` até (exclusive) `function wiringOrder(`.
  3. Substituir, por regex, cada `document.getElementById('X').value` por `inputs.X` (X ∈ brandD, redunD, mountD, ctrlD, gapD) e a referência a `diagSections` por `inputs.sections`.
  4. Se o texto resultante ainda contiver `document.` → lançar `Error('extração incompleta: '+trecho)`.
  5. `const run = new Function('inputs', texto + '\nreturn diagCompute();')` (se correr com `ReferenceError` a uma função definida mais abaixo no ficheiro, alargar o recorte até incluir essa função — nunca reescrever lógica à mão); para cada caso de `inputs.json`, `output = run(input)`; escrever `tests/golden/v16-cases.json` com indentação 2.
  Run: `npm run golden; node -e "const c=require('./tests/golden/v16-cases.json'); console.log(c.length, c[0].output.secs[0].chains, c.find(x=>x.name==='tall-8x4.5').output.secs[0].chainSizes)"`
  Expected: `10 5 [18,18,18,18,18,18,18,18]`.

- [ ] **Step 3: Teste que protege o ficheiro gerado** — `tests/golden-script.test.ts`: lê `v16-cases.json`, afirma `calc-5x3` → `secs[0].chains === 5`, `ampsTotal ≈ 54.78`, `phaseLoads[0] ≈ 21.91`, `maxPhaseAmps ≈ 21.91`; `calc-7x1` → `chains 2`, `phaseLoads` ≈ `[25.57, 0, 0]`; `tall-8x4.5` → `warnOver16 === true`, `maxCircuitAmps ≈ 16.43`. (Se algum valor divergir, o golden é que manda: corrigir o teste, não o ficheiro.)
  Run: `npm test -- golden-script` → PASS.

- [ ] **Step 4: Commit** — `git add -- scripts/golden-v16.mjs tests/golden tests/golden-script.test.ts; git commit -m "tests: golden files gerados a partir da v1.6.0" -- scripts/golden-v16.mjs tests/golden tests/golden-script.test.ts`

---

### Task 3: `core/tiles` e `core/ratio`

**Files:**
- Create: `src/core/tiles.ts`, `src/core/ratio.ts`
- Test: `tests/tiles.test.ts`, `tests/ratio.test.ts`

**Interfaces:**
- Produces: `tilesFor(wM: number, hM: number, tile: Catalog['tile']): { tw: number; th: number; tt: number; pxW: number; pxH: number; areaM2: number; weightKg: number }`; `metersToTiles(m: number): number` (= `Math.max(1, Math.ceil(Math.round(m * 1000) / 500))`);
  `ratioInfo(wM: number, hM: number, rules: Rules): { ratio: number; mode: '169' | '43' | 'custom'; nearest: '169' | '43'; exactWidthM: number }` — `nearest` é a banda cujo centro (`(lo+hi)/2`: 1,77 e 1,325) está mais perto de `ratio`; `exactWidthM` = `hM × (16/9 | 4/3)` arredondado ao múltiplo de 0,5 mais próximo.

- [ ] **Step 1: Testes falhados**

```ts
// tiles.test.ts
const tile = { sizeMm: 500, pxPerTile: 192, weightKg: 9 };
test('5×3', () => expect(tilesFor(5, 3, tile)).toEqual({ tw: 10, th: 6, tt: 60, pxW: 1920, pxH: 1152, areaM2: 15, weightKg: 540 }));
test.each([[5.3, 11], [2.49, 5], [0.3, 1], [0.1 + 0.2, 1], [4.5, 9], [0, 1]])('metros %p → %p tiles', (m, t) => expect(metersToTiles(m)).toBe(t));
// ratio.test.ts (rules = getCatalog().rules)
test.each([[5, 3, '169'], [5.64, 3, '169'], [5.67, 3, 'custom'], [4, 3, '43'], [4.35, 3, 'custom'], [3.6, 3, '43'], [3.59, 3, 'custom']])('%p×%p → %p', (w, h, mode) => expect(ratioInfo(w, h, rules).mode).toBe(mode));
test('custom: mais perto', () => {
  expect(ratioInfo(3, 3, rules)).toMatchObject({ mode: 'custom', nearest: '43', exactWidthM: 4 });
  expect(ratioInfo(9, 3, rules)).toMatchObject({ mode: 'custom', nearest: '169', exactWidthM: 5.5 });
  expect(ratioInfo(4.65, 3, rules).nearest).toBe('169'); // 1,55: centro 16:9 (1,77) a 0,22; centro 4:3 (1,325) a 0,225
});
```

- [ ] **Step 2: Correr e ver falhar** — `npm test -- tiles ratio` → FAIL.
- [ ] **Step 3: Implementar** `tiles.ts` e `ratio.ts` com as assinaturas acima (bandas: `r169` inclusiva nos dois extremos; `r43` inclusiva em baixo, exclusiva em cima — como a v1.6.0).
- [ ] **Step 4: Correr e ver passar** — `npm test -- tiles ratio` → PASS.
- [ ] **Step 5: Commit** — `git add -- src/core/tiles.ts src/core/ratio.ts tests/tiles.test.ts tests/ratio.test.ts; git commit -m "core: tiles e proporção" -- src/core/tiles.ts src/core/ratio.ts tests/tiles.test.ts tests/ratio.test.ts`

---

### Task 4: `core/circuits` e `core/electrical`

**Files:**
- Create: `src/core/circuits.ts`, `src/core/electrical.ts`
- Test: `tests/circuits.test.ts`, `tests/electrical.test.ts`

**Interfaces:**
- Produces: `circuitTiles(th: number, cap: number): number` (regra `signalChainTiles` da v1.6.0: `cols = floor(cap/th)`; `cols < 2 && th >= 9 → 2`; `cols < 1 → 1`; devolve `cols × th`); `circuitSizes(tt: number, perCircuit: number): number[]` (`ceil(tt/per)` entradas, última com o resto);
  `assignPhases(circuits: number[] /* tiles por circuito, ordem global */, powerW: number, voltage: number): { amps: number[]; phases: (0|1|2)[]; loads: [number, number, number]; maxPhaseA: number; totalA: number; watts: number; maxCircuitA: number; over16: boolean }` (fase = `floor((i % 6) / 2)`);
  `type Plug = { kind: 'mono' | 'tri' | 'split'; ratingA: number | null; label: string; sub: string }`;
  `plugFor(totalA: number, maxPhaseA: number, circuits: number, rules: Rules): Plug` — labels exatos: `'1× ficha 16 A monofásica'` / `'1× ficha 32 A trifásica'` / `'Mais de 125 A por fase'`; `sub`: `'54,8 A total · 230 V · 5 circuitos'` (mono) / `'21,9 A por fase · 230 V · 5 circuitos'` (tri) / `'dividir em 2 quadros · 130,2 A por fase'` (split). O core não importa UI: `fmt` vive em `src/core/format.ts` (`fmt(n: number, d = 1): string`, vírgula decimal, sem separador de milhares) e `src/ui/shared/format.ts` reexporta-o.

- [ ] **Step 1: Testes falhados**

```ts
// circuits.test.ts
test.each([[6, 12], [8, 16], [9, 18], [10, 20], [16, 16], [17, 34], [1, 16], [3, 15]])('th %p → %p tiles/circuito', (th, n) => expect(circuitTiles(th, 16)).toBe(n));
test('tamanhos', () => { expect(circuitSizes(60, 12)).toEqual([12, 12, 12, 12, 12]); expect(circuitSizes(28, 16)).toEqual([16, 12]); expect(circuitSizes(1, 16)).toEqual([1]); });
// electrical.test.ts
test('5×3 reto: fases cíclicas', () => {
  const r = assignPhases([12, 12, 12, 12, 12], 210, 230);
  expect(r.phases).toEqual([0, 0, 1, 1, 2]);
  expect(r.loads.map(x => +x.toFixed(2))).toEqual([21.91, 21.91, 10.96]);
  expect(+r.totalA.toFixed(2)).toBe(54.78); expect(r.over16).toBe(false);
});
test('18 tiles por circuito passa 16 A', () => expect(assignPhases([18], 210, 230).over16).toBe(true));
test.each([
  [16, 16, 'mono', 16, '1× ficha 16 A monofásica'],
  [16.01, 16.01, 'tri', 16, '1× ficha 16 A trifásica'],
  [54.78, 21.91, 'tri', 32, '1× ficha 32 A trifásica'],
  [54.78, 32, 'tri', 32, '1× ficha 32 A trifásica'],
  [200, 63.01, 'tri', 125, '1× ficha 125 A trifásica'],
  [400, 125.1, 'split', null, 'Mais de 125 A por fase'],
])('ficha %p/%p', (tot, max, kind, rating, label) => expect(plugFor(tot, max, 5, rules)).toMatchObject({ kind, ratingA: rating, label }));
test('sub-linhas', () => {
  expect(plugFor(12.3, 12.3, 1, rules).sub).toBe('12,3 A total · 230 V · 1 circuito');
  expect(plugFor(54.78, 21.91, 5, rules).sub).toBe('21,9 A por fase · 230 V · 5 circuitos');
  expect(plugFor(400, 130.2, 20, rules).sub).toBe('dividir em 2 quadros · 130,2 A por fase');
});
```

- [ ] **Step 2: Correr e ver falhar.**
- [ ] **Step 3: Implementar** `src/core/format.ts` (`fmt`, `plural(n, 'circuito', 'circuitos')`), `circuits.ts`, `electrical.ts`.
- [ ] **Step 4: Correr e ver passar** — `npm test -- circuits electrical` → PASS.
- [ ] **Step 5: Commit** — `git add -- src/core/circuits.ts src/core/electrical.ts src/core/format.ts tests/circuits.test.ts tests/electrical.test.ts; git commit -m "core: circuitos, fases e ficha de energia" -- src/core/circuits.ts src/core/electrical.ts src/core/format.ts tests/circuits.test.ts tests/electrical.test.ts`

---

### Task 5: `core/controllers` + `core/compute` validados pelos golden

**Files:**
- Create: `src/core/controllers.ts`, `src/core/compute.ts`
- Test: `tests/controllers.test.ts`, `tests/compute-golden.test.ts`, `tests/compute.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4; `tests/golden/v16-cases.json`.
- Produces:
  `controllerUnits(circuits: number[], tt: number, ctrl: Controller, redundancy: 'none'|'ports'|'unit'): { portsMain: number; portsBackup: number; portsTotal: number; unitsMain: number; unitsBackup: number; units: number; chainsPerUnit: number[]; tilesPerUnit: number[]; capacityWarn: boolean }` — reproduz `diagCompute` da v1.6.0 (unidades main por portas, distribuição equilibrada com `for(;;)` até caber em `ctrl.ports`, aviso quando `tilesPerUnit[u] > ctrl.maxTiles`, backup = 1 por main se `redundancy === 'unit'`, portas backup = portas main se `'ports'`);
  `type ScreenInput = { wM: number; hM: number }`; `type ProjectInput = { brandId: string; controllerId: string; mount: 'chao' | 'suspenso'; redundancy: 'none' | 'ports' | 'unit'; gapM: number; screens: ScreenInput[] }`;
  `type ScreenResult = { wM, hM, tw, th, tt, pxW, pxH, areaM2, weightKg, perCircuit, circuitSizes: number[], circuits: number, stacks, frames, garras, caixas, pesosCount }`;
  `type ProjectResult = { screens: ScreenResult[]; tt: number; weightKg: number; circuits: number[]; electrical: ReturnType<typeof assignPhases>; plug: Plug; controller: ReturnType<typeof controllerUnits> & { ctrl: Controller }; socapex: number; polvos: number; stock: { brand: Brand; ok: boolean; missing: number } }`;
  `compute(p: ProjectInput, c: Catalog): ProjectResult`;
  `computeScreen(wM: number, hM: number, brandId: string, c: Catalog): ProjectResult & { ratio: ReturnType<typeof ratioInfo> }` (= `compute` com um ecrã, `controllerId` = default, `mount: 'chao'`, `redundancy: 'none'`, `gapM: 0.5`).

- [ ] **Step 1: Teste golden** — `tests/compute-golden.test.ts`: para cada caso de `v16-cases.json`, construir `ProjectInput` (mapa `brandD→brandId`: reto→reto, flex→flex, omegapix→omega, unillumin→uni; `ctrlD` igual; `mountD` igual; `redunD` igual) e afirmar, com `toBeCloseTo(…, 6)` nos números reais:
  - por ecrã `i`: `tw, th, tt, circuitSizes (=chainSizes), circuits (=chains), stacks, frames, garras, caixas, pesosCount`;
  - `circuits.length === chainsMain`, `controller.{portsMain, portsBackup, portsTotal, unitsMain, unitsBackup, units, chainsPerUnit, tilesPerUnit, capacityWarn}`;
  - `electrical.{watts, totalA(=ampsTotal), loads(=phaseLoads), maxPhaseA(=maxPhaseAmps), maxCircuitA(=maxCircuitAmps), over16(=warnOver16)}`, `electrical.phases[i] === assign[i].phase`;
  - `socapex`, `polvos`, `tt`.
  **Não** comparar `quadro` (o spec substituiu-o pela ficha) nem `totals` além dos campos acima.
- [ ] **Step 2: Testes unitários** — `tests/compute.test.ts`: `computeScreen(5,3,'reto',c)` → `plug.label === '1× ficha 32 A trifásica'`, `controller.unitsMain === 1`, `stock.ok === true`, `ratio.mode === '169'`; `computeScreen(22,5,'reto',c)` (44×10 = 440 tiles) → `stock.ok true, missing 0`; `(22,5.5)` (484 tiles) → `missing 44`; `computeScreen(1,1,'uni',c)` → `plug.kind === 'mono'`; `tests/controllers.test.ts`: `controllerUnits(Array(17).fill(8), 136, mctrl4k, 'none')` → `unitsMain 2`, `chainsPerUnit [9, 8]`, `tilesPerUnit [72, 64]`, `capacityWarn false`, `portsBackup 0`; com `'ports'` → `portsBackup 17`, `portsTotal 34`; com `'unit'` → `unitsBackup === unitsMain` e `units === unitsMain + unitsBackup`. (Se algum valor divergir do golden `composite-unit`/`composite-ports`, o golden manda.)
- [ ] **Step 3: Correr e ver falhar.**
- [ ] **Step 4: Implementar** `controllers.ts` e `compute.ts` (lógica de `stacks/frames/garras/caixas/pesosCount/socapex/polvos` copiada da v1.6.0: `stackCols = max(1, ceil(tw/stackEveryCols))`, `stackRows = max(1, ceil(hM))`, `stacks = stackCols×stackRows`, `pesosCount = stackCols×pesosPerMeter×stackRows`, `frames = tw`, `garras = stacks×garrasPerStack`, `caixas = ceil(tt/perBox)`, `socapex = ceil(circuits/circuitsPerSocapex)`, `polvos = socapex`). `stock.missing = max(0, tt − brand.stock)`.
- [ ] **Step 5: Correr e ver passar** — `npm test` → tudo PASS (incl. golden: 10 casos).
- [ ] **Step 6: Commit** — `git add -- src/core tests/controllers.test.ts tests/compute-golden.test.ts tests/compute.test.ts; git commit -m "core: controladoras e compute validados pelos golden da v1.6.0" -- src/core tests/controllers.test.ts tests/compute-golden.test.ts tests/compute.test.ts`

---

### Task 6: Tokens, fontes, shell da app (cabeçalho, nav, router) e screenshots

**Files:**
- Create: `src/styles/tokens.css`, `src/styles/nav.css`, `src/ui/shared/dom.ts`, `src/ui/shared/format.ts`, `src/ui/shared/toast.ts`, `src/ui/placeholder.ts`, `public/icons/icon.svg`, `playwright.config.ts`, `tests/e2e/shell.spec.ts`
- Modify: `src/app.ts`, `src/styles/base.css`, `index.html`
- Test: `tests/dom.test.ts`, `tests/format.test.ts`

**Interfaces:**
- Produces: `el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, string | boolean | ((e: Event) => void)>, ...children: (Node | string)[]): HTMLElementTagNameMap[K]` (atributos `class`, `aria-*`, `data-*`, `type`, `href`; chaves `onClick`/`onInput`/`onPointerDown` viram `addEventListener`); `fmt`/`fmtInt`/`plural` (reexport de `core/format` + `fmtInt(n)` com um espaço normal (U+0020) como separador de milhares: `fmtInt(1920)` → `'1 920'`); `toast(msg: string, ms = 2000)`; `mountPlaceholder(root: HTMLElement, title: 'Setup' | 'Draw')`; rotas `#calculator` (defeito), `#setup`, `#draw`; variáveis CSS em `tokens.css`: `--bg:#2A303A; --panel:#353C48; --panel2:#3E4654; --stage:#1B2028; --border:#46505E; --border2:#55606F; --text:#F1F4F8; --text2:#AEB7C4; --accent:#36C5D9; --on-accent:#0A1F24; --tile:#EAF4FD; --tile-grad:linear-gradient(#FFFFFF,#DCE8F3); --err:#E5484D; --err-bg:#4A2328; --err-border:#8A3A45; --err-text:#FF9FB0; --ok:#3DBE78; --ok-bg:#223A2E; --ok-border:#2F6A4A; --ok-text:#8FE0A9; --font-display:'Rajdhani'; --font-body:'Manrope'; --m150:150ms; --m200:200ms; --m300:300ms; --ease:cubic-bezier(.16,1,.3,1)`; `@media (prefers-reduced-motion: reduce) { * { transition-duration: 0ms !important; animation: none !important } }`.

- [ ] **Step 1: Testes falhados** — `tests/format.test.ts` (`fmt(54.78) === '54,8'`, `fmt(12, 0) === '12'`, `fmtInt(1920) === '1 920'`, `plural(1,'tile','tiles') === '1 tile'`); `tests/dom.test.ts` (`el('button', { class: 'x', onClick: spy }, 'ok')` → `click()` chama `spy`, `className === 'x'`, `textContent === 'ok'`; nenhum atributo `on*`/`style` no HTML: `expect(node.outerHTML).not.toMatch(/ on\w+=| style=/)`).
- [ ] **Step 2: Correr e ver falhar.**
- [ ] **Step 3: Implementar** `dom.ts`, `format.ts`, `toast.ts` (div `role="status"` com classe `toast` e `toast--on`, só opacity/transform). `npm i -D @fontsource/rajdhani @fontsource/manrope`; em `app.ts` importar `@fontsource/rajdhani/600.css`, `/700.css`, `@fontsource/manrope/500.css`, `/600.css`, `/700.css`, `/800.css`, depois `tokens.css`, `base.css`, `nav.css`. `base.css`: `html,body{background:var(--bg);color:var(--text);font-family:var(--font-body),system-ui;font-variant-numeric:tabular-nums}`, botões sem outline só com `:focus-visible` (anel 2 px ciano), `.btn-primary{background:var(--accent);color:var(--on-accent)}` sólido.
  Shell: cabeçalho `<header class="hdr">` com ícone (SVG inline em `public/icons/icon.svg` via `<img>`), `<h1 class="brand">Smart Led <span class="brand__accent">Calc</span></h1>`, chip `P2.6 · 500 × 500 mm`; `<main id="view">`; `<nav class="tabs" aria-label="Modos">` com três `<a href="#calculator|#setup|#draw">` (classe `tabs__item--on` na ativa; em `≥ 900px` a nav passa para o cabeçalho e `main` fica centrado com `max-width: 480px` quando a rota é `#calculator`). Router: `window.addEventListener('hashchange', render)`; `#setup`/`#draw` → `mountPlaceholder` ("Setup chega na fase 1b." / "Draw chega na fase 2.").
  Ícone: `public/icons/icon.svg` conforme spec §5 (grelha 3×3, cantos branco/ciano/vermelho/verde, fundo #1B2028, raio 28/128).
- [ ] **Step 4: Playwright** — `npm i -D @playwright/test; npx playwright install chromium`. `playwright.config.ts`: `webServer: { command: 'npm run dev', port: 5173, reuseExistingServer: true }`, `use: { baseURL: 'http://localhost:5173' }`, `outputDir: 'tmp/pw'`. `tests/e2e/shell.spec.ts`: viewport 390×844 abre `/#calculator`, afirma `h1` contém `Smart Led Calc`, `page.screenshot({ path: 'tmp/screens/shell-390.png' })`; o mesmo em 1280×800. Run: `npx playwright test tests/e2e/shell.spec.ts` → PASS; abrir `tmp/screens/shell-390.png` com Desktop Commander `read_file` e confirmar cabeçalho + nav com o aspeto do artboard.
- [ ] **Step 5: Verificar fontes e inline** — `npm run build; Select-String -Path dist/assets/*.css -Pattern 'fonts.googleapis|fonts.gstatic'` → nada; `Get-ChildItem dist/assets -Filter *.woff2 | Measure-Object` → ≥ 6 ficheiros.
- [ ] **Step 6: Commit** — `git add -- src public playwright.config.ts tests/e2e tests/dom.test.ts tests/format.test.ts package.json package-lock.json .gitignore; git commit -m "ui: tokens ardósia, fontes embutidas, shell e navegação" -- src public playwright.config.ts tests/e2e tests/dom.test.ts tests/format.test.ts package.json package-lock.json .gitignore`

---

### Task 7: Calculator — store e vista (sem palco 3D)

**Files:**
- Create: `src/ui/calculator/store.ts`, `src/ui/calculator/view.ts`, `src/styles/calculator.css`
- Modify: `src/app.ts` (rota `#calculator` → `mountCalculator`)
- Test: `tests/calculator-store.test.ts`, `tests/calculator-view.test.ts`, `tests/e2e/calculator.spec.ts`

**Interfaces:**
- Consumes: `computeScreen` (Task 5), `el/fmt/toast` (Task 6).
- Produces: `type CalcState = { wM: number; hM: number; brandId: string }`; `createCalcStore(initial?: Partial<CalcState>): { get(): CalcState; set(p: Partial<CalcState>): void; step(k: 'wM' | 'hM', dir: 1 | -1): void; subscribe(fn: (s: CalcState) => void): () => void }` — limites `0.5 ≤ wM ≤ 30`, `0.5 ≤ hM ≤ 15`, passo 0,5, valores arredondados a 0,5; defeito `{ wM: 5, hM: 3, brandId: 'reto' }`; `mountCalculator(root: HTMLElement, deps: { catalog: Catalog; store?: ReturnType<typeof createCalcStore> }): { destroy(): void }`. IDs/classes estáveis para testes e para a Task 8: `#calc-stage` (contentor do palco, vazio nesta task), `#calc-tiles` (número grande), `#calc-res`, `#calc-dims`, `.ratio-chip[data-mode]`, `#calc-ratio-hint`, `.brand-btn[data-brand]` com `.brand-btn__stock`, `#calc-w`, `#calc-h`, botões `[data-step="w-"|"w+"|"h-"|"h+"]`, `.stat[data-k="kg|kw|a|ctrl"] .stat__v`, `#calc-plug` (classes `box--ok`/`box--err`), `#calc-plug-main`, `#calc-plug-sub`, `#calc-stock`, `#btn-share`, `#btn-save` (desativado: `title="Guardar projeto chega com o Setup (fase 1b)"`), `#btn-pdf`.

- [ ] **Step 1: Testes falhados**

```ts
// calculator-store.test.ts
test('passos e limites', () => {
  const s = createCalcStore(); s.step('wM', 1); expect(s.get().wM).toBe(5.5);
  s.set({ wM: 0.3 }); expect(s.get().wM).toBe(0.5); s.set({ hM: 99 }); expect(s.get().hM).toBe(15); s.set({ wM: 5.3 }); expect(s.get().wM).toBe(5.5);
});
// calculator-view.test.ts (happy-dom, catálogo real)
test('5×3 reto', () => {
  const root = document.createElement('div'); mountCalculator(root, { catalog });
  expect(root.querySelector('#calc-tiles')!.textContent).toBe('60');
  expect(root.querySelector('#calc-res')!.textContent).toBe('1 920 × 1 152 px');
  expect(root.querySelector('.ratio-chip[data-mode="169"]')!.classList.contains('ratio-chip--on')).toBe(true);
  expect(root.querySelector('#calc-ratio-hint')!.textContent).toBe('ratio 1,667 · 16:9 exato');
  expect(root.querySelector('.stat[data-k="a"] .stat__v')!.textContent).toBe('21,9 A');
  expect(root.querySelector('#calc-plug-main')!.textContent).toBe('1× ficha 32 A trifásica');
  expect(root.querySelector('#calc-plug')!.classList.contains('box--ok')).toBe(true);
  expect(root.querySelector('#calc-stock')!.textContent).toBe('stock 440 ✓');
  expect(root.querySelectorAll('.brand-btn').length).toBe(4);
  expect(root.querySelector('.brand-btn[data-brand="uni"] .brand-btn__stock')!.textContent).toBe('stock 80 ✓');
});
test('custom e falta de stock', () => {
  const store = createCalcStore({ wM: 9, hM: 3, brandId: 'uni' }); const root = document.createElement('div'); mountCalculator(root, { catalog, store });
  expect(root.querySelector('#calc-ratio-hint')!.textContent).toBe('ratio 3,000 · mais perto de 16:9 (5,5 × 3,0 m)');
  expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 28 tiles');
  expect(root.querySelector('#calc-plug')!.classList.contains('box--err')).toBe(true);
  store.set({ wM: 22, hM: 5, brandId: 'reto' }); expect(root.querySelector('#calc-stock')!.textContent).toBe('stock 440 ✓');
  store.set({ hM: 5.5 }); expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 44 tiles');
  store.set({ wM: 0.5, hM: 0.5, brandId: 'uni' }); expect(root.querySelector('#calc-plug-main')!.textContent).toBe('1× ficha 16 A monofásica');
});
test('botões', () => {
  const root = document.createElement('div'); mountCalculator(root, { catalog });
  (root.querySelector('[data-step="w+"]') as HTMLButtonElement).click(); expect(root.querySelector('#calc-w')!.textContent).toBe('5,5');
  (root.querySelector('.brand-btn[data-brand="omega"]') as HTMLButtonElement).click(); expect(root.querySelector('.stat[data-k="kw"] .stat__v')!.textContent).toBe('10,6 kW');
  expect(root.innerHTML).not.toMatch(/ on\w+=| style=/);
});
```
(Formatos: `#calc-dims` = `'5,0 × 3,0 m · 15,0 m²'`; stats `'540 kg'`, `'12,6 kW'`, `'21,9 A'`, `'1×'` com rótulo `ctrl.name.replace(/^NovaStar /, '')` = `MCTRL 4K`; `#calc-brand-info` (à direita dos botões de marca) = `'210 W/tile · 8 por caixa'` para Reto e `'160 W/tile · 6 por caixa'` para Unillumin — acrescentar as duas asserções ao teste `5×3 reto` e ao `custom e falta de stock`; plural `'faltam 1 tile'` → usar `plural`.)

- [ ] **Step 2: Correr e ver falhar.**
- [ ] **Step 3: Implementar** `store.ts`, `view.ts` (render completo na montagem; em cada mudança atualiza só textos/classes dos nós guardados — nada de `innerHTML` por atualização), `calculator.css` segundo o artboard: cartão do palco `flex-shrink:0` com altura fixa (~300 px em 844), linha de números em fluxo normal, chips de proporção, botões de marca 2×2 (nome em cima, stock em baixo), steppers com botões ≥ 44 px, faixa de 4 stats, caixa de energia (`box--ok`/`box--err`), rodapé com `Partilhar resumo` (primário), `Guardar projeto` (desativado), `PDF` (secundário, ícone de documento). Botões ao premir: `transform: scale(.95)` em `var(--m150)`. O `#calc-stage` fica vazio (Task 8).
- [ ] **Step 4: Correr e ver passar** — `npm test -- calculator` → PASS.
- [ ] **Step 5: Screenshot 390×844** — `tests/e2e/calculator.spec.ts`: abre `/#calculator` a 390×844, afirma `document.documentElement.scrollHeight <= 844` e que `#btn-share` está dentro do viewport (`boundingBox().y + height <= 844`); guarda `tmp/screens/calc-390.png` e `calc-1280.png`. Run: `npx playwright test tests/e2e/calculator.spec.ts` → PASS; ver os PNG com `read_file` e comparar com o artboard "Calculator" (ordem das secções, cores, tamanhos). Corrigir CSS até bater.
- [ ] **Step 6: Commit** — `git add -- src/ui/calculator/store.ts src/ui/calculator/view.ts src/styles/calculator.css src/app.ts tests/calculator-store.test.ts tests/calculator-view.test.ts tests/e2e/calculator.spec.ts; git commit -m "calculator: store e vista completa (sem palco)" -- src/ui/calculator/store.ts src/ui/calculator/view.ts src/styles/calculator.css src/app.ts tests/calculator-store.test.ts tests/calculator-view.test.ts tests/e2e/calculator.spec.ts`

---

### Task 8: Palco 3D (CSS transforms) com stagger, tiles vermelhos e tween do número

**Files:**
- Create: `src/ui/calculator/stage3d.ts`, `src/styles/stage.css`
- Modify: `src/ui/calculator/view.ts` (monta o palco em `#calc-stage`; tween em `#calc-tiles`)
- Test: `tests/stage3d.test.ts`, `tests/e2e/calculator.spec.ts` (screenshot extra)

**Interfaces:**
- Consumes: `ScreenResult` (tw, th, tt), `stock.missing`.
- Produces: `mountStage(root: HTMLElement): { update(tw: number, th: number, lit: number): void; destroy(): void }` — `lit` = nº de tiles em stock (`tt − missing`); tiles com índice `≥ lit` levam classe `tile--over` (gradiente `#F0626A→#C83A40`); escala `scale = Math.min(42, 300 / tw, 140 / th)` px por tile; parede com `perspective: 800px`, `transform: rotateY(-24deg) rotateX(5deg)`, moldura, `box-shadow` projetada, mancha de luz no chão (`.stage__glow`), reflexo (`.stage__reflect`, cópia invertida com máscara de opacidade), sem barra de truss; tiles novos entram com `opacity 0 → 1` e `transform: scale(.6) → 1` em `var(--m200)` com `transition-delay = min(i_novo × 6ms, 280ms)`; `tweenNumber(elm: HTMLElement, from: number, to: number, ms = 300)` com `requestAnimationFrame` (salta direto para `to` com `prefers-reduced-motion`).

- [ ] **Step 1: Testes falhados** — `tests/stage3d.test.ts`: `mountStage(root).update(10, 6, 60)` → `root.querySelectorAll('.tile').length === 60`, nenhum `.tile--over`; `update(10, 6, 58)` → 2 `.tile--over` e são os dois últimos; `update(4, 2, 8)` → 8 tiles (nós removidos, não escondidos). Dimensões da grelha: a única escrita de estilo por JS permitida é `elm.style.setProperty('--tw' | '--th' | '--scale', valor)` — variáveis CSS via CSSOM, que a CSP `style-src 'self'` aceita (o que ela bloqueia é o atributo `style` em HTML e `setAttribute('style', …)`); o CSS usa `grid-template-columns: repeat(var(--tw), calc(var(--scale) * 1px))`. O teste afirma `expect(root.innerHTML).not.toMatch(/ on\w+=/)` e que qualquer atributo `style` serializado contém só propriedades `--*`: `for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(\s*--[\w-]+:\s*[^;]+;?)*\s*$/)`. A Task 12 confirma com a CSP real que não há violações.

- [ ] **Step 2: Correr e ver falhar.**
- [ ] **Step 3: Implementar** `stage3d.ts` + `stage.css`; integrar em `view.ts` (chamar `update` em cada mudança; `tweenNumber` no `#calc-tiles`).
- [ ] **Step 4: Correr e ver passar** — `npm test -- stage3d calculator` → PASS.
- [ ] **Step 5: Screenshot e vídeo-curto** — acrescentar a `calculator.spec.ts`: a 390×844, screenshot após `page.waitForTimeout(600)` → `tmp/screens/calc-stage.png`; clicar 3× em `[data-step="w+"]` e screenshot a 100 ms → `calc-stage-grow.png`; `page.emulateMedia({ reducedMotion: 'reduce' })` e confirmar que o número final aparece imediatamente. Ver os PNG: perspetiva, sombra, mancha de luz, reflexo, nada cortado dentro do cartão, "60" fora da caixa 3D.
- [ ] **Step 6: Commit** — `git add -- src/ui/calculator src/styles/stage.css tests/stage3d.test.ts tests/e2e/calculator.spec.ts; git commit -m "calculator: palco 3D com stagger, stock a vermelho e tween do número" -- src/ui/calculator src/styles/stage.css tests/stage3d.test.ts tests/e2e/calculator.spec.ts`

---

### Task 9: Partilhar resumo (Web Share com fallback para a área de transferência)

**Files:**
- Create: `src/ui/calculator/share.ts`
- Modify: `src/ui/calculator/view.ts` (`#btn-share`)
- Test: `tests/share.test.ts`

**Interfaces:**
- Produces: `summaryText(r: ReturnType<typeof computeScreen>): string`; `shareSummary(text: string, nav: Pick<Navigator, 'share' | 'clipboard'> = navigator): Promise<'shared' | 'copied' | 'failed'>`.

- [ ] **Step 1: Testes falhados**

```ts
test('texto do resumo 5×3 reto', () => {
  expect(summaryText(computeScreen(5, 3, 'reto', catalog))).toBe([
    'Smart Led Calc — ecrã LED',
    'Medidas: 5,0 × 3,0 m (15,0 m²) · 16:9 exato',
    'Tiles: 60 (10 × 6) · Resolução: 1 920 × 1 152 px',
    'Marca: Traulux T-Rent Reto · stock 440 ✓',
    'Peso: 540 kg · Potência: 12,6 kW · 54,8 A total · 21,9 A por fase',
    'Energia: 1× ficha 32 A trifásica · 5 circuitos · 230 V',
    'Controladora: 1× NovaStar MCTRL 4K',
  ].join('\n'));
});
test('custom e falta', () => expect(summaryText(computeScreen(9, 3, 'uni', catalog))).toContain('mais perto de 16:9 (5,5 × 3,0 m)') && expect(summaryText(computeScreen(9, 3, 'uni', catalog))).toContain('faltam 28 tiles'));
test('share → shared; sem share → copied; ambos falham → failed', async () => {
  expect(await shareSummary('x', { share: async () => {}, clipboard: { writeText: async () => {} } as any })).toBe('shared');
  expect(await shareSummary('x', { share: undefined as any, clipboard: { writeText: async () => {} } as any })).toBe('copied');
  expect(await shareSummary('x', { share: async () => { throw new Error('AbortError'); }, clipboard: { writeText: async () => { throw new Error(); } } as any })).toBe('failed');
});
```
- [ ] **Step 2: Correr e ver falhar.** — [ ] **Step 3: Implementar** `share.ts`; em `view.ts`, `#btn-share` → `shareSummary(summaryText(r))` e `toast('Resumo copiado')` / `toast('Não foi possível partilhar')` conforme o resultado.
- [ ] **Step 4: Correr e ver passar** — `npm test -- share` → PASS.
- [ ] **Step 5: Commit** — `git add -- src/ui/calculator/share.ts src/ui/calculator/view.ts tests/share.test.ts; git commit -m "calculator: partilhar resumo com fallback para clipboard" -- src/ui/calculator/share.ts src/ui/calculator/view.ts tests/share.test.ts`

---

### Task 10: PDF do plano (jsPDF) com cabeçalho na nova identidade

**Files:**
- Create: `src/pdf/logos.ts`, `src/pdf/header.ts`, `src/pdf/plan.ts`
- Modify: `src/ui/calculator/view.ts` (`#btn-pdf` → `import('../../pdf/plan')` dinâmico)
- Test: `tests/pdf-plan.test.ts`

**Interfaces:**
- Produces: `loadLogos(): Promise<{ redondo: string | null; banner: string | null }>` (SVG → PNG data-URL via `<canvas>`; `null` se falhar o fetch ou não houver canvas); `pdfHeader(pdf: jsPDF, title: string, subtitle: string, pageW: number): void` (lockup: quadrado 3×3 desenhado com `rect`s na paleta do ícone + "Smart Led " a `#1A1815` e "Calc" a `#0E9AAB`, Helvetica bold 12); `pdfTitleBlock(pdf, pageW, pageH, projName, pageNum, totalPages, scale, logos)` (porta de `pdfTitleBlock` da 1.6.0; sem logos desenha só texto); `drawPlanPdf(pdf: jsPDF, r: ReturnType<typeof computeScreen>, projName: string, logos: Awaited<ReturnType<typeof loadLogos>>): void` (porta de `drawCalcPlanPDF` da 1.6.0: A4 paisagem, moldura dupla, cota horizontal e vertical com setas, "ECRAN 1", `px`, `tiles (tw×th)`, escala `1:N`); `savePlanPdf(r, projName): Promise<void>` (`new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })`, nome `Smart-Led-Calc_Plano_<nome-slug>.pdf`).

- [ ] **Step 1: Teste falhado** — `tests/pdf-plan.test.ts` (ambiente `node`, `// @vitest-environment node`): `const pdf = new jsPDF({...}); drawPlanPdf(pdf, computeScreen(5,3,'reto',catalog), 'Teste', { redondo: null, banner: null }); const out = pdf.output('arraybuffer'); expect(out.byteLength).toBeGreaterThan(2000); expect(pdf.getNumberOfPages()).toBe(1);` e um segundo teste com `computeScreen(0.5, 0.5, 'uni', catalog)` sem lançar.
- [ ] **Step 2: Correr e ver falhar** (`npm i jspdf` antes; `npm test -- pdf-plan`).
- [ ] **Step 3: Implementar** os três ficheiros (cores do papel da 1.6.0 mantidas: moldura `26,24,21`, cotas `60,55,48`, ecrã `225,237,251`); em `view.ts`, `#btn-pdf` faz `const { savePlanPdf } = await import('../../pdf/plan')` (chunk separado) e `toast('PDF gerado')`; nome do projeto nesta fase é sempre `'(sem nome)'` (o nome entra com a folha "Guardar projeto" na 1b).
- [ ] **Step 4: Correr e ver passar** — `npm test -- pdf-plan` → PASS; `npm run build` → `dist/assets/` tem um chunk `plan-*.js` separado com o jsPDF.
- [ ] **Step 5: Verificação visual** — no Playwright (`calculator.spec.ts`), clicar `#btn-pdf` com `page.waitForEvent('download')`, guardar em `tmp/screens/plano.pdf`; abrir com Desktop Commander (`read_file` do PDF) e confirmar moldura, cabeçalho "Smart Led Calc", cotas `5,0 m`/`3,0 m`, carimbo.
- [ ] **Step 6: Commit** — `git add -- src/pdf src/ui/calculator/view.ts tests/pdf-plan.test.ts tests/e2e/calculator.spec.ts package.json package-lock.json; git commit -m "pdf: plano do ecrã com cabeçalho na nova identidade" -- src/pdf src/ui/calculator/view.ts tests/pdf-plan.test.ts tests/e2e/calculator.spec.ts package.json package-lock.json`

---

### Task 11: PWA (manifest, ícones, service worker) e página offline

**Files:**
- Create: `public/manifest.webmanifest`, `scripts/make-icons.mjs`, `public/icons/icon-{128,192,256,512}.png`, `public/icons/apple-touch-icon.png`, `public/icons/maskable-512.png`
- Modify: `vite.config.ts` (vite-plugin-pwa), `index.html` (`<link rel="manifest">`, `apple-touch-icon`, favicon SVG), `src/app.ts` (registo do SW com `registerType: 'autoUpdate'` e toast "Nova versão instalada" no `onNeedRefresh` → `updateSW(true)`)
- Test: `tests/e2e/pwa.spec.ts`

**Interfaces:**
- Produces: `dist/sw.js` gerado (Workbox `generateSW`, `globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}']`, `navigateFallback: '<base>index.html'`, `cleanupOutdatedCaches: true`, `skipWaiting`+`clientsClaim`), `scope`/`start_url` = `base` do Vite (`/` ou `/beta/`); manifest: `name: 'Smart Led Calc'`, `short_name: 'Led Calc'`, `theme_color: '#2A303A'`, `background_color: '#2A303A'`, `display: 'standalone'`, `lang: 'pt-PT'`, ícones 192/512 + maskable.

- [ ] **Step 1: Ícones** — `npm i -D vite-plugin-pwa sharp`; `scripts/make-icons.mjs` rasteriza `public/icons/icon.svg` para os PNG listados (maskable com margem de 10 %); `npx tauri icon public/icons/icon.svg` regenera `src-tauri/icons/*` (ver a 16 px: tiles sem gap — se o SVG a 16 px perder a grelha, o script gera uma variante `icon-16.svg` sem gap só para `favicon`).
- [ ] **Step 2: Plugin PWA e manifest** conforme acima; acrescentar `"vite-plugin-pwa/client"` a `types` no `tsconfig.json`; `index.html` recebe `<link rel="manifest" href="/manifest.webmanifest">`, `<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`.
- [ ] **Step 3: Teste e2e offline** — `tests/e2e/pwa.spec.ts` corre contra `npm run build && npm run preview` (`webServer` separado na porta 4173): abre `/`, espera `navigator.serviceWorker.ready`, `context.setOffline(true)`, recarrega, afirma `#calc-tiles` = `60`. Run: `npx playwright test tests/e2e/pwa.spec.ts` → PASS.
- [ ] **Step 4: Verificar que não há inline no `dist/index.html`** gerado pelo plugin (o registo do SW tem de vir de `src/app.ts` via `virtual:pwa-register`, não de um `<script>` injetado: `injectRegister: null`). `Select-String -Path dist/index.html -Pattern '<script(?![^>]*src=)|style='` → nada.
- [ ] **Step 5: Commit** — `git add -- public scripts/make-icons.mjs vite.config.ts index.html src/app.ts src-tauri/icons tests/e2e/pwa.spec.ts package.json package-lock.json; git commit -m "pwa: manifest, ícones novos e service worker Workbox" -- public scripts/make-icons.mjs vite.config.ts index.html src/app.ts src-tauri/icons tests/e2e/pwa.spec.ts package.json package-lock.json`

---

### Task 12: Tauri com `dist/`, CSP ativa, updater e versão sincronizada

**Files:**
- Create: `scripts/sync-version.mjs`, `src/ui/shared/tauri.ts`
- Modify: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src/app.ts` (item "Atualizações" no cabeçalho só quando `isTauri()`), `tests/e2e/calculator.spec.ts` (CSP real)
- Test: `tests/sync-version.test.ts`

**Interfaces:**
- Produces: `isTauri(): boolean` (`'__TAURI_INTERNALS__' in window`); `tauriInvoke<T>(cmd: 'get_platform' | 'check_update' | 'install_update' | 'open_releases'): Promise<T>` (via `window.__TAURI__.core.invoke`); `checkForUpdates(): Promise<void>` (toast "Está na versão mais recente" / "Versão X disponível — a instalar…"); `scripts/sync-version.mjs` lê `package.json.version` e escreve `tauri.conf.json.version` e a linha `version = "…"` da secção `[package]` de `Cargo.toml` (regex `^version = ".*"$` multilinha, primeira ocorrência); o `Cargo.lock` é atualizado pelo `npm run tauri build` seguinte (o script imprime um aviso a lembrar isso).

- [ ] **Step 1: Teste do script** — `tests/sync-version.test.ts` (ambiente node): copia fixtures `tauri.conf.json`/`Cargo.toml` para `tmp/`, corre a função exportada `syncVersion(dir, '2.0.0-beta.1')`, afirma os dois ficheiros ficam com `2.0.0-beta.1` e que outra linha `version = "1"` de `[dependencies]` não muda.
- [ ] **Step 2: Correr e ver falhar → implementar → passar.**
- [ ] **Step 3: `tauri.conf.json`** — `build: { beforeDevCommand: 'npm run dev', devUrl: 'http://localhost:5173', beforeBuildCommand: 'npm run build', frontendDist: '../dist' }`; `app.security.csp` = a string dos Global Constraints; `app.windows[0].title: 'Smart Led Calc'`; `productName` mantém-se `Smart-Led-Calc` (nome do instalador/updater); `version: '2.0.0-beta.1'` (via `npm run sync-version`). `Cargo.toml` `description = "Smart Led Calc - calculadora e preparacao de ecrans LED"`.
- [ ] **Step 4: CSP na web também** — em `vite.config.ts`, plugin pequeno que injeta `<meta http-equiv="Content-Security-Policy" content="…">` em `dist/index.html` só em build (a mesma string, sem `ipc:`/`http://ipc.localhost`). `calculator.spec.ts`: correr contra `npm run preview` e afirmar `page.on('console')` não recebe mensagens com `Content Security Policy` ao abrir, mudar medidas, mudar marca, partilhar e gerar PDF.
- [ ] **Step 5: Build Tauri local** — `npm run tauri build` (Windows; ~3 min). Expected: `src-tauri/target/release/bundle/nsis/Smart-Led-Calc_2.0.0-beta.1_x64-setup.exe` existe. Se o alvo MSI recusar a versão pré-release, limitar `bundle.targets` a `["nsis","app","dmg","deb","appimage"]` e anotar no commit. Abrir o `.exe` instalado (ou `src-tauri/target/release/smart-led-calc.exe`): Calculator renderiza, consola do WebView2 (F12 se `devtools` ativo em debug) sem erros de CSP, "Atualizações" responde "Está na versão mais recente" (a release latest é a 1.6.0 < 2.0.0-beta.1).
- [ ] **Step 6: Commit** — `git add -- scripts/sync-version.mjs src/ui/shared/tauri.ts src/app.ts src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock vite.config.ts tests/sync-version.test.ts tests/e2e/calculator.spec.ts; git commit -m "tauri: dist do Vite, CSP ativa, updater e versão 2.0.0-beta.1 sincronizada" -- scripts/sync-version.mjs src/ui/shared/tauri.ts src/app.ts src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock vite.config.ts tests/sync-version.test.ts tests/e2e/calculator.spec.ts`

---

### Task 13: Workflow de release com testes como gate e pré-release

**Files:**
- Modify: `.github/workflows/release.yml`

**Interfaces:**
- Produces: tags `v2.0.0-beta.N` → release **pre-release** (`prerelease: ${{ contains(github.ref_name, '-') }}`), com `latest.json` dentro dessa pré-release (o updater da 1.6.0 lê `releases/latest/download/latest.json`, que o GitHub resolve para a última release **não** pré-release — logo a 1.6.0 não vê a beta). Job `check` (ubuntu) com `npm ci && npm test && npm run build` como `needs` dos jobs `desktop` e `android`.

- [ ] **Step 1: Editar o workflow** — acrescentar o job `check`; `needs: check` em `desktop` e `android`; `prerelease` como acima; `releaseName: 'Smart Led Calc v__VERSION__'`; no Windows `args: ${{ contains(github.ref_name, '-') && '--bundles nsis' || '' }}` se a Task 12 confirmou que o MSI recusa pré-release (senão deixar `''`); job `android` passa a `continue-on-error: true` (APK opcional, por decisão do dono) e usa `--apk`.
- [ ] **Step 2: Validar sintaxe** — `gh workflow view release --yaml` (ou `npx yaml-lint .github/workflows/release.yml`); `git push -u origin v2` (o workflow só corre por tag; o push do ramo não dispara nada). Expected: push OK.
- [ ] **Step 3: Commit** — `git add -- .github/workflows/release.yml; git commit -m "ci: testes como gate e pré-releases para tags beta" -- .github/workflows/release.yml; git push`

---

### Task 14: Publicação beta em `led.smartvideo.tech/beta/` e pré-release `v2.0.0-beta.1`

**Files:**
- Create (VPS, via `ssh stockroom-vps`): `/etc/nginx/snippets/led-calculator-csp.conf`, `/var/www/led-calculator-beta/`
- Modify (VPS): `/etc/nginx/sites-available/led-calculator` (novo `location /beta/`)
- Create (repo): `scripts/deploy-beta.ps1`

**Interfaces:**
- Produces: `npm run build` com `VITE_BASE=/beta/` → `dist/` enviado por `scp -r` para `/var/www/led-calculator-beta/`; nginx: `location /beta/ { alias /var/www/led-calculator-beta/; try_files $uri $uri/ /beta/index.html; include snippets/led-calculator-headers.conf; include snippets/led-calculator-csp.conf; }` com `no-cache` em `index.html`, `sw.js`, `manifest.webmanifest` e `immutable` em `/beta/assets/`; o snippet CSP adiciona `add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'" always;`. **Nada muda em `/` (1.6.0).**

- [ ] **Step 1: Backup do nginx no VPS** — `ssh stockroom-vps "cp /etc/nginx/sites-available/led-calculator /root/backups/led-calculator-$(date +%Y%m%d-%H%M).conf"`.
- [ ] **Step 2: Config** — escrever o snippet e o `location` (ficheiros compostos localmente em `tmp/nginx/` e enviados por `scp`, como na 1.6.0 — nunca heredoc pelo argv do Windows); `ssh stockroom-vps "nginx -t && systemctl reload nginx"` → `syntax is ok`.
- [ ] **Step 3: Deploy** — `scripts/deploy-beta.ps1`: `$env:VITE_BASE='/beta/'; npm run build; ssh stockroom-vps "mkdir -p /var/www/led-calculator-beta"; scp -r dist/* stockroom-vps:/var/www/led-calculator-beta/`. Run: `./scripts/deploy-beta.ps1`.
- [ ] **Step 4: Verificar** — `curl.exe -sI https://led.smartvideo.tech/beta/ | Select-String 'content-security-policy|cache-control|HTTP/'` → CSP presente, `no-cache`; `curl.exe -sI https://led.smartvideo.tech/ | Select-String 'content-security-policy'` → **ausente** (produção intocada); `curl.exe -s https://led.smartvideo.tech/ | Select-String 'v1.6.0'` → presente. No browser (built-in): abrir `/beta/#calculator` em 390 de largura, consola sem erros de CSP, mudar medidas, partilhar, PDF; instalar como PWA; modo avião → continua a abrir.
- [ ] **Step 5: Pré-release** — `git tag v2.0.0-beta.1; git push origin v2.0.0-beta.1`; `gh run watch` até terminar; `gh release view v2.0.0-beta.1 --json isPrerelease,assets -q '.isPrerelease, [.assets[].name]'` → `true` e assets NSIS/DMG/`latest.json`/`.sig`; `gh release view --json tagName -q .tagName` (sem tag = latest) → `v1.6.0`. Instalar o `.exe` da beta numa pasta à parte e confirmar que abre e que "Atualizações" não propõe nada.
- [ ] **Step 6: Commit** — `git add -- scripts/deploy-beta.ps1; git commit -m "deploy: publicação beta em /beta/ sem tocar na produção" -- scripts/deploy-beta.ps1; git push`

---

## Fora desta fase (fica para o plano da 1b)
Folha "Guardar projeto" e formulário de projeto, IndexedDB, Setup, partilha por link/QR/`.ledcalc`, Export Project PDF, layout largo do Setup, aviso iOS de instalação, App Links, troca de `/` para a 2.0.
