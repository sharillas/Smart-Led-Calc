# Smart Led Calc â€” SmartChoice LED Calculator

[![Release](https://img.shields.io/github/v/release/sharillas/Smart-Led-Calc?label=release&color=36C5D9)](https://github.com/sharillas/Smart-Led-Calc/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/sharillas/Smart-Led-Calc/release.yml?label=build)](https://github.com/sharillas/Smart-Led-Calc/actions/workflows/release.yml)
[![Linguagem principal](https://img.shields.io/github/languages/top/sharillas/Smart-Led-Calc)](https://github.com/sharillas/Smart-Led-Calc)
[![Web app](https://img.shields.io/badge/web%20app-led.smartvideo.tech-36C5D9)](https://led.smartvideo.tech)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?logo=pwa&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri%202-24C8D8?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?logo=rust&logoColor=white)
![CSS](https://img.shields.io/badge/CSS-1572B6?logo=css&logoColor=white)
![HTML](https://img.shields.io/badge/HTML-E34F26?logo=html5&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)
![jsPDF](https://img.shields.io/badge/jsPDF-b30b00)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)

Ferramenta da Smartchoice para preparar ecrÃ£s LED de eventos: tiles 500Ã—500 mm (P2.6), controladoras
NovaStar, circuitos, quadro elÃ©trico por fases, estrutura e material de armazÃ©m.

A 2.2 (`2.2.0`) estÃ¡ organizada em trÃªs modos:

- **Calculator** (fase 1a) â€” um ecrÃ£: medidas, tiles, resoluÃ§Ã£o, proporÃ§Ã£o, peso, potÃªncia,
  ficha, controladora, stock por marca; partilhar resumo e PDF do plano; "Guardar projeto" passa-o para o Setup.
- **Setup** (fase 1b) â€” projetos com vÃ¡rios ecrÃ£s, picking list do armazÃ©m, plano/sinal/power, partilha e PDF
  (ver [Setup](#setup)).
- **Draw** (fase 2) â€” mesa de 24 Ã— 12 m onde se pintam tiles, com ecrÃ£s, circuitos (automÃ¡ticos ou
  desenhados Ã  mÃ£o com **Ligar**), pixel map e envio para o Setup (ver [Draw](#draw)).

Canais:

- **Web (PWA):** https://led.smartvideo.tech â€” versÃ£o em produÃ§Ã£o. `/beta/` serve a versÃ£o em teste quando existe uma; caso contrÃ¡rio redireciona para a produÃ§Ã£o.
  Ao abrir a 2.x pela primeira vez, as caches da 1.6.0 (`led-calc-*`) sÃ£o apagadas. O service worker da raiz
  nÃ£o responde a navegaÃ§Ãµes para `/beta/` (vÃ£o sempre ao servidor).
- **Desktop:** [Releases](https://github.com/sharillas/Smart-Led-Calc/releases) (Tauri 2; Windows e macOS,
  com atualizaÃ§Ã£o automÃ¡tica).
- **Android:** o APK sÃ³ Ã© anexado Ã s **prÃ©-releases** (`x.y.z-beta.N`) e Ã© uma prÃ©-visualizaÃ§Ã£o sem assinatura:
  o Android nÃ£o o instala tal como estÃ¡. As releases finais saem sem APK.

## Screenshots

| Calculator | Setup â€” picking list | Draw |
| --- | --- | --- |
| [![Calculator](docs/screenshots/calculator-1280.png)](docs/screenshots/calculator-1280.png) | [![Setup](docs/screenshots/setup-1280.png)](docs/screenshots/setup-1280.png) | [![Draw](docs/screenshots/draw-1280.png)](docs/screenshots/draw-1280.png) |
| Um ecrÃ£: medidas, tiles, resoluÃ§Ã£o, proporÃ§Ã£o, peso, potÃªncia, ficha e stock, com o palco em 3D. | Projetos do armazÃ©m com âœ“ / em falta, Conferir, PDF e partilha por link, QR ou ficheiro. | Mesa 24 Ã— 12 m: ecrÃ£s detetados, circuitos por N tiles por porta, pixel map para o media server. |

| Setup â€” Sinal | Draw â€” Power | TelemÃ³vel |
| --- | --- | --- |
| [![Sinal](docs/screenshots/setup-sinal-1280.png)](docs/screenshots/setup-sinal-1280.png) | [![Power](docs/screenshots/draw-power-1280.png)](docs/screenshots/draw-power-1280.png) | [![Calculator no telemÃ³vel](docs/screenshots/calculator-390.png)](docs/screenshots/calculator-390.png) [![Setup no telemÃ³vel](docs/screenshots/setup-390.png)](docs/screenshots/setup-390.png) [![Draw no telemÃ³vel](docs/screenshots/draw-390.png)](docs/screenshots/draw-390.png) |
| Circuitos de sinal com a forma real de cada ecrÃ£ (um L fica um L). | Fases L1/L2/L3 por circuito, CE1+2 = L1, CE3+4 = L2, CE5+6 = L3. | A mesma app instalada como PWA: Calculator, picking list e Draw com a ferramenta Mover. |

## Setup

- **Projetos** â€” guardados no prÃ³prio dispositivo (IndexedDB), sem conta nem servidor. Cada projeto tem
  nome, cliente, data, marca, montagem (chÃ£o/suspenso) e um ou mais ecrÃ£s; as medidas arredondam a 0,5 m.
  Estados: *Por separar*, *Em curso*, *Pronto*; filtros Todos / Abertos / Prontos. TambÃ©m se cria a partir
  da Calculator ("Guardar projeto").
- **Picking list** â€” material por grupo (SCR ecrÃ£s, EST estrutura, CAB cabos, PWR quadro, CTRL controladoras),
  com as regras e quantidades da 1.6.0. Cada item: **âœ“** separado ou **âš ** em falta (com quantas faltam).
  **Enviar faltas** copia/partilha a lista do que falta.
- **Controladora e redundÃ¢ncia** â€” num projeto feito no Draw a controladora escolhe-se na *Cablagem* do
  Draw e aparece sÃ³ de leitura no formulÃ¡rio ("Escolhida no Draw"); a redundÃ¢ncia
  continua editÃ¡vel. Com redundÃ¢ncia *Portas* que precise de uma controladora backup, a picking
  list acrescenta o item **Splitter HDMI/DP** (um por par main + backup).
- **Conferir** â€” sÃ³ fica ativo com tudo âœ“ e zero faltas; regista quem conferiu e o projeto passa a *Pronto*.
  Mexer num item depois disso retira o estado Pronto.
- **Plano / Sinal / Power** â€” vistas 2D do projeto: disposiÃ§Ã£o dos ecrÃ£s, ordem dos cabos de sinal por porta
  (serpentina coluna a coluna) e circuitos de power.
- **Partilhar** â€” *Copiar link* (`â€¦/#p=â€¦`, sÃ³ o projeto, sem o estado da separaÃ§Ã£o; acima de ~2 000
  caracteres avisa e manda usar o ficheiro), *Mostrar QR* (o mesmo link) e *Guardar .ledcalc* (ficheiro com
  a lista e o que jÃ¡ estÃ¡ separado).
- **Abrir o que se recebe** â€” abrir um link mostra o resumo e "Guardar nos meus projetos"; se o projeto jÃ¡
  existir, **atualiza-o** e mantÃ©m o que jÃ¡ estÃ¡ separado (itens cuja quantidade mudou voltam a por separar).
  Em *Importar*: ficheiro `.ledcalc`, colar link ou *Ler QR* (sÃ³ onde hÃ¡ leitor nativo e cÃ¢mara).
- **PDF projeto** â€” plano multi-ecrÃ£, sinal, power e picking list, com QR do link do projeto.
- **Offline** â€” com a app instalada (PWA ou desktop/Android) a lista e os projetos abrem sem rede e as
  marcaÃ§Ãµes ficam guardadas. **iPhone/iPad:** no Safari, sem "Adicionar ao ecrÃ£ principal", o iOS pode apagar
  os dados do site â€” a app mostra um aviso.
- **EcrÃ£ largo** (â‰¥ 900 px) â€” lista de projetos e projeto lado a lado; no telemÃ³vel, um de cada vez.

## Draw

[![Draw com a ferramenta Cablagem](docs/screenshots/draw-cablagem-1280.png)](docs/screenshots/draw-cablagem-1280.png)

*Cablagem: controladora MCTRL 4K com redundÃ¢ncia por portas â€” P1â€“P8 main, P9â€“P16 backup; o pilar foi ligado Ã  mÃ£o na P5 (rÃ³tulos P5.1â€¦, setas de direÃ§Ã£o, Â«â† P12Â» no Ãºltimo tile de cada cadeia).*

- **A mesa** â€” 24 Ã— 12 m, 1 quadrado = 1 tile (500 Ã— 500 mm). Cria-se (**Criar**) e apaga-se (**Apagar**) com clique, arrasto
  ou toque. Desenhado para portÃ¡til, mas usÃ¡vel no telemÃ³vel (ver abaixo).
- **No telemÃ³vel** â€” o Draw abre em **Mover** e com a mesa toda Ã  vista, sem deslize horizontal da pÃ¡gina.
  Um dedo faz o que a ferramenta diz (*Criar*, *Apagar*, *Cablagem* ou, em *Mover*, desliza a mesa); dois dedos
  deslizam e fazem zoom em qualquer ferramenta, sem pintar nada. **âˆ’**, **Ajustar** e **+** (por cima da mesa)
  dÃ£o zoom e enquadram o desenho, e **Anular** desfaz o Ãºltimo traÃ§o. Marca, tiles por porta e vista ficam
  no painel Â«Marca, tiles por porta e vistaÂ», logo abaixo da mesa. Tocar fora da mesa desliza a pÃ¡gina.
- **EcrÃ£s** â€” um ecrÃ£ Ã© um conjunto de tiles ligados pelos lados (4-vizinhanÃ§a): dois tiles sÃ³ tocados na
  diagonal contam como ecrÃ£s separados. Pintar um tile que junta dois ecrÃ£s faz deles um sÃ³ e renumera-os
  (`E1â€¦`, por coluna e depois por linha).
- **Circuitos** â€” escolhe-se quantos tiles por porta (4â€“16, defeito 16). Em cada ecrÃ£ o cabo vai coluna a
  coluna, em serpentina, em troÃ§os desse tamanho (o Ãºltimo leva o resto); desde a 2.1.1 cada coluna Ã©
  percorrida no sentido que a liga Ã  anterior, por isso um U ou uma ponte fica num sÃ³ circuito quando os
  tiles sÃ£o vizinhos. Fases, ficha, stock e controladoras seguem as regras de sempre do cÃ¡lculo. Entre
  tiles sÃ³ hÃ¡ links de 70 cm: quando o tile seguinte nÃ£o Ã© vizinho do anterior (ex.: do fundo da perna de
  um L para o braÃ§o), o circuito termina aÃ­ e o tile seguinte comeÃ§a um circuito novo (nova porta e novo
  PowerCon CE). Da porta da controladora ao primeiro tile vai um cabo de rede de 20 m ou 40 m (6 cabos
  podem ir numa malha de 30/40 m); do tile ao polvo Socapex vai sempre um cabo de 10 m.
- **Criar** â€” cada tile mostra em pequeno, no canto superior esquerdo, a sua coordenada na mesa (coluna
  em letra, linha em nÃºmero: `A1â€¦X12`), com rÃ©guas Ã  volta da mesa que acompanham o zoom. SÃ³ em Criar:
  nas outras ferramentas as coordenadas e as rÃ©guas nÃ£o aparecem.
- **Cablagem** â€” desenhar a cablagem de sinal como no armazÃ©m, nas vistas *Sinal* e *Power* (que
  partilham os mesmos circuitos). No painel de portas escolhes a **controladora** (a escolha segue para o
  projeto no Setup) e a **redundÃ¢ncia** (*Sem*, *Portas* ou *Unidade*). Com vÃ¡rias unidades hÃ¡
  **separadores** `Ctrl 1 Â· 12/16 portas`; cada porta Ã© uma chip `P3 Â· 25 %` com a ocupaÃ§Ã£o **dessa
  porta** (tiles na porta Ã· tiles por porta; nÃ£o hÃ¡ percentagem por unidade) e a cor do cabo. Escolhe uma
  porta e arrasta o dedo (ou o rato) a partir do primeiro tile, de tile em tile, sÃ³ por vizinhos; ao chegar
  ao limite a porta fica a 100 % e o traÃ§o pÃ¡ra com um aviso. Tocar num tile jÃ¡ ligado corta aÃ­: o tile
  tocado fica como fim da cadeia, o resto cai e podes continuar a arrastar a partir dele. Cada tile mostra
  `P1.1`, `P1.2`â€¦ (porta e ordem, em pequeno no canto superior esquerdo; com vÃ¡rias unidades
  `C2Â·P1.3`), o primeiro tem o anel de entrada e as setas dÃ£o o sentido do cabo. O primeiro toque num
  circuito automÃ¡tico fixa nas portas atuais todos os circuitos da mesa (a imagem nÃ£o muda) e sÃ³ depois
  aplica o toque. Os tiles sem porta ficam a cinzento e o resumo, a picking list e o PDF avisam "N tiles
  por ligar". **Repor automÃ¡tico** (com confirmaÃ§Ã£o) volta Ã  serpentina e Ã s portas por ordem.
  Com redundÃ¢ncia *Portas*, as portas backup sÃ£o as livres da mesma controladora a seguir Ã s main
  (MCTRL 4K: P1â€“P8 main, P9â€“P16 backup) e cada uma liga ao **Ãºltimo tile** da cadeia da sua main (o tile
  mostra `â† P9`; as chips backup `P9 â† P1` nÃ£o se escolhem). Se numa unidade sobrarem menos portas
  livres do que cadeias main, essa unidade ganha uma **controladora backup** e a picking list leva o
  item **Splitter HDMI/DP** (o sinal do media server ou presentation switcher tem de ser dividido).
  O desenho fica guardado no projeto e viaja no link e no `.ledcalc`.
- **Vistas** â€” *Plano* (os tiles alÃ©m do stock da marca â€” a partir do tile stock + 1, pela ordem de
  cablagem â€” ficam a vermelho), *Sinal* (ordem dos cabos por porta) e *Power* (circuitos por fase).
  O painel mostra os totais e a ficha.
- **Pixel map** â€” *Horizontal* (ecrÃ£s lado a lado) ou *Vertical* (empilhados), pela ordem `E1â€¦`, a 192 px
  por tile, com a forma real de cada ecrÃ£ (os tiles vazios ficam vazios). **Copiar para Resolume / Pixera**
  copia texto simples: uma linha de cabeÃ§alho com o modo e o canvas em px e uma linha por ecrÃ£ com
  posiÃ§Ã£o x/y, largura Ã— altura em px, colunas Ã— linhas e nÃºmero de tiles.
- **Rascunho** â€” a mesa (com nome, marca, tiles por porta, vista e pixel map) fica guardada no
  dispositivo; recarregar a pÃ¡gina nÃ£o a perde.
- **Enviar para o Setup** â€” cria um projeto com a mesa (nome, cliente, data, montagem, redundÃ¢ncia). Se a
  mesa veio de um projeto (*Abrir no Draw*), o botÃ£o passa a **Atualizar no Setup**: o projeto mantÃ©m o
  id e o que jÃ¡ estava separado; os itens cuja quantidade mudou voltam a *por separar*. Depois de
  **Enviar** (projeto novo), a mesa fica vazia e o rascunho Ã© apagado.
- **Projetos do Draw no Setup** â€” a picking list, o Plano/Sinal/Power e o PDF usam os tiles reais
  pintados. No formulÃ¡rio os ecrÃ£s sÃ£o sÃ³ de leitura ("Abrir no Draw" para os mudar). Os ecrÃ£s gravados no
  projeto sÃ£o as caixas envolventes e, **nas formas nÃ£o retangulares, a estrutura de chÃ£o Ã© calculada pela
  caixa envolvente**, nÃ£o pelos tiles pintados.
- **Compatibilidade** â€” projetos do Draw usam `schema 2`; a versÃ£o 2.0 nÃ£o os abre (mostra "VersÃ£o de
  projeto nÃ£o suportada"). Os projetos sem desenho (ecrÃ£s medidos no Setup ou na Calculator) continuam
  `schema 1` e abrem na 2.0. Na 2.2 os projetos do Draw ganham a controladora e as portas escolhidas;
  a 2.1.x ignora esses campos (perde-se a porta escolhida, o resto fica). Os projetos com redundÃ¢ncia
  *Portas* sÃ£o revalidados uma vez: a nova regra de backups pode **reduzir o nÃºmero de
  controladoras** (ex.: 8 cadeias numa MCTRL 4K passam de 2 unidades para 1).

## Stack

- Vite + TypeScript (sem framework); CSS prÃ³prio com tokens.
- `src/core/` Ã© puro (sem DOM): todo o cÃ¡lculo vive aÃ­ e Ã© testado em Node.
- Tauri 2 para desktop/Android (updater assinado); PWA (vite-plugin-pwa) na web, funciona offline.
- jsPDF e as fontes (Rajdhani, Manrope) vÃ£o empacotados: nenhum pedido a CDN em runtime.

## Pastas

```
index.html                 raiz do Vite (sem JS/CSS inline)
public/                    icons/*, logos/*.svg
src/app.ts                 arranque, router por hash, navegaÃ§Ã£o, registo do SW
src/core/                  tiles, ratio, circuits, electrical, controllers, compute, totals, picking,
                           routing, plan-geometry, validate, types
src/data/                  catalog.json (+ schema) e catalog.ts
src/storage/               IndexedDB (projetos, estado da separaÃ§Ã£o) e partilha (link #p=, .ledcalc)
src/ui/calculator/         store, view, stage3d (palco), share
src/ui/setup/              lista de projetos, projeto (picking list e vistas), formulÃ¡rio, partilha, importar
src/ui/shared/             dom (el/svg/cls), format, toast, tauri, sheet, plan2d, qr, platform
src/ui/draw/               mesa, painel, pixel map, folha "Enviar para o Setup", rascunho (store)
src/pdf/                   logos, header, plan (Calculator), project, list, plan-multi, signal-power
src/styles/                tokens, base, nav, calculator, stage, setup, sheet, plan2d
scripts/                   golden-v16, sync-version, make-icons, deploy-beta.ps1, deploy-prod.ps1
tests/                     Vitest (*.test.ts), golden/ da v1.6.0, e2e/ (Playwright)
src-tauri/                 app Tauri (tauri.conf.json, Cargo.toml, Ã­cones)
.github/workflows/         release.yml
docs/                      spec, planos, mockups e logos originais da Smartchoice
```

## Scripts

```bash
npm ci
npm run dev            # servidor Vite em http://localhost:5173
npm run build          # tsc + vite build â†’ dist/
npm run preview        # serve o dist/ (com service worker)
npm test               # Vitest (uma vez)
npm run test:watch     # Vitest em modo watch
npm run typecheck      # tsc --noEmit
npm run golden         # regenera tests/golden/v16-cases.json
npm run icons          # public/icons/icon.svg â†’ PNG da PWA
npx tauri icon public/icons/icon.svg   # Ã­cones do Tauri (src-tauri/icons)
npm run sync-version   # copia a versÃ£o do package.json para tauri.conf.json, Cargo.toml e Cargo.lock
npm run tauri dev      # app desktop em modo dev (usa o servidor Vite)
npm run tauri build    # instaladores em src-tauri/target/release/bundle/
```

**VersÃ£o:** `package.json` Ã© a fonte. `npm version <x>` corre o hook `version`, que faz o
`sync-version` e junta `tauri.conf.json`, `Cargo.toml` e `Cargo.lock` ao commit da versÃ£o.
O CI falha se as trÃªs versÃµes nÃ£o coincidirem.

## Testes

- **Vitest** (`npm test`): core, catÃ¡logo, golden, UI da Calculator (happy-dom), PDF (Node).
- **Playwright** (manual, nÃ£o corre no CI): `npx playwright install chromium` uma vez e depois
  `npx playwright test`. Arranca sozinho o `dev` (5173) e um `build + preview` (4173) para a CSP e o
  offline. Os screenshots ficam em `tmp/screens/`.

### Golden da v1.6.0

`tests/golden/v16-cases.json` tem os resultados do cÃ¡lculo original da 1.6.0 para os casos de
`tests/golden/inputs.json`; o `compute-golden.test.ts` garante que a 2.0 dÃ¡ o mesmo. Para regenerar
(depois de mudar `inputs.json`): `npm run golden` â€” recorta o `diagCompute()` de
`git show v1.6.0:src/index.html` (a tag `v1.6.0` tem de existir localmente).

## CSP

Sem JS/CSS inline em lado nenhum. A polÃ­tica Ã©
`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' â€¦; object-src 'none'; base-uri 'none'`:

- **Tauri:** `app.security.csp` em `tauri.conf.json` (com `ipc:` e `http://ipc.localhost`);
  `devCsp` sÃ³ para `tauri dev` (permite o HMR do Vite em `localhost:5173`).
- **Web:** o build injeta a mesma polÃ­tica num `<meta>` do `dist/index.html` (nÃ£o no build do Tauri).
- **nginx (VPS):** a `location /` inclui `snippets/led-calculator-csp.conf` como cabeÃ§alho e
  `snippets/led-calculator-headers.conf` (com `Permissions-Policy: camera=(self)` para o *Ler QR*).
  `index.html`, `sw.js`, `manifest.webmanifest` e `registerSW.js` vÃ£o com `no-cache`; `/assets/` com `immutable`.
  `/beta` e `/beta/â€¦` respondem 301 para `/`.

## Releases

1. `npm version <x.y.z>` (ou `x.y.z-beta.N`) e `git push`.
2. `git tag vX.Y.Z` e `git push origin vX.Y.Z` â€” a tag tem de ser igual Ã  versÃ£o do `package.json`.
3. O workflow `release` corre primeiro testes + build (job `check`) e sÃ³ depois gera os instaladores
   (Windows NSIS, macOS ARM/Intel), assina os artefactos do updater e publica a release. O job `android`
   corre depois do desktop e, **sÃ³ nas prÃ©-releases**, anexa o APK universal Ã  mesma release; se falhar,
   nÃ£o bloqueia a release. As releases finais saem sem APK.
   **AtenÃ§Ã£o:** o APK ainda nÃ£o Ã© assinado â€” Ã© uma prÃ©-visualizaÃ§Ã£o que o Android nÃ£o instala tal como estÃ¡.
   Requer os secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Tags com `-` (ex.: `v2.0.0-beta.1`) saem como **prÃ©-release**: o updater de produÃ§Ã£o lÃª
   `releases/latest/download/latest.json`, que aponta sÃ³ para a Ãºltima release final, por isso nÃ£o as vÃª.
   O `latest.json` que conta Ã© o da release final.

As chaves (keystore Android e chave privada do updater) **nÃ£o** estÃ£o no repositÃ³rio.

## Deploy web

- **ProduÃ§Ã£o:** `powershell -ExecutionPolicy Bypass -File scripts/deploy-prod.ps1` â€” build com
  `VITE_BASE=/`, envia para `/var/www/led-calculator.new`, guarda a versÃ£o publicada em
  `/root/backups/led-calculator-<versÃ£o publicada>-<aaaammdd-hhmm>.tgz` (`$live` no script; sem backup nÃ£o hÃ¡
  troca) e troca de pasta no fim (o site nunca fica vazio; a versÃ£o anterior fica tambÃ©m em `led-calculator.old`).
- **Beta:** `scripts/deploy-beta.ps1` (build com `VITE_BASE=/beta/`, pasta `/var/www/led-calculator-beta`).
  SÃ³ serve enquanto hÃ¡ uma beta pÃºblica; desde a 2.1.0 o nginx voltou a redirecionar `/beta/` para `/`.

## Rollback

Se a 2.2.0 em produÃ§Ã£o tiver de voltar Ã  2.1.2 (no VPS, como root):

```bash
ls -t /root/backups/led-calculator-2.1.2-*.tgz | head -1          # backup mais recente
rm -rf /var/www/led-calculator.rollback && mv /var/www/led-calculator /var/www/led-calculator.rollback
tar xzf /root/backups/led-calculator-2.1.2-<aaaammdd-hhmm>.tgz -C /var/www   # recria /var/www/led-calculator
```

O nginx nÃ£o mudou entre a 2.0.0 e a 2.2.0 (`/beta/` â†’ 301 `/`), por isso nÃ£o hÃ¡ conf a repor.
No GitHub, `gh release edit v2.2.0 --prerelease` faz o `releases/latest` voltar Ã  `v2.1.2`. Os projetos
guardados pela 2.2.0 abrem na 2.1.2: a controladora e a porta escolhidas na Cablagem (`layout.controllerId`,
`layout.redundancy`, `layout.manualPorts`) sÃ£o ignoradas (a 2.1.2 usa as do projeto e a ordem automÃ¡tica das
portas) e o marcador `routing: 4` Ã© tratado como projeto por migrar (sem perda de dados). A contagem de
controladoras com redundÃ¢ncia por portas volta Ã  regra antiga (1 unidade backup por main). Para voltar da
2.1.2 Ã  2.1.1, ver o procedimento correspondente nas versÃµes anteriores deste README.

Para a 2.1 voltar Ã  2.0.0 o procedimento Ã© o mesmo com os backups `led-calculator-2.0.0-*.tgz`
(`/root/backups/led-calculator-nginx-<aaaammdd-hhmm>-pre-21.conf` Ã© a conf que servia a beta 2.1 em `/beta/`).

Se a 2.0 tiver de voltar Ã  1.6.0:

```bash
ls -t /root/backups/led-calculator-1.6.0-*.tgz | head -1          # backup mais recente
rm -rf /var/www/led-calculator.rollback && mv /var/www/led-calculator /var/www/led-calculator.rollback
tar xzf /root/backups/led-calculator-1.6.0-<aaaammdd-hhmm>.tgz -C /var/www   # recria /var/www/led-calculator
cp /root/backups/led-calculator-nginx-<aaaammdd-hhmm>.conf /etc/nginx/sites-available/led-calculator
cp /root/backups/led-calculator-headers-nginx-<aaaammdd-hhmm>.conf /etc/nginx/snippets/led-calculator-headers.conf
nginx -t && systemctl reload nginx
```

A conf guardada Ã© a da 1.6.0 (sem CSP, `camera=()`) com a `/beta/` ainda a servir `/var/www/led-calculator-beta`
(os snippets `led-calculator-beta-headers.conf` e `led-calculator-csp.conf` ficam no VPS para isso).
No GitHub, marcar a release `v2.0.0` como **prÃ©-release** (`gh release edit v2.0.0 --prerelease`) faz o
`releases/latest` voltar Ã  `v1.6.0` e o updater da app desktop deixa de propor a 2.0.0.
