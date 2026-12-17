# Smart Led Calc 2.0 — Fase 1b (Setup) + release 2.0.0 — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir o modo **Setup** sobre o ramo `v2` (projetos em IndexedDB, formulário de projeto, picking list com estado separado/em falta, Plano/Sinal/Power em 2D, partilha por link/ficheiro/QR, Export Project PDF, Enviar faltas, Conferir), ligar o "Guardar projeto" da Calculator, e terminar com a **release 2.0.0** que substitui a 1.6.0 em `led.smartvideo.tech` e no updater.

**Architecture:** O core ganha `totals` (chão/suspenso), a picking list e o encaminhamento de circuitos (`routing`), tudo puro e validado pelos golden da v1.6.0. Uma camada `storage/` guarda projetos e estado de separação em IndexedDB e codifica/descodifica partilhas (link `#p=`, ficheiro `.ledcalc`). A UI do Setup segue os artboards aprovados ("Setup — projetos", "Setup — picking list") com os mesmos helpers da Calculator (`el`, tokens, toast). Um renderizador 2D único (`plan2d`) desenha Plano/Sinal/Power no ecrã e alimenta o PDF. O `pdf/project.ts` porta o Export Project da 1.6.0 (plano, sinal, power, lista) com o cabeçalho da nova identidade e um QR com o link do projeto.

**Tech Stack:** o da 1a (Vite 8, TypeScript 7 strict, Vitest 5 + happy-dom, Playwright, jsPDF 4, vite-plugin-pwa 2, Tauri 2) + `idb-keyval` (IndexedDB), `fake-indexeddb` (testes), `qrcode` (geração de QR para PDF/ecrã), `CompressionStream`/`DecompressionStream` nativos para o link (fallback `fflate` só se um alvo suportado não os tiver), `BarcodeDetector` nativo para ler QR com fallback "colar link".

**Spec:** `docs/superpowers/specs/2026-12-16-smart-led-calc-2-design.md` (§4.1 navegação e layout largo, §4.2.9 folha Guardar projeto, §4.3 projetos, §4.4 picking list, §4.6 PDFs, §4.7 formulário de projeto, §6.2 esquema do projeto e link, §6.3 motor, §9 iOS, §10 lançamento e Android). Mockups vivos: https://claude.ai/artifact/9XrBGv4sXCzJA6JcpH6X2B — artboards "Setup — projetos" e "Setup — picking list" (fontes em `/home/claude/mockups/project/Setup-Projetos.dc.html` e `Setup-Lista.dc.html` na sessão de desenho). Plano anterior: `docs/superpowers/plans/2026-12-16-fase-1a-calculator.md` (as Global Constraints de lá continuam a valer).

## Global Constraints

- Tudo o que valia na 1a: Desktop Commander no PC do dono, ramo `v2`, commits por caminho com a identidade do dono, nada de IA em commits/ficheiros, chaves fora do repo, sem inline JS/CSS (CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' …`), sem rede em runtime, PT-PT, vírgula decimal, identidade/tokens/motion da 1a, 2D only fora da Calculator.
- **Produção só muda na Task 11**, com autorização explícita do dono nesse momento; até lá só `/beta/` e pré-releases `2.0.0-beta.N`.
- Regras da v1.6.0 (`git show v1.6.0:src/index.html`) mandam: `diagCompute` totais (linhas ~855–868: `suspended ? 0 : stacks/pesos/garras`; `spens = manilhas = ceil(framesTotal/2)` quando suspenso), `diagBuildBom` (1357–1394) e `drawListPDF` (1477–1640) para nomes, regras e quantidades da lista; `drawPlanPDF` (1669–1888) para o plano multi-ecrã; `wiringOrder` (872–881) para a ordem dos tiles por circuito (coluna a coluna, serpentina: coluna par de baixo para cima, ímpar de cima para baixo); `exportProject` (1889–1928) para a montagem do PDF.
- Esquema do projeto §6.2 com `schema: 1`; `picking.items[key] = { status: 'todo'|'done'|'falta', missing?: number }`; chaves de item estáveis `"<sigla>:<slug>"` (ex. `scr:tiles`, `est:stacks`, `cab:rede20`, `pwr:ficha`, `ctrl:unidades`).
- Link: `https://led.smartvideo.tech/#p=<base64url(deflate-raw(JSON sem picking))>`; na beta o host é o mesmo com `/beta/` (usar `location.origin + BASE_URL`). Limite prático 2 000 caracteres: acima disso o botão de link avisa e oferece o ficheiro `.ledcalc`.
- Reimportar um projeto com o mesmo `id` **atualiza** e **mantém o `picking`** com revalidação (`missing ≤ nova quantidade`; item com quantidade alterada volta a `todo` e fica marcado `changed: true` até ser tocado); nunca duplica.
- Arredondamento único: todas as medidas em metros são arredondadas ao múltiplo de 0,5 mais próximo **à entrada** (formulário, importação, Calculator); o core recebe sempre múltiplos de 0,5 e lança `RangeError` para valores ≤ 0, NaN ou não finitos.
- Estados do projeto: `Por separar` (nenhum item `done`/`falta`), `Em curso`, `Pronto` (todos `done`, zero `falta`, `checkedBy` preenchido). Filtros: Todos / Abertos (não Pronto) / Prontos.
- Versão de trabalho `2.0.0-beta.2`…`beta.N` durante a fase; `2.0.0` só na Task 11.

## Review Focus

1. **Reimportar um link do mesmo projeto com um ecrã alterado** (ex. 2×4 → 2×4,5): itens cuja quantidade mudou (tiles, caixas, frames, cabos link) perdem o ✓ e ficam `changed`; os que não mudaram (ex. controladoras) mantêm o ✓; `missing` nunca excede a nova quantidade. (Task 2)
2. **Link demasiado grande** (projeto com 12 ecrãs + nome/cliente longos): o botão "Copiar link" diz que o link excede o limite e oferece o `.ledcalc`; o link nunca é truncado. (Task 7)
3. **Offline no armazém**: com a app instalada e sem rede, a lista de projetos abre, um projeto abre, marcar ✓/⚠ persiste e sobrevive a fechar e reabrir. (Task 9, e2e com `context.setOffline`)
4. **Conferir**: só ativo com todos os itens `done` e zero `falta`; alterar qualquer item depois de conferido retira o estado Pronto e limpa `checkedBy`. (Task 5)
5. **Chão vs suspenso**: a lista EST troca stacks/pesos/garras por spens/manilhas e os totais batem com os golden `composite-ports` (chão) e `composite-suspenso`; mudar a montagem no formulário recalcula a lista e revalida o picking. (Tasks 0 e 2)

---

## Estrutura de ficheiros (acrescentos ao ramo `v2`)

```
src/core/
  totals.ts            totalsFor(result, mount, rules) → Totals
  picking.ts           pickingItems(result, catalog) → PickingItem[]  (totals vêm em result)
  routing.ts           wiringOrder(tw, th), tileCircuitMap(screen) → por tile: {circuit, posInCircuit, isStart, isEnd}
  validate.ts          roundHalf(m), assertScreens(...), normalizeProjectInput(...)
  compute.ts           (modificar) → ProjectResult ganha `totals`, `mount`, `gapM`, `screens[i].circuitTiles[]`
src/storage/
  db.ts                idb-keyval store 'smart-led-calc' / 'projects'
  projects.ts          listProjects, getProject, saveProject, deleteProject, newProject, projectState, projectProgress
  picking-state.ts     setItem, setMissing, revalidatePicking, checkProject, uncheckProject
  share.ts             encodeShareLink, decodeShareLink, toLedcalc, fromLedcalc, upsertImported
src/ui/setup/
  list.ts              mountSetupList (artboard Setup — projetos)
  project.ts           mountSetupProject (artboard Setup — picking list: tabs)
  form.ts              openProjectForm (folha: novo / editar)
  save-sheet.ts        openSaveFromCalculator (folha curta da Calculator)
  import-sheet.ts      openImport (ficheiro / colar link / QR)
  cards.ts             projectCard, progress helpers
src/ui/shared/
  plan2d.ts            renderPlan2d(container, result, mode: 'plan'|'signal'|'power', opts) e geometry helpers reutilizados pelo PDF
  sheet.ts             openSheet(title, content, actions) — folha modal acessível (foco preso, Esc fecha, sem blur)
  qr.ts                qrDataUrl(text), scanQr(video) com BarcodeDetector
src/pdf/
  project.ts           drawProjectPdf (plano multi-ecrã, sinal, power, lista) + saveProjectPdf
  list.ts              drawPickingListPdf (porta de drawListPDF)
  plan-multi.ts        drawPlanMultiPdf (porta de drawPlanPDF)
  signal-power.ts      drawSignalPowerPdf (vetorial, a partir de plan2d geometry)
src/styles/
  setup.css, sheet.css, plan2d.css
src/app.ts             rotas #setup, #setup/<id>, #p=<payload> (abrir link), layout largo do Setup
tests/                 um ficheiro por módulo + e2e/setup.spec.ts, e2e/offline-setup.spec.ts
```

---

### Task 0: Core — totais chão/suspenso, picking list, routing e validação

**Files:**
- Create: `src/core/totals.ts`, `src/core/picking.ts`, `src/core/routing.ts`, `src/core/validate.ts`
- Modify: `src/core/compute.ts`, `src/core/types.ts`
- Test: `tests/totals-golden.test.ts`, `tests/picking.test.ts`, `tests/routing.test.ts`, `tests/validate.test.ts`

**Interfaces:**
- Consumes: `compute(p, c)`, `ProjectResult` (1a), golden `tests/golden/v16-cases.json` (campo `output.totals` e `output.suspended`).
- Produces:
  `type Totals = { frames: number; stacks: number; pesosCount: number; garras: number; caixas: number; spens: number; manilhas: number }`; `totalsFor(result: ProjectResult, mount: 'chao'|'suspenso', rules: Rules): Totals` — igual à v1.6.0: `frames = Σ tw`; chão: `stacks/pesosCount/garras = Σ por ecrã`, `spens = manilhas = 0`; suspenso: `stacks = pesosCount = garras = 0`, `spens = manilhas = ceil(frames / rules.spensPerFrames)`; `caixas = Σ`.
  `ProjectResult` ganha `mount`, `gapM`, `totals: Totals` (calculados em `compute`).
  `type PickingItem = { key: string; group: 'scr'|'est'|'cab'|'pwr'|'ctrl'; name: string; rule: string; qty: number; unit: string; qtyText: string; warn?: boolean }`; `pickingItems(r: ProjectResult, c: Catalog): PickingItem[]` — exatamente as linhas de `diagBuildBom`/`drawListPDF` (nomes, regras e quantidades), por ordem: `scr:tiles` (`Tiles 500×500mm`, regra `"10×6 + 4×8 (colunas × filas por ecrã)"`, qty tt, `un`), `scr:caixas`, `est:frames` (`Frames de chão 50cm`), chão → `est:stacks`, `est:pesos` (qtyText `"N un (N×10 kg)"`), `est:garras`; suspenso → `est:spens`, `est:manilhas`; `cab:rede20` (qty `portsTotal`, regra `"M main + B backup (1 por porta)"`), `cab:link70` (tt), `cab:powercon10` (circuits, regra com `maxCircuitA` a 1 casa), `cab:linkp70` (tt), `cab:socapex`, `cab:polvos`; `pwr:ficha` (`Ficha de energia`, qty 1, qtyText `plug.label` sem o `1× `, regra `"L1 x · L2 y · L3 z A/fase"`), `ctrl:unidades` (`Controladoras <nome>`, qty `unitsNeeded`, regra como na v1.6.0 com `tilesPerUnit.join('/')`); avisos como itens `warn: true` sem quantidade: `ctrl:capacidade` quando `capacityWarn`, `pwr:over16` quando `over16`.
  `wiringOrder(tw, th): {row, col}[]` (porta literal), `tileCircuitMap(screen: ScreenResult): { circuit: number; index: number; isStart: boolean; isEnd: boolean }[]` (por tile, índice = row*tw+col; o circuito k cobre as posições `[cum[k], cum[k+1])` da ordem de cablagem; `isStart`/`isEnd` nos extremos).
  `roundHalf(m: number): number` (`Math.round(m*2)/2`); `assertScreens(screens)` lança `RangeError('medida inválida')` para ≤0/NaN/não múltiplo de 0,5 (tolerância 1e-9); `normalizeProjectInput(p)` arredonda e valida; `compute` chama `assertScreens`.

- [ ] **Step 1: Testes falhados**
  - `totals-golden.test.ts`: para cada caso golden, `compute(input).totals` ≡ `output.totals` (todos os 7 campos) e `mount` ≡ `suspended ? 'suspenso' : 'chao'`.
  - `picking.test.ts`: `composite-ports` (chão) → 14 itens + 0 avisos; chaves na ordem acima; `est:stacks` presente, `est:spens` ausente; `composite-suspenso` → `est:spens`/`est:manilhas` presentes, stacks ausente, `spens === ceil(frames/2)`; `tall-8x4.5` → inclui `pwr:over16` com `warn`; `flex-440` (146 A/fase) → `pwr:ficha.qtyText === 'Mais de 125 A por fase'`; `scr:tiles.rule === '10×6 (colunas × filas por ecrã)'` para 5×3; `cab:rede20.qty === portsTotal`.
  - `routing.test.ts`: `wiringOrder(2,3)` → `[{row:2,col:0},{row:1,col:0},{row:0,col:0},{row:0,col:1},{row:1,col:1},{row:2,col:1}]`; `tileCircuitMap` para 10×6 Reto: 5 circuitos de 12, tile (row 5, col 0) é `circuit 0, index 0, isStart`, tile (row 0, col 1) é `circuit 0, index 11, isEnd`.
  - `validate.test.ts`: `roundHalf(5.3) === 5.5`, `roundHalf(5.2) === 5`; `assertScreens([{wM:0,hM:3}])` lança; `[{wM:NaN,…}]` lança; `[{wM:5.3,…}]` lança (não arredondado); `normalizeProjectInput` arredonda 5.3→5.5 e depois passa.
- [ ] **Step 2: Correr e ver falhar.** — [ ] **Step 3: Implementar.** — [ ] **Step 4: `npm test` → tudo PASS (golden da 1a intactos).**
- [ ] **Step 5: Commit** — `git add -- src/core tests/totals-golden.test.ts tests/picking.test.ts tests/routing.test.ts tests/validate.test.ts; git commit -m "core: totais chão/suspenso, picking list, routing e validação" -- <mesmos>`

---

### Task 1: Storage — projetos em IndexedDB e estado de separação

**Files:**
- Create: `src/storage/db.ts`, `src/storage/projects.ts`, `src/storage/picking-state.ts`
- Test: `tests/projects.test.ts`, `tests/picking-state.test.ts` (com `fake-indexeddb/auto`)

**Interfaces:**
- Produces: tipos `Project` (§6.2: `schema: 1, id, name, client, eventDate, createdAt, updatedAt, createdBy: 'comercial'|'armazem'|'draw'|'importado', brandId, controllerId, mount, redundancy, gapM, screens[], layout: null, picking: { items: Record<string, {status:'todo'|'done'|'falta'; missing?: number; changed?: boolean}>, checkedBy: string|null, checkedAt: string|null }, source?: { kind: 'link'|'file'|'calculator'|'manual'; at: string }`);
  `listProjects(): Promise<Project[]>` (ordenados por `updatedAt` desc), `getProject(id)`, `saveProject(p)` (atualiza `updatedAt`), `deleteProject(id)`, `newProject(partial): Project` (`id = crypto.randomUUID()`, defaults: `mount 'chao'`, `redundancy 'ports'`, `controllerId` default, `gapM 0.5`, `picking` vazio), `projectState(p, items: PickingItem[]): 'por-separar'|'em-curso'|'pronto'`, `projectProgress(p, items): { done: number; total: number; faltas: number }`;
  `setItemStatus(p, key, status)`, `setMissing(p, key, n, qty)` (clampa 0..qty; `n>0` ⇒ status `falta`, `n===0` ⇒ `todo`), `revalidatePicking(p, prevItems, nextItems): Project` (regra das Global Constraints), `checkProject(p, name)`, `uncheckProject(p)`; qualquer alteração de item num projeto `pronto` chama `uncheckProject`.

- [ ] **Step 1: Testes falhados** — CRUD básico; ordenação; `projectState` nos três casos; `setMissing` clamp; `revalidatePicking`: item `done` com qty igual mantém-se, qty diferente → `todo` + `changed`, `falta` com `missing 6` e nova qty 4 → `missing 4`; `checkProject` só quando `projectState` seria pronto (lança `Error('Projeto incompleto')` caso contrário); alterar item depois → `checkedBy null`.
- [ ] **Step 2–4: RED → implementar (`npm i idb-keyval; npm i -D fake-indexeddb`) → GREEN.**
- [ ] **Step 5: Commit** — `storage: projetos em IndexedDB e estado de separação`

---

### Task 2: Partilha — link `#p=`, ficheiro `.ledcalc` e reimportação

**Files:**
- Create: `src/storage/share.ts`
- Test: `tests/share-link.test.ts`

**Interfaces:**
- Produces: `encodeShareLink(p: Project, baseUrl: string): { url: string; ok: boolean; length: number }` (JSON sem `picking`, `createdAt/updatedAt` incluídos; deflate-raw via `CompressionStream('deflate-raw')`; base64url; `ok = url.length ≤ 2000`); `decodeShareLink(hashOrUrl): Promise<Project>` (valida `schema === 1`, normaliza medidas com `normalizeProjectInput`, `picking` vazio, `source.kind 'link'`); `toLedcalc(p): Blob` (JSON completo, `application/json`, nome `<slug>.ledcalc`); `fromLedcalc(text): Project`; `upsertImported(incoming: Project): Promise<{ project: Project; action: 'created'|'updated' }>` (mesmo `id` → `revalidatePicking` com os itens antes/depois e mantém `picking`; `source.at` = agora).

- [ ] **Step 1: Testes falhados** — round-trip link para o projeto composto (5 ecrãs) com `length < 600`; (nota: a v1.6.0 não exportava JSON — confirmado por grep — por isso não há importação de ficheiros da 1.6.0; o spec §4.3 fica corrigido nesta task: remover essa frase do spec no mesmo commit); 12 ecrãs + nome 120 chars → `ok false`; `decodeShareLink` rejeita `schema 2` e medidas inválidas (`RangeError`); `.ledcalc` round-trip preserva `picking`; `upsertImported` com id existente mantém ✓ dos itens iguais e marca `changed` nos alterados (Review Focus 1); id novo → `created`.
- [ ] **Step 2–4: RED → implementar → GREEN** (happy-dom tem `CompressionStream`? se não, correr este teste em `node` env — Node 24 tem-no em `globalThis`).
- [ ] **Step 5: Commit** — `storage: partilha por link, ficheiro .ledcalc e reimportação`

---

### Task 3: Folhas modais, formulário de projeto e "Guardar projeto" na Calculator

**Files:**
- Create: `src/ui/shared/sheet.ts`, `src/styles/sheet.css`, `src/ui/setup/form.ts`, `src/ui/setup/save-sheet.ts`
- Modify: `src/ui/calculator/view.ts` (`#btn-save` ativo), `src/app.ts`
- Test: `tests/sheet.test.ts`, `tests/project-form.test.ts`, `tests/save-sheet.test.ts`, `tests/e2e/setup.spec.ts` (screenshots `form-390.png`, `save-sheet-390.png`)

**Interfaces:**
- Produces: `openSheet({ title, body: Node, actions: {label, primary?, onClick}[] }): { close() }` — `role="dialog" aria-modal`, foco preso, Esc fecha, fundo opaco `--panel` com borda (sem blur), entra com `translateY(16px)→0` + opacity em `--m200`; `openProjectForm(p?: Project): Promise<Project|null>` (campos: nome*, cliente, data (`<input type=date>`), montagem (segmented Chão/Suspenso), redundância (Nenhuma/Por portas/Por unidade), controladora (select do catálogo), marca (botões 2×2 como a Calculator), lista de ecrãs com L×A e ± 0,5 m, adicionar/remover/reordenar; validação: nome obrigatório, ≥ 1 ecrã; devolve o projeto normalizado); `openSaveFromCalculator(state: CalcState, projects: Project[]): Promise<{ mode: 'new'|'append'; project: Project }|null>` (nome*, montagem, escolha "Novo projeto" / "Adicionar como ecrã a…" com lista dos projetos abertos); no `view.ts`, `#btn-save` → folha → `saveProject` → `toast('Projeto guardado')` → `location.hash = '#setup/' + id`.

- [ ] **Step 1: Testes falhados** — sheet: foco vai para o primeiro controlo, Tab circula, Esc fecha e devolve o foco; form: submeter sem nome mostra erro inline e não resolve; 5,3 m é arredondado para 5,5 na perda de foco; remover o único ecrã desativa "Guardar"; save-sheet: `append` acrescenta ecrã ao projeto escolhido e preserva o `picking` revalidado.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e com screenshots; ver os PNG e comparar a linguagem com os artboards.**
- [ ] **Step 5: Mostrar ao dono** — o formulário não tem artboard: anexar `form-390.png` e `save-sheet-390.png` ao relatório para o controlador os mostrar ao dono antes da Task 4 fechar.
- [ ] **Step 6: Commit** — `setup: folhas modais, formulário de projeto e guardar a partir da Calculator`

---

### Task 4: Setup — lista de projetos (artboard "Setup — projetos")

**Files:**
- Create: `src/ui/setup/list.ts`, `src/ui/setup/cards.ts`, `src/ui/setup/import-sheet.ts`, `src/styles/setup.css`
- Modify: `src/app.ts` (rota `#setup`), `src/ui/placeholder.ts` (remover Setup)
- Test: `tests/setup-list.test.ts`, `tests/e2e/setup.spec.ts` (screenshot `setup-list-390.png`, estado vazio `setup-empty-390.png`)

**Interfaces:**
- Produces: `mountSetupList(root, deps)`: pesquisa (nome/cliente, sem acentos), filtros em linha própria Todos/Abertos/Prontos (`aria-pressed`), cartões (`.pcard[data-id]`: nome, data `dd/mm/aaaa`, "N ecrãs · T tiles · marca", chip de estado `Por separar|Em curso|Pronto`, barra de progresso `done/total`, "N em falta" a vermelho, linha de origem "recebido por link em …" / "criado na Calculator" / "conferido por X"), botões `+ Novo` (→ `openProjectForm`) e `Importar` (→ `openImport`: separadores Ficheiro `.ledcalc` / Colar link / Ler QR (só se `BarcodeDetector` existir)), estado vazio com instrução e os dois botões. Clicar num cartão → `#setup/<id>`.

- [ ] **Step 1: Testes falhados** — render com 3 projetos nos três estados; filtro Prontos mostra 1; pesquisa "iapmei" encontra "IAPMEI Batalha"; estado vazio quando não há projetos; importar por texto colado com `#p=` chama `upsertImported` e navega para o projeto; link inválido → toast `'Link inválido'`.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e + screenshots comparados com o artboard (ordem, chips, cores).**
- [ ] **Step 5: Commit** — `setup: lista de projetos, pesquisa, filtros e importação`

---

### Task 5: Setup — picking list (artboard "Setup — picking list", separador Lista)

**Files:**
- Create: `src/ui/setup/project.ts`
- Modify: `src/app.ts` (rota `#setup/<id>`), `src/styles/setup.css`
- Test: `tests/setup-project.test.ts`, `tests/e2e/setup.spec.ts` (screenshots `setup-list-tab-390.png`, `setup-falta-390.png`)

**Interfaces:**
- Produces: `mountSetupProject(root, id, deps)`: cabeçalho (nome, data, "N ecrãs · T tiles · marca · Chão/Suspenso", botão Editar → `openProjectForm` → `revalidatePicking`), separadores `Lista · Plano · Sinal · Power` (`role=tablist`), **Lista**: barra de progresso + `"separados X de Y · N em falta"`, grupos `SCR · EST · CAB · PWR · CTRL` com os itens de `pickingItems`; cada item: botão ✓ (`aria-pressed`, item riscado quando `done`), nome, regra, `qtyText`, botão ⚠; em `falta`: cartão vermelho e segunda linha `"Em falta − N +"` com `"separados X de Y"`; itens `warn` sem botões; rodapé: **Enviar faltas** (ativo só com faltas; texto `"Faltas — <nome>\n- <item>: N de Q\n…"` via `shareSummary`), **PDF projeto** (Task 8), **Conferir** (ativo só com tudo `done` e zero faltas; pede nome numa folha, guarda `checkedBy`, fica verde `"Conferido ✓ por X"`). Estado persiste em cada toque (`saveProject`).

- [ ] **Step 1: Testes falhados** — render do projeto composto: 14 itens, progresso `0 de 14`; ✓ no primeiro → `1 de 14` e persistido (reler da DB); ⚠ → linha de faltas aparece, `+` incrementa até `qty`, `−` até 0 volta a `todo`; Conferir desativado até tudo `done`; depois de conferir, desmarcar um item limpa `checkedBy` (Review Focus 4); Enviar faltas desativado sem faltas e texto correto com uma falta.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e + screenshots vs artboard.**
- [ ] **Step 5: Commit** — `setup: picking list com estado, faltas, enviar faltas e conferir`

---

### Task 6: Plano / Sinal / Power em 2D (ecrã) e renderizador partilhado

**Files:**
- Create: `src/ui/shared/plan2d.ts`, `src/styles/plan2d.css`
- Modify: `src/ui/setup/project.ts` (separadores Plano/Sinal/Power)
- Test: `tests/plan2d.test.ts`, `tests/e2e/setup.spec.ts` (screenshots `setup-plano-390.png`, `setup-sinal-390.png`, `setup-power-390.png`, `setup-plano-1280.png`)

**Interfaces:**
- Produces: `planGeometry(r: ProjectResult, box: {w,h}, opts: {gapPx?: number}): { scale: number; screens: { x, y, w, h, tw, th }[]; groundY: number; totalW: number }` (ecrãs alinhados pela base, escala `min(maxTile, box.w / (Σtw + gaps), box.h / maxTh)`); `renderPlan2d(container, r, mode)`: `plan` = retângulos com cor suave por ecrã (`SOFT[]` da 1.6.0 em versão escura: 6 tons a 18 % sobre `--stage`), rótulo `E1`, largura por ecrã e total, linha de chão; `signal` = grelha de tiles por ecrã colorida por circuito (paleta `DIAG_PAL` adaptada: 8 cores distinguíveis), número do circuito no tile de início, ● no início e ▲ no fim (main/backup), legenda; `power` = tiles coloridos por fase L1 âmbar `#D97706` / L2 azul `#2563EB` / L3 verde `#16A34A` (fundo suave + borda), rótulo `CEn` no início de cada circuito, legenda com A por fase. Tudo SVG construído com `svg()` (sem inline style; cores por classe/`fill` attribute). Zoom simples: pinch/scroll nativo via `overflow:auto` e botões +/− que mudam `--zoom`.

- [ ] **Step 1: Testes falhados** — `planGeometry` do composto numa caixa 330×140 → escala ≤ 26, 5 ecrãs, bases alinhadas em `groundY`, larguras proporcionais; `renderPlan2d(signal)` para 5×3 gera 60 `<rect class="tile">` com `data-circuit` 0..4, 5 marcadores de início; `power` gera classes `ph-0/ph-1/ph-2` conforme `electrical.phases`.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e + screenshots comparados com o artboard (Plano) e verificados à mão (Sinal/Power).**
- [ ] **Step 5: Commit** — `setup: plano, sinal e power em 2D com renderizador partilhado`

---

### Task 7: Partilhar projeto — link, QR, ficheiro, abrir link recebido

**Files:**
- Create: `src/ui/shared/qr.ts`
- Modify: `src/ui/setup/project.ts` (botão Partilhar: folha com "Copiar link", "QR", "Guardar .ledcalc"), `src/ui/setup/import-sheet.ts` (Ler QR), `src/app.ts` (rota `#p=…` → folha "Guardar nos meus projetos" → `upsertImported` → `#setup/<id>`)
- Test: `tests/qr.test.ts`, `tests/open-link.test.ts`, `tests/e2e/setup.spec.ts` (abrir `/#p=<payload>` e ver a folha)

**Interfaces:**
- Produces: `qrDataUrl(text: string, sizePx = 512): Promise<string>` (`npm i qrcode`, `toDataURL` com `errorCorrectionLevel 'M'`, margem 2); `scanQr(video: HTMLVideoElement, onResult): { stop() }` (usa `BarcodeDetector({formats:['qr_code']})` + `getUserMedia({video:{facingMode:'environment'}})`; se indisponível, a UI não mostra o separador); Partilhar: "Copiar link" (`encodeShareLink`; se `ok === false` → toast `'Link demasiado grande — use o ficheiro .ledcalc'` e sem copiar — Review Focus 2), "Mostrar QR" (imagem do link na folha), "Guardar .ledcalc" (download via `<a download>` com `URL.createObjectURL`); abrir link: se o `id` já existir, a folha diz "Atualizar o projeto X (mantém o que já está separado)".

- [ ] **Step 1: Testes falhados** — `qrDataUrl` devolve `data:image/png`; abrir `#p=` com payload válido mostra a folha e, ao confirmar, guarda e navega; payload inválido → toast; link > 2000 → sem clipboard e toast.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e.**
- [ ] **Step 5: Commit** — `setup: partilhar por link, QR e ficheiro; abrir links recebidos`

---

### Task 8: Export Project PDF (plano multi-ecrã, sinal, power, picking list com QR)

**Files:**
- Create: `src/pdf/project.ts`, `src/pdf/plan-multi.ts`, `src/pdf/signal-power.ts`, `src/pdf/list.ts`
- Modify: `src/ui/setup/project.ts` (`PDF projeto` → import dinâmico), `src/pdf/header.ts` (se precisar de `pdfFooter`)
- Test: `tests/pdf-project.test.ts` (node), `tests/e2e/setup.spec.ts` (download e leitura do PDF)

**Interfaces:**
- Produces: `drawPlanMultiPdf(pdf, r, projName, logos)` (porta de `drawPlanPDF` 1669–1888: linha de chão a 125 mm, ecrãs com cores `SOFT`, gap mínimo 28 mm, cotas por ecrã e total, altura máx., escala `1:N`, carimbo) — cabeçalho novo (`pdfHeader`); `drawSignalPowerPdf(pdf, r)` (duas páginas A4 paisagem **vetoriais** a partir de `planGeometry`: Sinal = tiles por circuito com número e marcadores ● ▲, tabela à direita "porta → ecrã/circuito/tiles" por unidade main/backup; Power = tiles por fase, rótulos CEn, tabela "CE → fase → A"; é uma simplificação consciente do diagrama de cabos da 1.6.0 — chamada do plano); `drawPickingListPdf(pdf, r, items, p, logos, qrDataUrl)` (porta de `drawListPDF` 1477–1640 com os itens de `pickingItems`, caixinhas, categorias, resumo técnico com `unitsNeeded`, avisos, "Preparado/Conferido/Carregado por", e um **QR 28 mm** no canto superior direito do resumo com o link do projeto + texto "Abrir na app"); `saveProjectPdf(p, r)` → junta tudo como `exportProject` (folha p/n, data, nome `Smart-Led-Calc_Project_<slug>.pdf`).

- [ ] **Step 1: Testes falhados** — no node: projeto composto chão → PDF com 4 páginas e > 20 kB; suspenso → 4 páginas e tamanho diferente do chão; `drawPickingListPdf` chamado com `qrDataUrl = null` não lança. Conteúdo textual ("Spens" vs "Stacks", QR, cabeçalhos) é verificado no e2e lendo o ficheiro com Desktop Commander `read_file`, como na 1a. O QR é validado no teste unitário de `qr.ts` por round-trip com `jsqr` (`npm i -D jsqr`): `qrDataUrl(link)` → PNG → `jsQR` devolve o mesmo link.
- [ ] **Step 2–4: RED → implementar → GREEN; e2e download; ler o PDF e confirmar as 4 páginas, o QR na lista e os textos chão/suspenso.**
- [ ] **Step 5: Commit** — `pdf: export project com plano multi-ecrã, sinal, power e picking list com QR`

---

### Task 9: Layout largo do Setup, iOS persistente, rotas e offline

**Files:**
- Modify: `src/app.ts`, `src/styles/nav.css`, `src/styles/setup.css`, `vite.config.ts` (nada no SW além de confirmar o precache), `src/ui/setup/list.ts`
- Test: `tests/e2e/setup.spec.ts` (1280: painel dividido `setup-1280.png`), `tests/e2e/offline-setup.spec.ts`

**Interfaces:**
- Produces: a ≥ 900 px o Setup é painel dividido (lista 360 px à esquerda, projeto à direita; sem projeto selecionado mostra o estado "Escolhe um projeto"); rotas `#setup` e `#setup/<id>` partilham o mesmo mount em largo; `navigator.storage.persist()` pedido no primeiro arranque do Setup (resultado guardado em `localStorage` só como flag); em iOS Safari não instalado (`!matchMedia('(display-mode: standalone)').matches && /iPhone|iPad/.test(ua)`) a lista mostra um aviso fixo "Adiciona ao ecrã principal para não perderes a separação" com botão "Já instalei" que o esconde; offline e2e: carregar `/#setup`, criar um projeto, `setOffline(true)`, recarregar, abrir o projeto, marcar ✓, recarregar, ✓ continua (Review Focus 3).
- [ ] **Steps:** e2e falhado → implementar → GREEN; screenshot 1280 → **mostrar ao dono** (layout largo novo, §4.1) antes da Task 10.
- [ ] **Commit** — `setup: layout largo, persistência iOS e offline`

---

### Task 10: Beta 2 — versão, README, deploy `/beta/`, pré-release `v2.0.0-beta.2`

**Files:**
- Modify: `package.json` (+ `npm run sync-version`), `README.md` (secção Setup, partilha, PDF, QR), `.github/workflows/release.yml` (job `android`: publicar o APK na release — acrescentar `tagName: v__VERSION__` e `prerelease` iguais ao desktop, ou um passo `gh release upload` do artefacto; manter `continue-on-error`)
- Test: suite completa + e2e completo

- [ ] **Steps:** `npm version 2.0.0-beta.2 --no-git-tag-version` + sync; README; workflow; `npm test`, `npm run typecheck`, `npm run build`, `npx playwright test`; commit; **push `v2`** e `scripts/deploy-beta.ps1`; verificar `/beta/` (CSP, SW, `#setup` funciona, QR scan só com câmara — nota: `Permissions-Policy: camera=()` do nginx bloqueia o leitor em `/beta/`; acrescentar ao snippet de headers da beta `camera=(self)` e confirmar com `curl -I`); tag `v2.0.0-beta.2` → pré-release com APK anexado; `gh release view --json tagName` (latest) → ainda `v1.6.0`.
- [ ] **Commit** — `release: 2.0.0-beta.2 com Setup; APK na pré-release`

---

### Task 11: Release 2.0.0 em produção (requer autorização explícita do dono nesta task)

**Files:**
- Modify: `package.json` → `2.0.0` (+ sync), `src/app.ts` (no arranque: `caches.keys()` → apagar as que começam por `led-calc-` da 1.6.0), nginx `/etc/nginx/sites-available/led-calculator` (raiz passa a servir `/var/www/led-calculator` com a build 2.0: `no-cache` em `index.html|sw.js|manifest.webmanifest|registerSW.js`, `immutable` em `/assets/`, CSP snippet na raiz, `Permissions-Policy` com `camera=(self)`, `location = /beta { return 301 /; }` e `/beta/` → 301 para `/`), `scripts/deploy-prod.ps1` (igual ao beta, `VITE_BASE=/`, destino `/var/www/led-calculator`, swap atómico, backup prévio `tar` da 1.6.0 em `/root/backups/led-calculator-1.6.0-<data>.tgz`).
- Test: suite completa; verificação em produção.

- [ ] **Step 1: Pedir autorização ao dono** (AskUserQuestion) listando exatamente: push de `v2`, merge em `main` (fast-forward ou merge commit — PR #1), nginx raiz, deploy, tag `v2.0.0` (release final: o updater da 1.6.0 passa a propor a 2.0.0), remoção de `/beta/`.
- [ ] **Step 2: Executar por ordem:** versão 2.0.0 + README + commit; `npm test`/`build`/e2e; push; merge do PR #1 em `main` (sem squash: preservar os commits); backup da 1.6.0 no VPS; nginx (compor localmente, `scp`, `nginx -t`, reload); `scripts/deploy-prod.ps1`; verificar `https://led.smartvideo.tech/` (CSP, `no-cache`, `#setup`, offline após instalar PWA); tag `v2.0.0` a partir de `main`; `gh run watch`; `gh release view --json tagName` → `v2.0.0`, `isPrerelease false`, assets NSIS/DMG/APK/`latest.json`/`.sig`; instalar a 1.6.0 numa VM/pasta à parte e confirmar que "Atualizações" propõe a 2.0.0 (ou, no mínimo, `curl https://github.com/sharillas/Smart-Led-Calc/releases/latest/download/latest.json` mostra `2.0.0`).
- [ ] **Step 3: Rollback documentado** no README: restaurar `/root/backups/led-calculator-1.6.0-*.tgz` e a conf anterior do nginx.
- [ ] **Commit** — `release: 2.0.0 em produção; redirect de /beta/; limpeza de caches da 1.6.0`

---

## Fora desta fase (plano da fase 2 — Draw)
Mesa 24×12, deteção de ecrãs, routing com N por porta, pixel map h/v com forma real, enviar para o Setup; API opcional (fase 3).
