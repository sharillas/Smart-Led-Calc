# Smart Led Calc — SmartChoice LED Calculator

Ferramenta da Smartchoice para preparar ecrãs LED de eventos: tiles 500×500 mm (P2.6), controladoras
NovaStar, circuitos, quadro elétrico por fases, estrutura e material de armazém.

A 2.0 está organizada em três modos:

- **Calculator** (fase 1a) — um ecrã: medidas, tiles, resolução, proporção, peso, potência,
  ficha, controladora, stock por marca; partilhar resumo e PDF do plano; "Guardar projeto" passa-o para o Setup.
- **Setup** (fase 1b) — projetos com vários ecrãs, picking list do armazém, plano/sinal/power, partilha e PDF
  (ver [Setup](#setup)).
- **Draw** (fase 2) — desenho/planta.

Canais:

- **Web (PWA) beta 2.0:** https://led.smartvideo.tech/beta/
- **Web produção:** https://led.smartvideo.tech — continua na **1.6.0** até sair a 2.0.0 final.
- **Desktop / Android:** [Releases](https://github.com/sharillas/Smart-Led-Calc/releases) (Tauri 2).
  O APK Android anexado às pré-releases é uma pré-visualização sem assinatura: o Android não o instala tal como está.

## Setup

- **Projetos** — guardados no próprio dispositivo (IndexedDB), sem conta nem servidor. Cada projeto tem
  nome, cliente, data, marca, montagem (chão/suspenso) e um ou mais ecrãs; as medidas arredondam a 0,5 m.
  Estados: *Por separar*, *Em curso*, *Pronto*; filtros Todos / Abertos / Prontos. Também se cria a partir
  da Calculator ("Guardar projeto").
- **Picking list** — material por grupo (SCR ecrãs, EST estrutura, CAB cabos, PWR quadro, CTRL controladoras),
  com as regras e quantidades da 1.6.0. Cada item: **✓** separado ou **⚠** em falta (com quantas faltam).
  **Enviar faltas** copia/partilha a lista do que falta.
- **Conferir** — só fica ativo com tudo ✓ e zero faltas; regista quem conferiu e o projeto passa a *Pronto*.
  Mexer num item depois disso retira o estado Pronto.
- **Plano / Sinal / Power** — vistas 2D do projeto: disposição dos ecrãs, ordem dos cabos de sinal por porta
  (serpentina coluna a coluna) e circuitos de power.
- **Partilhar** — *Copiar link* (`…/#p=…`, só o projeto, sem o estado da separação; acima de ~2 000
  caracteres avisa e manda usar o ficheiro), *Mostrar QR* (o mesmo link) e *Guardar .ledcalc* (ficheiro com
  a lista e o que já está separado).
- **Abrir o que se recebe** — abrir um link mostra o resumo e "Guardar nos meus projetos"; se o projeto já
  existir, **atualiza-o** e mantém o que já está separado (itens cuja quantidade mudou voltam a por separar).
  Em *Importar*: ficheiro `.ledcalc`, colar link ou *Ler QR* (só onde há leitor nativo e câmara).
- **PDF projeto** — plano multi-ecrã, sinal, power e picking list, com QR do link do projeto.
- **Offline** — com a app instalada (PWA ou desktop/Android) a lista e os projetos abrem sem rede e as
  marcações ficam guardadas. **iPhone/iPad:** no Safari, sem "Adicionar ao ecrã principal", o iOS pode apagar
  os dados do site — a app mostra um aviso.
- **Ecrã largo** (≥ 900 px) — lista de projetos e projeto lado a lado; no telemóvel, um de cada vez.

## Stack

- Vite + TypeScript (sem framework); CSS próprio com tokens.
- `src/core/` é puro (sem DOM): todo o cálculo vive aí e é testado em Node.
- Tauri 2 para desktop/Android (updater assinado); PWA (vite-plugin-pwa) na web, funciona offline.
- jsPDF e as fontes (Rajdhani, Manrope) vão empacotados: nenhum pedido a CDN em runtime.

## Pastas

```
index.html                 raiz do Vite (sem JS/CSS inline)
public/                    icons/*, logos/*.svg
src/app.ts                 arranque, router por hash, navegação, registo do SW
src/core/                  tiles, ratio, circuits, electrical, controllers, compute, totals, picking,
                           routing, plan-geometry, validate, types
src/data/                  catalog.json (+ schema) e catalog.ts
src/storage/               IndexedDB (projetos, estado da separação) e partilha (link #p=, .ledcalc)
src/ui/calculator/         store, view, stage3d (palco), share
src/ui/setup/              lista de projetos, projeto (picking list e vistas), formulário, partilha, importar
src/ui/shared/             dom (el/svg/cls), format, toast, tauri, sheet, plan2d, qr, platform
src/ui/placeholder.ts      "em breve" para Draw
src/pdf/                   logos, header, plan (Calculator), project, list, plan-multi, signal-power
src/styles/                tokens, base, nav, calculator, stage, setup, sheet, plan2d
scripts/                   golden-v16, sync-version, make-icons, deploy-beta.ps1
tests/                     Vitest (*.test.ts), golden/ da v1.6.0, e2e/ (Playwright)
src-tauri/                 app Tauri (tauri.conf.json, Cargo.toml, ícones)
.github/workflows/         release.yml
docs/                      spec, planos, mockups e logos originais da Smartchoice
```

## Scripts

```bash
npm ci
npm run dev            # servidor Vite em http://localhost:5173
npm run build          # tsc + vite build → dist/
npm run preview        # serve o dist/ (com service worker)
npm test               # Vitest (uma vez)
npm run test:watch     # Vitest em modo watch
npm run typecheck      # tsc --noEmit
npm run golden         # regenera tests/golden/v16-cases.json
npm run icons          # public/icons/icon.svg → PNG da PWA
npx tauri icon public/icons/icon.svg   # ícones do Tauri (src-tauri/icons)
npm run sync-version   # copia a versão do package.json para tauri.conf.json e Cargo.toml
npm run tauri dev      # app desktop em modo dev (usa o servidor Vite)
npm run tauri build    # instaladores em src-tauri/target/release/bundle/
```

**Versão:** `package.json` é a fonte. `npm version <x>` corre o hook `version`, que faz o
`sync-version` e junta `tauri.conf.json`, `Cargo.toml` e `Cargo.lock` ao commit da versão.
O CI falha se as três versões não coincidirem.

## Testes

- **Vitest** (`npm test`): core, catálogo, golden, UI da Calculator (happy-dom), PDF (Node).
- **Playwright** (manual, não corre no CI): `npx playwright install chromium` uma vez e depois
  `npx playwright test`. Arranca sozinho o `dev` (5173) e um `build + preview` (4173) para a CSP e o
  offline. Os screenshots ficam em `tmp/screens/`.

### Golden da v1.6.0

`tests/golden/v16-cases.json` tem os resultados do cálculo original da 1.6.0 para os casos de
`tests/golden/inputs.json`; o `compute-golden.test.ts` garante que a 2.0 dá o mesmo. Para regenerar
(depois de mudar `inputs.json`): `npm run golden` — recorta o `diagCompute()` de
`git show v1.6.0:src/index.html` (a tag `v1.6.0` tem de existir localmente).

## CSP

Sem JS/CSS inline em lado nenhum. A política é
`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' …; object-src 'none'; base-uri 'none'`:

- **Tauri:** `app.security.csp` em `tauri.conf.json` (com `ipc:` e `http://ipc.localhost`);
  `devCsp` só para `tauri dev` (permite o HMR do Vite em `localhost:5173`).
- **Web:** o build injeta a mesma política num `<meta>` do `dist/index.html` (não no build do Tauri).
- **nginx (VPS):** `location /beta/` inclui `snippets/led-calculator-csp.conf` como cabeçalho.
  A `location /` (produção 1.6.0) não tem CSP. A beta usa `snippets/led-calculator-beta-headers.conf`
  (iguais aos da raiz, mas com `Permissions-Policy: camera=(self)` para o *Ler QR*).

## Releases

1. `npm version <x.y.z>` (ou `x.y.z-beta.N`) e `git push`.
2. `git tag vX.Y.Z` e `git push origin vX.Y.Z` — a tag tem de ser igual à versão do `package.json`.
3. O workflow `release` corre primeiro testes + build (job `check`) e só depois gera os instaladores
   (Windows NSIS, macOS ARM/Intel), assina os artefactos do updater e publica a release. O job `android`
   corre depois do desktop e anexa o APK universal à mesma release; se falhar, não bloqueia a release.
   **Atenção:** o APK ainda não é assinado — é uma pré-visualização que o Android não instala tal como está.
   Requer os secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Tags com `-` (ex.: `v2.0.0-beta.1`) saem como **pré-release**: o updater de produção lê
   `releases/latest/download/latest.json`, que aponta só para a última release final, por isso não as vê.
   O `latest.json` que conta é o da release final.

As chaves (keystore Android e chave privada do updater) **não** estão no repositório.

## Deploy web

- **Beta:** `powershell -ExecutionPolicy Bypass -File scripts/deploy-beta.ps1` — build com
  `VITE_BASE=/beta/`, envia para `/var/www/led-calculator-beta.new` e troca de pasta no fim
  (o site nunca fica vazio; a versão anterior fica em `led-calculator-beta.old`).
- **Produção** (`/`, `/var/www/led-calculator`): continua a **1.6.0** e não é tocada até à 2.0.0 final.
