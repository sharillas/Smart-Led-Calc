# Smart Led Calc 2.2 — Cablagem no Draw Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o Ligar por um modo **Cablagem** no Draw: escolher controladora e porta, arrastar o cabo tile a tile com setas e números pequenos, ver a ocupação de cada porta em tempo real; publicar 2.2.0.

**Architecture:** O `Layout` ganha `controllerId` e `manualPorts` (porta global por circuito manual). O core atribui portas (manuais fixas, automáticas nas livres) e deriva unidades/portas/fases dessa atribuição (`ProjectResult.ports`). O store ganha porta selecionada e `cable(i)`. A vista Sinal ganha uma camada SVG (setas, etiquetas de porta, ordem pequena). Picking/PDF/Setup leem `r.ports`. Ramo `draw-cablagem` a partir de `main` (2.1.2).

**Tech Stack:** o mesmo (Vite 8 + TS 7 strict, Vitest 5 happy-dom, Playwright, jsPDF, Tauri 2).

**Spec:** `docs/superpowers/specs/2026-12-19-draw-cablagem-design.md`

## Global Constraints

- CSP: sem `style=`/`on*=`/innerHTML com markup; estilo por JS só `style.setProperty('--…')`; SVG via o helper `svg()`. PT-PT, sentence case. Motion tokens. 44 px em ponteiro grosso. CRLF. Commits só com a identidade do dono, sem menções a IA.
- Um circuito por porta; `pct` da porta = `tiles / maxPort`. **Não há % por unidade** (decisão do dono): os separadores mostram `Ctrl n · usadas/total portas`.
- Redundância "Portas" (regra do dono, caso das 12 cadeias): as mains usam o mínimo de unidades (`ceil(mains/ports)`) com distribuição equilibrada (1.6.0), portas manuais fixas; por unidade com `m` mains, se `ports − m ≥ m` as backups ocupam as portas livres da **mesma** unidade por ordem crescente (`backupOf`), senão essa unidade ganha uma backup unit 1:1 (`backupUnits++`) + item `ctrl:splitter`. Sem limite de metade para as mains. Redundância escolhe-se no Setup **e** na Cablagem (`Layout.redundancy`, sincronizada com `project.redundancy`).
- Rótulos: ferramentas **Criar / Apagar / Cablagem / Mover** (ids internos `paint`/`erase`/`link`/`move` mantêm-se — só o texto muda; o rascunho `slc.draw` continua válido). Rótulo por tile na vista Sinal: `P<porta>.<ordem>` (`P1.1`); com `unitsMain > 1` → `C2·P1.3`; backup no último tile `← P9`. Em Criar: coordenada `A1…X12` (coluna letra, linha número) e réguas.
- Sem `manualPorts`/`controllerId` nada muda para projetos existentes (golden e testes 2.1.2 intocados salvo os que pinam textos "Pintar"/"Ligar").
- Nada vai para GitHub/VPS/produção nas Tasks 1–5. A Task 6 só com autorização explícita do dono.

## Review Focus

1. **Porta pedida já ocupada por um automático** — o automático muda de porta (o manual ganha), nunca duas na mesma. Task 1.
2. **Trocar de controladora com portas atribuídas acima do novo `ports`** — `manualPorts` fora do intervalo são repostas pela ordem (aviso), nada quebra. Task 1/2.
3. **Arrastar até ao limite da porta** — o traço pára a `maxPort`, o chip fica 100 %, o toast aparece uma vez por traço. Task 3.
4. **Setas a 1× no telemóvel** — legíveis (≥ 6 px de cabeça) e não tapam o número. Task 3 (screenshot 390).
5. **PDF Sinal com portas manuais** — linhas por `(unit, port)` com a porta certa; backups espelham. Task 4.

---

### Task 1: Core — atribuição de portas e `ProjectResult.ports`

**Files:** Modify `src/core/types.ts`, `src/core/layout.ts`, `src/core/layout-compute.ts`, `src/core/controllers.ts`, `src/core/assemble.ts`. Create `src/core/ports.ts`. Tests: `tests/layout.test.ts`, `tests/ports.test.ts` (novo), `tests/layout-compute.test.ts`.

**Interfaces:**
- `Layout.controllerId?: string`; `Layout.manualPorts?: number[]`. `normalizeLayout`: `controllerId` string não vazia (ou ausente); `manualPorts` inteiros ≥ 0, únicos, `length === manual.length`, senão `RangeError('Layout inválido')`; ausente quando `manual` ausente. `pruneManual` mantém `manualPorts` alinhado (remove a porta do circuito removido; **um circuito manual dividido pelo prune fica com a porta no primeiro troço e o resto sem porta**).
- `src/core/ports.ts`: `type PortInfo = { unit: number; port: number; circuit: number; tiles: number; pct: number; manual: boolean }`; `type UnitLoad = { tiles: number; ports: number }`;
  `assignPorts(sizes: number[], manualIdx: (number | null)[], ctrl: Controller): { ports: PortInfo[]; order: number[]; unitsMain: number }` — `sizes[i]` tiles do circuito `i` (ordem de entrada: ecrã a ecrã), `manualIdx[i]` = porta global pedida ou `null`; devolve `ports` ordenado por `(unit, port)`, `order` = índices de circuitos pela nova ordem global, `unitsMain`. Portas pedidas duplicadas → `RangeError('Layout inválido')`. Automáticos nas portas livres por ordem.
  `unitLoads(ports: PortInfo[], ctrl: Controller, unitsMain: number): UnitLoad[]`.
  `portLabel(p: Pick<PortInfo, 'unit' | 'port'>, unitsMain: number): string` → `P3` / `C2·P3`; `tileLabel(p, order: number, unitsMain): string` → `P3.2` / `C2·P3.2`; `coordLabel(i: number): string` → `A1` (coluna `i % 24` → letra A–X, linha `floor(i/24)+1`).
  `PortInfo.backupOf?: number` (índice em `ports` da main que esta backup espelha). `assignPorts(sizes, manualIdx, ctrl, redundancy, maxPort?)`: mains: `unitsMain = max(1, ceil(mains/ports))` (mais se as portas manuais obrigarem), distribuição equilibrada com resto para as primeiras unidades, portas manuais fixas, automáticas nas livres por ordem; com `'ports'`, por unidade com `m` mains e `ports − m ≥ m` acrescenta `m` backups nas portas livres por ordem crescente com `backupOf`; unidades com `ports − m < m` → `backupUnits++`. Devolve `{ ports, order, unitsMain, backupUnits }`.
  `ProjectResult.backupUnits: number`; `Layout.redundancy?: Redundancy` (validado em `normalizeLayout`); `Layout.manualPorts?: (number | null)[]`; `ProjectInput.legacyRouting?: 1 | 2 | 3` (`3` = regra 2.1.2: backup sempre em unidade própria, distribuição equilibrada).
- `controllerUnits(circuits, tt, ctrl, redundancy, byUnit?: number[], backupUnits?: number)` — com `byUnit` usa-o em vez da distribuição equilibrada; com `redundancy === 'ports'` e `backupUnits` definido, `unitsBackup = backupUnits` (em vez de `unitsMain`) e `portsBackup = chainsMain` na mesma; sem `byUnit`, igual a hoje (`legacyRouting: 3`).
- `computeLayout`: constrói `sizes`/`manualIdx` a partir dos ecrãs (`circuitPath` por ecrã; `manualIdx` da posição do circuito em `layout.manual` → `layout.manualPorts[k] ?? null`), chama `assignPorts`, **reordena** `r.circuits`/`screens[].circuitPath`-derived lists pela `order` (as fases seguem a nova ordem), define `r.ports`, `r.unitLoad`, `r.controllerId = layout.controllerId ?? p.controllerId`; `stockOrder` segue a ordem das portas. `ProjectResult.ports`/`unitLoad` existem sempre (`[]` sem layout? **não** — na Calculator também se derivam: cada circuito na porta seguinte; assim o PDF usa sempre `r.ports`).
- `Project.controllerId` do Setup passa a ser `layout.controllerId` quando existe (em `projectInput`).

- [ ] **Step 1 — testes falhados (`tests/ports.test.ts`)**
  - `assignPorts([16,16,4], [null,null,null], mctrl4k)` → portas `(0,0),(0,1),(0,2)`, `pct` `[100,100,25]`, `order` `[0,1,2]`, `unitsMain 1`.
  - `assignPorts([16,8,16], [5,null,null], mctrl4k)` → circuito 0 em `(0,5)`, automáticos em `(0,0)` e `(0,1)`; `order` `[1,2,0]`.
  - 17 circuitos de 8 em MCTRL 4K (16 portas) → `unitsMain 2`, o 17.º em `(1,0)`; `unitLoads` `[{tiles:128,ports:16},{tiles:8,ports:1}]`.
  - Porta pedida 20 em `ports 16` → `(1,4)` (unidade 2, porta 5); duplicada → `RangeError`.
  - `portLabel({unit:1,port:2}, 2)` → `C2·P3`; com `unitsMain 1` → `P3`.
  - `tileLabel({unit:0,port:0}, 1, 1)` → `P1.1`; `tileLabel({unit:1,port:2}, 5, 2)` → `C2·P3.5`; `coordLabel(0)` → `A1`; `coordLabel(24*11+23)` → `X12`.
  - Redundância `'ports'` (MCTRL 4K, 16 portas): 3 cadeias → mains `(0,0..2)`, backups `(0,3),(0,4),(0,5)` com `backupOf 0,1,2`, `backupUnits 0`; 8 cadeias → backups `(0,8..15)`; 9 cadeias → `unitsMain 1`, 7 livres < 9 → `backupUnits 1`, sem backups em `ports`; 12 cadeias → `backupUnits 1`; 17 cadeias → `unitsMain 2` com `[9,8]`: unidade 0 → `backupUnits 1`, unidade 1 com backups `(1,8..15)`; 22 cadeias sem redundância → `[11,11]` (golden); porta manual 12 pedida com `'ports'` → mantida em `(0,12)`; R5 (8 portas) com 5 cadeias → `backupUnits 1`; com 4 → backups `(0,4..7)`.
  - `manualIdx` com `null` → esse manual ocupa a próxima porta livre.
  - `legacyRouting: 3` reproduz a contagem 2.1.2 (`unitsBackup = unitsMain`).
- [ ] **Step 2 — testes falhados (layout/compute)**: `normalizeLayout` aceita/rejeita `manualPorts` e `controllerId`; `pruneManual` alinha `manualPorts`; `computeLayout` com `manual:[[4,5]]`, `manualPorts:[3]` num 2-ecrãs → `r.ports` tem o manual em `(0,3)` e o automático em `(0,0)`, `r.circuits` reordenado `(auto, manual)`, fases coerentes; `controllerId:'r5'` → `r.controller.ctrl.id === 'r5'`; Calculator (`compute` sem layout) → `r.ports.length === r.circuits.length`.
- [ ] **Step 3–4:** RED → GREEN (`npm test`, `npm run typecheck`). Golden 1.6.0 intocado.
- [ ] **Step 5: Commit** — `core: portas por circuito, controladora no layout e cargas por unidade`

---

### Task 2: Store — controladora, porta selecionada e `cable(i)`

**Files:** Modify `src/ui/draw/store.ts`. Tests: `tests/draw-store.test.ts`.

**Interfaces:**
- `DrawState` ganha `port: number | null` (porta global selecionada; não persistida) e `unit: number` (separador visível; não persistido).
- `setController(id: string)`: valida no catálogo; grava `layout.controllerId`; as portas globais `g` mantêm o número (`unit = floor(g/ports)`, `port = g % ports` recalculam-se com a nova controladora); duplicados impossíveis porque `g` é único.
- `selectPort(g: number | null)`, `setUnit(u: number)`, `setRedundancy(r: Redundancy)` (grava `layout.redundancy`).
- `cable(i): 'added' | 'started' | 'cut' | 'ignored' | 'full' | 'jump'` com `lastReason`: 
  1. `i` não pintado → `'ignored'`.
  2. `i` já ligado → corta aí (como `link`), `'cut'`.
  3. porta selecionada `g` (ou a primeira livre da `unit` visível se `null`): se `g` tem circuito manual e o último tile é vizinho de `i` e `< maxPort` → acrescenta, `'added'`; se tem circuito e está cheio → `'full'`; se tem circuito e não é vizinho → `'jump'` (nada muda); se `g` está ocupada por um circuito **automático** → converte-o em manual nessa porta (`manual.push(cells)`, `manualPorts.push(g)`) e depois aplica a regra do vizinho; se livre → novo circuito `[i]` com `manualPorts` `g`, `'started'`.
  - `link()`/`linkEnd()` mantêm-se para compatibilidade dos testes, mas a ferramenta passa a chamar `cable`.
- Histórico (Task 2 da 2.1.2) cobre `cable`, `setController`, `resetManual`.
- `portsView(): { unitsMain: number; units: UnitLoad[]; ports: PortInfo[] }` derivado de `result()`.

- [ ] **Step 1 — testes falhados**: sequência `selectPort(2); cable(0)→'started'` com `manualPorts [2]`; `cable(1)→'added'`; `cable(26)→'jump'`; 16 tiles → 17.º `'full'`; `cable(1)` (já ligado) → `'cut'` e porta 2 fica `[0]`; `selectPort(null); cable(5)` num tile livre → primeira porta livre; porta ocupada por automático: `selectPort(0)` com um ecrã automático em P1 → `cable(<tile vizinho do fim>)` converte e acrescenta; `setController('r5')` com `manualPorts [12]` (R5 tem 8 portas → 12 é `(1,4)`, válido) mantém; `undo()` repõe `manualPorts`.
- [ ] **Step 2–4:** RED → GREEN. **Step 5: Commit** — `draw: porta selecionada, controladora e cable() no store`

---

### Task 3: UI — ferramenta Cablagem, painel de portas, setas e etiquetas

**Files:** Modify `src/ui/draw/toolbar.ts`, `src/ui/draw/table.ts`, `src/ui/draw/view.ts`, `src/ui/draw/panel.ts`, `src/styles/draw.css`. Create `src/ui/draw/ports-panel.ts`, `src/ui/draw/wires.ts` (camada SVG). Tests: `tests/draw-view.test.ts`, `tests/draw-ports-panel.test.ts` (novo), `tests/draw-wires.test.ts` (novo), `tests/draw-table-gestures.test.ts`.

**Interfaces:**
- Toolbar: rótulos `Criar` / `Apagar` / `Cablagem` / `Mover`; ícone da Cablagem = o do Ligar. A linha do Ligar (`Novo circuito`…) desaparece; `Repor automático` passa para o painel de portas.
- `createPortsPanel(store, catalog)` → `{ node, update(state, pv: ReturnType<DrawStore['portsView']>) }`: segmentado `Controladora` (`short`), segmentado `Redundância` (Sem / Portas / Unidade → `store.setRedundancy`), separadores `Ctrl n · u/p portas` (`role="tablist"`), chips `Pn · xx %` (`button`, `aria-pressed`, classes `is-free`/`is-auto`/`is-manual`/`is-full`, cor `--c` da porta por `g % 8` via classe `c-k`), chips backup `P9 ← P1` (`is-backup`, `disabled`), botão `Repor automático` (confirmação como hoje). 44 px em toque; em ecrã estreito o painel fica entre a barra de ferramentas e a mesa, recolhível (`details`, aberto por defeito quando a ferramenta é Cablagem).
- `createWires()` → `{ node: SVGSVGElement (.dw-wires, viewBox 0 0 24 12, pointer-events none), render(r: ProjectResult, boxes: LayoutScreen[], unitsMain: number) }`: para cada circuito, `path` por par consecutivo (do centro ao centro, encurtado 0,3 célula de cada lado, `marker-end` seta), classe `c-k` por porta. Renderiza só na vista Sinal (as etiquetas `P1.3`/`← P9` ficam nos tiles, não no SVG).
- Table: na vista Sinal o número do tile passa a `tileLabel` pequeno **no canto superior esquerdo** (`P1.3`, `.dw-cell__n--small`, `top:2px; left:3px`, legível a 1× no telemóvel — fonte ≥ 9 px a 1×, escala com o zoom); o tile inicial mantém `is-start`; com backup, o último tile ganha `.dw-cell__bk` com `← P9`. Em **Criar**, cada tile pintado mostra `coordLabel(i)` pequeno no canto superior esquerdo (`A1`, mesma classe) e o viewport ganha réguas `.dw-ruler--top` (A–X) e `.dw-ruler--left` (1–12), posicionadas com o mesmo transform (classe `is-create` no viewport); noutras ferramentas não aparecem. Ferramenta `link` com `cable(i)` em vez de `link(i)`; toasts: `'full'` → `Porta Pn cheia (N tiles)` (uma vez por traço), `'jump'` → `Tile não adjacente — continua a partir do último tile`.
- View: ao escolher Cablagem em Plano → Sinal; painel de portas visível só em Cablagem; dica única `Escolhe a porta e arrasta o cabo tile a tile` (`slc.draw.hint2`).
- Panel (lado direito): mostra `controller.ctrl.short` e `unitsNeeded` como hoje; acrescenta `portas usadas / total`.

- [ ] **Step 1 — testes falhados**: toolbar com os 4 rótulos novos; painel: chips com `%` por porta (sem % nos separadores), `aria-pressed` ao clicar, `is-auto` num ecrã automático, separadores `Ctrl 1 · 16/16 portas` / `Ctrl 2 · 1/16 portas` com 2 unidades; wires: SVG com `N-1` paths por circuito; table: `P1.1 … P1.4` nos tiles, `C2·P1.1` com 2 unidades, `← P9` no último com redundância Portas, `is-start`; Criar: `A1`/`C4` nos tiles e réguas presentes só com `tool === 'paint'`; gesto: `pointerdown`+`move` em Cablagem com porta 3 selecionada → `manualPorts [3]`; limite → toast uma vez; e2e 390 e 1280: screenshot `tmp/screens/draw-cablagem-390.png` e `-1280.png` lidas (setas legíveis a 1×: cabeça ≥ 6 px).
- [ ] **Step 2–4:** RED → GREEN; `npx playwright test`. **Step 5: Commit** — `draw: ferramenta Cablagem com portas, setas e ocupação em tempo real`

---

### Task 4: Setup, picking list e PDF com portas

**Files:** Modify `src/storage/project-input.ts`, `src/ui/draw/send-sheet.ts`, `src/ui/setup/form.ts`, `src/ui/setup/project.ts`, `src/core/picking.ts`, `src/pdf/signal-power.ts`. Tests: `tests/draw-send.test.ts`, `tests/setup-project.test.ts`, `tests/picking.test.ts`, `tests/pdf-signal-power.test.ts` (ou o existente).

- `Enviar`/`Atualizar` gravam `controllerId: layout.controllerId ?? default`; no Setup, projeto do Draw → controladora só de leitura com nota `Escolhida no Draw`.
- Picking `ctrl:unidades` rule usa `r.unitLoad` (`16 portas · 128/8 tiles` → `tilesPerUnit` já vem da atribuição).
- Picking: item `ctrl:splitter` (`Splitter HDMI/DP`, qty `r.backupUnits`, regra `1 por par main + backup — sinal do media server / presentation switcher`) só quando `> 0`; `ctrl:unidades` passa a dizer `8 main + 8 backup na mesma unidade` quando `backupUnits === 0` com redundância Portas.
- `upgradeRouting`: projetos com `redundancy === 'ports'` e `routing < 4` → comparar `legacyRouting: 3` com a atual, revalidar, marcar `routing: 4`; os outros só ganham a marca. `Project.routing?: 2 | 3 | 4`. Setup form: a redundância continua editável (projetos do Draw incluídos) e escreve também em `layout.redundancy`; `Enviar` deixa de perguntar redundância (fica a do layout); `Abrir no Draw` traz a do projeto.
- PDF Sinal: `signalRows` itera `r.ports` por unidade: `Pn → E<k> · C<c> · <tiles> tiles`; backups como hoje. Vista Sinal 2D do Setup: etiqueta de porta no primeiro tile (reutiliza `portLabel`).
- [ ] Testes: projeto com `manualPorts [3]` → PDF linha `P4` na unidade 1; redundância Portas com 3 cadeias → linhas `P4 ← P1`… na mesma unidade e sem banda BACKUP; 8 cadeias → `P9 ← P1`…; 9 cadeias em MCTRL 4K → 1 main + 1 backup unit e item splitter; `backupUnits 1` → item `ctrl:splitter`; migração `routing 4` revalida um projeto 2.1.2 com redundância Portas (unidades 2 → 1); Setup mostra `MCTRL R5` quando `controllerId:'r5'`; controladora só de leitura, redundância editável.
- [ ] **Commit** — `setup/pdf: controladora do Draw e portas por circuito`

---

### Task 5: E2E, README e screenshots

- [ ] e2e 390/1280: Cablagem completa (escolher R5, porta P3, arrastar 8 tiles com 16 por porta → chip `P3 · 50 %`, Enviar → Setup mostra R5 e `P3`).
- [ ] README: secção Draw — Criar/Cablagem, painel de portas, setas, %; Ligar híbrido reescrito como "portas automáticas vs manuais". Screenshots `draw-1280.png`, `draw-390.png`, `draw-cablagem-1280.png` (depois do deploy, Task 6).
- [ ] **Commit** — `draw: e2e da Cablagem; README`

---

### Task 6: Release 2.2.0 (só com autorização explícita do dono)

- [ ] `npm version 2.2.0`, sync, README versão/rollback (`led-calculator-2.1.2-*.tgz`), `deploy-prod.ps1` `$live='2.1.2'`; testes/typecheck/build/Playwright; commit `release: 2.2.0`; push; PR → main; deploy; smoke 390 ao toque; tag `v2.2.0`; CI; release final + `latest.json`; portal.

## Fora deste plano
Backups desenhados à mão; vários circuitos por porta; edição da serpentina sem redesenhar.
