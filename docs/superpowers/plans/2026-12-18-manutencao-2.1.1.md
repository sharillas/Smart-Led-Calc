# Smart Led Calc 2.1.1 — Manutenção (pontos adiados das fases 1b e 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar os pontos adiados nas revisões das fases 1b (Setup) e 2 (Draw) sem mudar regras de negócio aprovadas, e publicar 2.1.1 em produção.

**Architecture:** Alterações pequenas e locais nos módulos existentes (core, storage, UI, PDF, CI), cada uma com o seu teste. Nenhuma dependência nova. Ramo `maint-2.1.1` a partir de `main` (2.1.0).

**Tech Stack:** o mesmo da 2.1 (Vite 8 + TS 7 strict, Vitest 5, Playwright, jsPDF lazy, idb-keyval, vite-plugin-pwa, Tauri 2).

**Spec:** `docs/superpowers/specs/2026-12-16-smart-led-calc-2-design.md` + regras de cablagem do dono (18 dez): links tile-a-tile sempre 70 cm; porta→1.º tile cabo de rede 20 m ou 40 m (às vezes 6 numa malha de 30/40 m); tile→polvo Socapex 10 m; um salto entre tiles não adjacentes inicia um circuito novo.

## Global Constraints

- Nada do que já está aprovado muda de valor para projetos existentes **exceto** onde este plano o diz (routing com escolha de sentido: pode reduzir o nº de circuitos em formas em U/ponte; os retângulos e o L de referência mantêm-se). Golden da 1.6.0 intocado.
- CSP: sem `style=`/`on*=`/innerHTML com markup. PT-PT, sentence case. Motion tokens. Commits só com a identidade do dono, sem menções a IA.
- Nada é enviado para GitHub/VPS/produção nas tasks 0–3. A Task 4 executa a release 2.1.1 (push, merge, deploy, tag, portal) — autorizada pelo dono em 18 dez 02:26 ("faz-se deploy a tudo novamente e release 2.1.1").

## Review Focus

1. **Forma em U** (dois braços ligados por baixo) — com a escolha de sentido por coluna, o circuito segue sem cortar onde a adjacência o permite; o L de referência continua `[16,16,4,16,8]`. Teste em Task 0.
2. **Arrasto na diagonal** — pinta um traço ligado (4-vizinhança), nunca tiles só em contacto pelo canto. Teste em Task 2.
3. **Importar um `.ledcalc` por cima de um registo guardado corrompido** — repara-o em vez de falhar. Teste em Task 1.
4. **PDF com 150 circuitos** — páginas de continuação legíveis (teste visual, não só unitário). Task 3.
5. **Rótulo "ECRAN n" num L** — fica sobre tiles reais, não no vazio da caixa. Task 3.

---

### Task 0: Core — routing com escolha de sentido, pequenos limites e textos

**Files:** Modify `src/core/layout.ts`, `src/core/layout-compute.ts`, `src/core/picking.ts`, `src/core/controllers.ts` (só se o texto vier daqui — ver `pickingItems` para o item `ctrl:unidades`), `src/core/types.ts` (se precisar). Tests: `tests/layout.test.ts`, `tests/layout-compute.test.ts`, `tests/picking.test.ts`.

- [ ] **Step 1 — testes falhados**
  - `serpentineOrder`/`routeScreen`: nova regra de sentido por coluna — **prefere o sentido cujo primeiro tile é 4-adjacente ao último tile visitado**; sem adjacência possível em nenhum dos sentidos, mantém a paridade (par ↑, ímpar ↓) e corta o circuito. Testes: retângulo 5×3 → ordem igual à atual (`wiringOrder`); L de referência → `[16,16,4,16,8]` (inalterado: a coluna 4 não toca a 3 em nenhum sentido); **U** = `rect(0,6,0,2) ∪ rect(4,6,2,6) ∪ rect(0,6,6,8)` (dois braços 6×2 ligados por baixo por 2 filas) → um só circuito contínuo até 16 e corte só pelo `maxPort` (número de circuitos = `ceil(tt/16)`; nenhum par consecutivo não adjacente).
  - `perCircuit` de um ecrã mascarado = `min(maxPort, tt)`.
  - `computeLayout` devolve `layout` como cópia (`cells` novo array) — `r.layout !== p.layout` e `r.layout.cells !== p.layout.cells`.
  - `toggleCell(l, i, on)` lança `RangeError('Layout inválido')` para `i` fora de `[0, 288)`.
  - Picking: regra do item `Cabos rede 20m` passa a `"1 por porta (M main + B backup) · 20 m ou 40 m; 6 cabos podem ir numa malha de 30/40 m"` — **confirmar primeiro** o texto atual com `git show v1.6.0:src/index.html | Select-String "rede"`; manter o nome do item e a quantidade; o golden/picking tests que pinam a regra antiga são atualizados (é texto, não quantidade).
  - Item `ctrl:unidades`: `qtyText`/regra legíveis — quando `unitsNeeded > unitsMain`, regra `"<unitsMain> main + <unitsBackup> backup · <unitsNeeded> pela capacidade de tiles"`; caso normal mantém `"M main + B backup (1 por porta)"`? **Não**: a regra atual vem de 1.6.0 — manter; só o texto do aviso `ctrl:capacidade` passa a `"<tt> tiles > <unitsMain> × <maxTiles> — precisas de <unitsNeeded> unidades"`. Teste com o caso composto-ports do golden.
- [ ] **Step 2–4:** RED → implementar → `npm test` + `typecheck` GREEN (golden intactos: só textos de regra mudam onde dito).
- [ ] **Step 5: Commit** — `core: serpentina escolhe o sentido por adjacência; limites e textos da picking list`

---

### Task 1: Storage e partilha — robustez

**Files:** Modify `src/storage/projects.ts`, `src/storage/picking-state.ts`, `src/storage/share.ts`, `src/ui/setup/import-sheet.ts`. Tests: `tests/projects.test.ts`, `tests/picking-state.test.ts`, `tests/share-link.test.ts`, `tests/setup-list.test.ts`.

- [ ] **Step 1 — testes falhados**
  - `listProjects` com `updatedAt` igual ordena por `id` (determinista).
  - `setItemStatus(p, key, 'falta')` sem `missing` ⇒ `missing = 1`; `setMissing` continua a mandar.
  - `newProject({ picking: { items: {...} } })` não perde `checkedBy/checkedAt` (merge do objeto `picking`).
  - `decodeShareLink`/`fromLedcalc`: payload descomprimido acima de **1 MiB** → `Error('Link inválido')` / `Error('Ficheiro inválido')`.
  - `ledcalcFileName`: slug limitado a 60 caracteres.
  - Importar com `brandId` desconhecido cai no default (já) **e** `upsertImported` devolve `warnings: ['marca']` para a UI mostrar `toast('Marca desconhecida — usada <marca por defeito>')`.
  - `upsertImported` quando o registo existente está corrompido (`picking.items` não é objeto ou `layout` inválido) substitui-o pelo importado em vez de lançar (Review Focus 3).
  - `layout.cells` vazio na importação → `Error('Ficheiro inválido')`.
- [ ] **Step 2–4:** RED → GREEN. **Step 5: Commit** — `storage: ordenação determinista, limites de importação e reparação de registos`

---

### Task 2: UI — Setup e Draw (acessibilidade, navegação, toque)

**Files:** Modify `src/ui/setup/list.ts`, `src/ui/setup/import-sheet.ts`, `src/ui/setup/open-link.ts`, `src/ui/setup/project.ts`, `src/ui/shared/platform.ts`, `src/app.ts`, `src/ui/draw/{store,table}.ts`, `src/styles/setup.css`. Tests: `tests/setup-list.test.ts`, `tests/open-link.test.ts`, `tests/import-qr.test.ts`, `tests/breakpoint.test.ts`, `tests/draw-store.test.ts`, `tests/draw-view.test.ts`, `tests/draw-panel.test.ts`, `tests/setup-project.test.ts`, `tests/draw-send.test.ts`.

- [ ] **Step 1 — testes falhados**
  - Lista: `aria-live="polite"` só no contador "N projetos" (não na lista); a animação de entrada dos cartões só corre na primeira montagem (classe `is-fresh` removida após o primeiro render) — teste: pesquisar não volta a pôr a classe.
  - Importar: QR lido enquanto uma importação decorre → ignorado **com** `toast('Importação em curso')`.
  - `#p=` enquanto a folha "Guardar nos meus projetos" está aberta → fecha a anterior (resolve null) e abre a nova.
  - Open-link: ao cancelar, só escreve `#setup` se o hash ainda for o de origem (não desfaz um Back).
  - `isIosBrowser`: iPadOS com UA de Macintosh e `maxTouchPoints > 1` conta como iOS (injetar `maxTouchPoints` na `Platform`).
  - `watchBreakpoint`: usa `addEventListener` se existir, senão `addListener`.
  - Apagar projeto: Esc durante a eliminação em curso não liberta o botão (busy mantém-se até terminar).
  - Draw store: valida `brandId` contra o catálogo passado (não o global).
  - Células: `aria-label` inclui o circuito (`· circuito 3`) na vista Sinal e a fase (`· L2`) na Power.
  - Interpolação do arrasto: caminho **4-ligado** (passo em x e depois em y quando a linha é diagonal) — teste `(0,0)→(3,3)` pinta 7 células ligadas (Review Focus 2).
  - Testes em falta: re-render da mesa não corre quando só `name` muda; `navigator.clipboard` ausente → toast de erro; `#draw/<id>` inexistente → `toast('Projeto não encontrado')`; `checkedBy` após "Atualizar no Setup" com itens inalterados mantém-se e com alterados limpa-se.
- [ ] **Step 2–4:** RED → GREEN; `npx playwright test` completo verde (390 e 1280). **Step 5: Commit** — `ui: acessibilidade, navegação e toque no Setup e no Draw`

---

### Task 3: PDF e CI

**Files:** Modify `src/pdf/plan-multi.ts`, `src/pdf/signal-power.ts`, `.github/workflows/release.yml`. Tests: `tests/pdf-project.test.ts`.

- [ ] **Step 1 — testes falhados**
  - Rótulo `ECRAN n` (plano) centrado no **centróide das células reais** do ecrã (para retângulos é o mesmo ponto) — expor `labelAnchor(screen) → {x,y}` puro e testar com o L (cai dentro de uma célula pintada).
  - Banda de backup colapsada: quando `unitsBackup !== unitsMain` lista explicitamente `BACKUP k → MAIN j`; quando iguais mantém `"espelho dos Main 1–N"`.
  - `tableLayout`: uma banda nunca fica com menos de 2 linhas no fundo de uma coluna (move a banda para a coluna seguinte).
  - Marcadores ●/▲ e rótulos `CEn`: tamanho mínimo limitado a 60 % do tile (nunca maior que o tile).
  - Review Focus 4: gerar `tmp/pdf/project-150.pdf` (projeto com ~150 circuitos) e **ler** as páginas de continuação com `read_file`; corrigir o que não for legível.
  - CI: job `android` `if: ${{ !cancelled() && needs.check.result == 'success' }}`.
- [ ] **Step 2–4:** RED → GREEN. **Step 5: Commit** — `pdf: rótulos sobre tiles reais, tabelas de backup explícitas; ci: android só quando não cancelado`

---

### Task 3b: Draw — ferramenta "Ligar" (ligações manuais de sinal e power)

Aprovada pelo dono (18 dez): uma ferramenta **Ligar**; os circuitos de power são os mesmos do sinal (como em toda a app); o **primeiro tile tocado é o início do circuito** (onde entra o cabo da porta); **Repor automático** volta à serpentina. O desenho manual fica no projeto e viaja no link e no `.ledcalc`.

**Files:** Modify `src/core/types.ts`, `src/core/layout.ts`, `src/core/layout-compute.ts`, `src/ui/draw/{store,table,toolbar,view,panel}.ts`, `src/styles/draw.css`. Tests: `tests/layout.test.ts`, `tests/layout-compute.test.ts`, `tests/draw-store.test.ts`, `tests/draw-view.test.ts`, `tests/draw-panel.test.ts`, `tests/share.test.ts`, `tests/e2e/draw.spec.ts` (se existir; senão o spec do Draw que houver).

**Interfaces:**
- `Layout.manual?: number[][]` — circuitos manuais, cada um a lista **ordenada** de células globais (`row*24+col`); ausente/`undefined` = automático (serpentina). Nunca gravar `manual: []` (vazio ⇒ remover a chave).
- `pruneManual(l: Layout): number[][] | undefined` (puro, em `layout.ts`): remove células que já não estão em `cells`, corta cada circuito onde dois tiles consecutivos **não** são 4-adjacentes e onde passa `maxPort`, descarta circuitos vazios, devolve `undefined` quando não sobra nenhum. É a única regra de saneamento — usada por `normalizeLayout`, pelo store (depois de pintar/apagar/mudar `maxPort`) e por `computeLayout`.
- `normalizeLayout`: `manual` opcional; se presente tem de ser array de arrays de inteiros em `[0,288)`, cada célula em `cells`, **nenhuma célula em dois circuitos**; caso contrário `RangeError('Layout inválido')`; depois `pruneManual`.
- `routeScreen(s, maxPort, manual?: number[][], cols = 24)`: com `manual`, devolve os circuitos manuais cujo primeiro tile pertence ao ecrã `s`, pela ordem do array, em `TilePos` relativos à caixa; sem `manual`, a serpentina atual. Tiles do ecrã sem circuito manual **não** entram em nenhum circuito.
- `ScreenResult.unlinked?: number` — tiles do ecrã sem circuito (só com `manual`); `0` caso contrário. `ProjectResult.unlinked: number` (soma; `0` sem layout).
- `computeLayout`: `tt`, área, peso, caixas e estrutura continuam a contar **todos** os tiles; circuitos/portas/elétrica só os ligados; `stockOrder` = 0 nos tiles por ligar; `r.layout` copia também `manual` (array novo).
- Store: `DrawTool` ganha `'link'`. `link(i): 'added' | 'started' | 'cut' | 'closed' | 'ignored'` e `linkEnd(): void`, `resetManual(): void`; estado interno `open: number | null` (índice do circuito em construção em `layout.manual`, **não** persistido). Regras de `link(i)`:
  1. `i` não pintado → fecha o circuito aberto (`open = null`) e devolve `'closed'`.
  2. `i` já ligado em algum circuito → esse circuito fica truncado **antes** de `i` (remove `i` e tudo o que vem depois; se ficar vazio desaparece); `open = null`; devolve `'cut'`.
  3. Há circuito aberto, o último tile é 4-adjacente a `i` e o circuito tem `< maxPort` tiles → acrescenta; `'added'`.
  4. Caso contrário → novo circuito `[i]` no fim de `manual`, `open` aponta para ele; `'started'`. (A vista mostra `toast('Limite de N tiles por porta — novo circuito')` quando o motivo foi o limite e `toast('Tile não adjacente — novo circuito')` quando foi a adjacência; o store expõe o motivo em `lastReason: 'cap' | 'jump' | null`.)
  5. Ao passar a ter `manual`, as células que ainda não estão em nenhum circuito ficam "por ligar" (grey). Tudo via `set({layout:{...}})` para o rascunho `slc.draw` gravar `manual` (readDraft valida com `normalizeLayout`, que já aceita `manual`).
  - `paint`/`setMaxPort` passam o layout por `pruneManual` (apagar um tile corta o circuito nesse ponto; a cauda continua como circuito próprio).
  - `resetManual()`: remove `manual` (layout sem a chave), `open = null`.
  - `setTool(tool)`: mudar de ferramenta fecha o circuito aberto; escolher `'link'` com `view === 'plano'` muda a vista para `'sinal'`.
- Table: com `tool === 'link'` o `pointerdown` chama `store.link(i)`; o arrasto aplica `link` a cada célula do caminho 4-ligado (`cellsOnLine` da Task 2) sem repetir; **pointerup depois de um arrasto que passou por ≥ 2 células fecha o circuito** (`linkEnd`); um toque simples deixa-o aberto para continuar toque a toque. Teclado: Espaço/Enter com `link` chama `link(i)`; Esc chama `linkEnd()`. Render: nas vistas Sinal/Power o tile inicial de cada circuito ganha `is-start` (anel); com `manual`, tiles sem circuito ganham `is-unlinked` (cinzento, sem número) e `aria-label` termina em `· por ligar`; o tile inicial tem `· início`.
- Toolbar: segmento Ferramenta passa a Pintar / Apagar / **Ligar** / Mover (ícone de cabo: duas pontas ligadas por uma linha, 16 px, traço 2, como `HAND_ICON`). Quando `tool === 'link'` aparece uma segunda linha `dw-bar__row--link`: botão `Novo circuito` (`id="dw-link-new"`, chama `linkEnd`), botão `Repor automático` (`id="dw-link-reset"`, `disabled` sem `manual`; abre uma folha de confirmação igual à de "Limpar a mesa?" — título `Repor as ligações automáticas?`, texto `O desenho manual dos circuitos perde-se.`, botões `Cancelar` / `Repor` → `store.resetManual()` + `toast('Ligações automáticas repostas')`), e ajuda `Toca nos tiles pela ordem do cabo · toca num tile já ligado para cortar aí · solta o dedo para fechar o circuito`.
- Panel/cabeçalho: com `manual`, a linha de resumo do Draw acrescenta ` · ligações manuais`; com `unlinked > 0` acrescenta ` · <n> tiles por ligar` com classe `is-warn`; **Enviar para o Setup** continua permitido. No Setup, o cabeçalho do projeto (`src/ui/setup/project.ts`) mostra, quando `r.unlinked > 0`, a linha `<n> tiles por ligar — sem circuito nem porta` com classe `is-warn`; a picking list não muda (os itens contam só os circuitos ligados).
- Não mexe: Calculator, PDF (usa `circuitPath` — já honra o manual), picking list (circuitos só os ligados).

- [ ] **Step 1 — testes falhados (core)** `tests/layout.test.ts`, `tests/layout-compute.test.ts`
  - `pruneManual`: `{cells:[0,1,2,3], manual:[[0,1,2,3]], maxPort:2}` → `[[0,1],[2,3]]`; `manual:[[0,1,5]]` (5 não adjacente a 1) → `[[0,1],[5]]` se 5 ∈ cells, `[[0,1]]` se não; `manual:[[9]]` com 9 ∉ cells → `undefined`.
  - `normalizeLayout` rejeita `manual:[[0],[0]]` (duplicado) e `manual:[[300]]`; aceita e devolve `manual` saneado; sem `manual` devolve objeto **sem** a chave.
  - `routeScreen` com manual num 2×2 (cells 0,1,24,25): `manual:[[25,24,0,1]]` → um circuito com `TilePos` `[{row:1,col:1},{row:1,col:0},{row:0,col:0},{row:0,col:1}]`; `manual:[[0,1]]` → um circuito de 2 e `unlinked = 2` no `computeLayout`; `stockOrder` tem 0 nos tiles 24 e 25; `r.tt === 4`, `r.circuits.length === 1`.
  - Dois ecrãs: cada circuito manual cai no ecrã do seu primeiro tile; a numeração global segue a ordem dos ecrãs.
- [ ] **Step 2 — testes falhados (store)** `tests/draw-store.test.ts`
  - Máquina de estados de `link`: sequência numa linha de 4 tiles com `maxPort 3`: `link(0)→'started'`, `link(1)→'added'`, `link(2)→'added'`, `link(3)→'started'` com `lastReason==='cap'` e `manual` `[[0,1,2],[3]]`; `link(24)` (não pintado) → `'closed'`; `link(1)` → `'cut'` e `manual` `[[0],[3]]`; `link(2)` → `'started'` (`lastReason === null`); `link(26)` pintado mas não adjacente → `'started'` com `lastReason==='jump'`.
  - `paint(2,false)` com `manual:[[0,1,2,3]]` → `[[0,1],[3]]`; `setMaxPort(2)` com `[[0,1,2,3]]` → `[[0,1],[2,3]]`; `resetManual()` → `'manual' in layout === false`; `setTool('link')` com `view:'plano'` → `view==='sinal'`; rascunho `slc.draw` guarda e repõe `manual`.
- [ ] **Step 3 — testes falhados (UI)** `tests/draw-view.test.ts`, `tests/draw-panel.test.ts`, `tests/share.test.ts`
  - Toolbar tem 4 ferramentas; com `link` aparecem `#dw-link-new` e `#dw-link-reset` (disabled sem manual); confirmação de Repor.
  - Table: `pointerdown` em tile pintado com `link` cria circuito; classes `is-start`/`is-unlinked`; `aria-label` com `· início` / `· por ligar`; arrasto por 3 células + `pointerup` fecha (o toque seguinte noutro tile adjacente começa circuito novo).
  - Resumo com ` · ligações manuais` e ` · 2 tiles por ligar`.
  - Share: `encodeShareLink`/`decodeShareLink` e `toLedcalc`/`fromLedcalc` preservam `manual`.
- [ ] **Step 4:** RED → implementar → `npm test`, `npm run typecheck`, `npx playwright test` (390 e 1280) GREEN; screenshot `tmp/screens/draw-link-390.png` com um circuito manual e tiles por ligar, lido com `read_file`.
- [ ] **Step 5: Commit** — `draw: ferramenta Ligar para desenhar os circuitos de sinal e power à mão`

---

### Task 4: Release 2.1.1 (autorizada)

- [ ] `npm version 2.1.1 --no-git-tag-version` + `npm run sync-version`; README: versão 2.1.1, nota dos cabos de rede (20/40 m, malha), secção Draw com a ferramenta Ligar, rollback cita backup `led-calculator-2.1.0-*.tgz`; `scripts/deploy-prod.ps1` `$live = '2.1.0'`. `npm test`, `typecheck`, `build`, `npx playwright test` completo.
- [ ] Commit `release: 2.1.1`; `git push -u origin maint-2.1.1`; PR → `main` (merge commit); `git checkout main && git pull --ff-only`.
- [ ] VPS: `scripts/deploy-prod.ps1` (backup `led-calculator-2.1.0-<data>.tgz`), `nginx -t` (sem alterações de conf), verificar `/` (200, CSP, no-cache, JS com `2.1.1`), smoke ao vivo 1280/390.
- [ ] `git tag v2.1.1` em `main` + push; acompanhar o workflow; `gh release view v2.1.1` (final, latest), `latest.json` → 2.1.1.
- [ ] Portal smartvideo.tech: projeto `smart-led-calc` → `version 2.1.1`, links dos ficheiros para `v2.1.1`, `updated_at` (script como o da 2.1.0; backup da BD antes).
- [ ] Repo: README em `main` já atualizado pelo commit; confirmar badges.

---

## Fora deste plano
Assinatura do APK (precisa de keystore do dono); fase 3 (API de sincronização).
