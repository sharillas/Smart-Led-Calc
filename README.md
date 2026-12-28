# Smart Led Calc — SmartChoice LED Calculator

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

Ferramenta da Smartchoice para preparar ecrãs LED de eventos: tiles 500×500 mm (P2.6), controladoras
NovaStar, circuitos, quadro elétrico por fases, estrutura e material de armazém.

A 2.2 (`2.2.1`) está organizada em três modos:

- **Calculator** (fase 1a) — um ecrã: medidas, tiles, resolução, proporção, peso, potência,
  ficha, controladora, stock por marca; partilhar resumo e PDF do plano; "Guardar projeto" passa-o para o Setup.
- **Setup** (fase 1b) — projetos com vários ecrãs, picking list do armazém, plano/sinal/power, partilha e PDF
  (ver [Setup](#setup)).
- **Draw** (fase 2) — mesa de 24 × 12 m onde se pintam tiles, com ecrãs, circuitos (automáticos ou
  ligados porta a porta com **Cablagem**), pixel map e envio para o Setup (ver [Draw](#draw)).

Canais:

- **Web (PWA):** https://led.smartvideo.tech — versão em produção. `/beta/` serve a versão em teste quando existe uma; caso contrário redireciona para a produção.
  Ao abrir a 2.x pela primeira vez, as caches da 1.6.0 (`led-calc-*`) são apagadas. O service worker da raiz
  não responde a navegações para `/beta/` (vão sempre ao servidor).
- **Desktop:** [Releases](https://github.com/sharillas/Smart-Led-Calc/releases) (Tauri 2; Windows e macOS,
  com atualização automática).
- **Android:** APK universal **assinado** anexado a cada release (`Smart-Led-Calc_x.y.z_android.apk`), desde a 2.2.1.
  Instala-se fora da Play Store (o Android pede para permitir a origem); não há atualização automática no APK —
  a alternativa é instalar a PWA a partir do Chrome. Guia de instalação (iOS, Android, desktop) na ficha da app em
  https://smartvideo.tech/projetos/smart-led-calc.

## Screenshots

| Calculator | Setup — picking list | Draw |
| --- | --- | --- |
| [![Calculator](docs/screenshots/calculator-1280.png)](docs/screenshots/calculator-1280.png) | [![Setup](docs/screenshots/setup-1280.png)](docs/screenshots/setup-1280.png) | [![Draw](docs/screenshots/draw-1280.png)](docs/screenshots/draw-1280.png) |
| Um ecrã: medidas, tiles, resolução, proporção, peso, potência, ficha e stock, com o palco em 3D. | Projetos do armazém com ✓ / em falta, Conferir, PDF e partilha por link, QR ou ficheiro. | Mesa 24 × 12 m: ecrãs detetados, circuitos por N tiles por porta, pixel map para o media server. |

| Setup — Sinal | Draw — Power | Telemóvel |
| --- | --- | --- |
| [![Sinal](docs/screenshots/setup-sinal-1280.png)](docs/screenshots/setup-sinal-1280.png) | [![Power](docs/screenshots/draw-power-1280.png)](docs/screenshots/draw-power-1280.png) | [![Calculator no telemóvel](docs/screenshots/calculator-390.png)](docs/screenshots/calculator-390.png) [![Setup no telemóvel](docs/screenshots/setup-390.png)](docs/screenshots/setup-390.png) [![Draw no telemóvel](docs/screenshots/draw-390.png)](docs/screenshots/draw-390.png) |
| Circuitos de sinal com a forma real de cada ecrã (um L fica um L). | Fases L1/L2/L3 por circuito, CE1+2 = L1, CE3+4 = L2, CE5+6 = L3. | A mesma app instalada como PWA: Calculator, picking list e Draw com a ferramenta Mover. |

## Setup

- **Projetos** — guardados no próprio dispositivo (IndexedDB), sem conta nem servidor. Cada projeto tem
  nome, cliente, data, marca, montagem (chão/suspenso) e um ou mais ecrãs; as medidas arredondam a 0,5 m.
  Estados: *Por separar*, *Em curso*, *Pronto*; filtros Todos / Abertos / Prontos. Também se cria a partir
  da Calculator ("Guardar projeto").
- **Picking list** — material por grupo (SCR ecrãs, EST estrutura, CAB cabos, PWR quadro, CTRL controladoras),
  com as regras e quantidades da 1.6.0. Cada item: **✓** separado ou **⚠** em falta (com quantas faltam).
  **Enviar faltas** copia/partilha a lista do que falta.
- **Controladora e redundância** — num projeto feito no Draw a controladora escolhe-se na *Cablagem* do
  Draw e aparece só de leitura no formulário ("Escolhida no Draw"); a redundância
  continua editável. Com redundância *Portas* que precise de uma controladora backup, a picking
  list acrescenta o item **Splitter HDMI/DP** (um por par main + backup).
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

## Draw

[![Draw com a ferramenta Cablagem](docs/screenshots/draw-cablagem-1280.png)](docs/screenshots/draw-cablagem-1280.png)

*Cablagem: MCTRL 4K com redundância por portas — P1–P8 main, P9–P16 backup; o pilar foi ligado à mão na P5 (rótulos P5.1…, setas de direção, «← P12» no último tile de cada cadeia).*

- **A mesa** — 24 × 12 m, 1 quadrado = 1 tile (500 × 500 mm). Cria-se (**Criar**) e apaga-se (**Apagar**) com clique, arrasto
  ou toque. Desenhado para portátil, mas usável no telemóvel (ver abaixo).
- **No telemóvel** — o Draw abre em **Mover** e com a mesa toda à vista, sem deslize horizontal da página.
  Um dedo faz o que a ferramenta diz (*Criar*, *Apagar*, *Cablagem* ou, em *Mover*, desliza a mesa); dois dedos
  deslizam e fazem zoom em qualquer ferramenta, sem pintar nada. **−**, **Ajustar** e **+** (por cima da mesa)
  dão zoom e enquadram o desenho, e **Anular** desfaz o último traço. Marca, tiles por porta e vista ficam
  no painel «Marca, tiles por porta e vista», logo abaixo da mesa. Tocar fora da mesa desliza a página.
- **Ecrãs** — um ecrã é um conjunto de tiles ligados pelos lados (4-vizinhança): dois tiles só tocados na
  diagonal contam como ecrãs separados. Pintar um tile que junta dois ecrãs faz deles um só e renumera-os
  (`E1…`, por coluna e depois por linha).
- **Circuitos** — escolhe-se quantos tiles por porta (4–16, defeito 16). Em cada ecrã o cabo vai coluna a
  coluna, em serpentina, em troços desse tamanho (o último leva o resto); desde a 2.1.1 cada coluna é
  percorrida no sentido que a liga à anterior, por isso um U ou uma ponte fica num só circuito quando os
  tiles são vizinhos. Fases, ficha, stock e controladoras seguem as regras de sempre do cálculo. Entre
  tiles só há links de 70 cm: quando o tile seguinte não é vizinho do anterior (ex.: do fundo da perna de
  um L para o braço), o circuito termina aí e o tile seguinte começa um circuito novo (nova porta e novo
  PowerCon CE). Da porta da controladora ao primeiro tile vai um cabo de rede de 20 m ou 40 m (6 cabos
  podem ir numa malha de 30/40 m); do tile ao polvo Socapex vai sempre um cabo de 10 m.
- **Criar** — cada tile mostra em pequeno, no canto superior esquerdo, a sua coordenada na mesa (coluna
  em letra, linha em número: `A1…X12`), com réguas à volta da mesa que acompanham o zoom. Só em Criar:
  nas outras ferramentas as coordenadas e as réguas não aparecem.
- **Cablagem** — desenhar a cablagem de sinal como no armazém, nas vistas *Sinal* e *Power* (que
  partilham os mesmos circuitos). No painel de portas escolhes a **controladora** (a escolha segue para o
  projeto no Setup) e a **redundância** (*Sem*, *Portas* ou *Unidade*). Com várias unidades há
  **separadores** `Ctrl 1 · 12/16 portas`; cada porta é uma chip `P3 · 25 %` com a ocupação **dessa
  porta** (tiles na porta ÷ tiles por porta; não há percentagem por unidade) e a cor do cabo. Escolhe uma
  porta e arrasta o dedo (ou o rato) a partir do primeiro tile, de tile em tile, só por vizinhos; ao chegar
  ao limite a porta fica a 100 % e o traço pára com um aviso. Tocar num tile já ligado corta aí: o tile
  tocado fica como fim da cadeia, o resto cai e podes continuar a arrastar a partir dele. Cada tile mostra
  `P1.1`, `P1.2`… (porta e ordem, em pequeno no canto superior esquerdo; com várias unidades
  `C2·P1.3`), o primeiro tem o anel de entrada e as setas dão o sentido do cabo. O primeiro toque num
  circuito automático fixa nas portas atuais todos os circuitos da mesa (a imagem não muda) e só depois
  aplica o toque. Os tiles sem porta ficam a cinzento e o resumo, a picking list e o PDF avisam "N tiles
  por ligar". **Repor automático** (com confirmação) volta à serpentina e às portas por ordem.
  Com redundância *Portas*, as portas backup são as livres da mesma controladora a seguir às main
  (MCTRL 4K: P1–P8 main, P9–P16 backup) e cada uma liga ao **último tile** da cadeia da sua main (o tile
  mostra `← P9`; as chips backup `P9 ← P1` não se escolhem). Se numa unidade sobrarem menos portas
  livres do que cadeias main, essa unidade ganha uma **controladora backup** e a picking list leva o
  item **Splitter HDMI/DP** (o sinal do media server ou presentation switcher tem de ser dividido).
  O desenho fica guardado no projeto e viaja no link e no `.ledcalc`.
- **Vistas** — *Plano* (os tiles além do stock da marca — a partir do tile stock + 1, pela ordem de
  cablagem — ficam a vermelho), *Sinal* (ordem dos cabos por porta) e *Power* (circuitos por fase).
  O painel mostra os totais e a ficha.
- **Pixel map** — *Horizontal* (ecrãs lado a lado) ou *Vertical* (empilhados), pela ordem `E1…`, a 192 px
  por tile, com a forma real de cada ecrã (os tiles vazios ficam vazios). **Copiar para Resolume / Pixera**
  copia texto simples: uma linha de cabeçalho com o modo e o canvas em px e uma linha por ecrã com
  posição x/y, largura × altura em px, colunas × linhas e número de tiles.
- **Rascunho** — a mesa (com nome, marca, tiles por porta, vista e pixel map) fica guardada no
  dispositivo; recarregar a página não a perde.
- **Enviar para o Setup** — cria um projeto com a mesa (nome, cliente, data, montagem, redundância). Se a
  mesa veio de um projeto (*Abrir no Draw*), o botão passa a **Atualizar no Setup**: o projeto mantém o
  id e o que já estava separado; os itens cuja quantidade mudou voltam a *por separar*. Depois de
  **Enviar** (projeto novo), a mesa fica vazia e o rascunho é apagado.
- **Projetos do Draw no Setup** — a picking list, o Plano/Sinal/Power e o PDF usam os tiles reais
  pintados. No formulário os ecrãs são só de leitura ("Abrir no Draw" para os mudar). Os ecrãs gravados no
  projeto são as caixas envolventes e, **nas formas não retangulares, a estrutura de chão é calculada pela
  caixa envolvente**, não pelos tiles pintados.
- **Compatibilidade** — projetos do Draw usam `schema 2`; a versão 2.0 não os abre (mostra "Versão de
  projeto não suportada"). Os projetos sem desenho (ecrãs medidos no Setup ou na Calculator) continuam
  `schema 1` e abrem na 2.0. Na 2.2 os projetos do Draw ganham a controladora e as portas escolhidas;
  a 2.1.x ignora esses campos (perde-se a porta escolhida, o resto fica). Os projetos com redundância
  *Portas* são revalidados uma vez: a nova regra de backups pode **reduzir o número de
  controladoras** (ex.: 8 cadeias numa MCTRL 4K passam de 2 unidades para 1).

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
src/ui/draw/               mesa, painel, pixel map, folha "Enviar para o Setup", rascunho (store)
src/pdf/                   logos, header, plan (Calculator), project, list, plan-multi, signal-power
src/styles/                tokens, base, nav, calculator, stage, setup, sheet, plan2d
scripts/                   golden-v16, sync-version, make-icons, deploy-beta.ps1, deploy-prod.ps1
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
npm run sync-version   # copia a versão do package.json para tauri.conf.json, Cargo.toml e Cargo.lock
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
- **nginx (VPS):** a `location /` inclui `snippets/led-calculator-csp.conf` como cabeçalho e
  `snippets/led-calculator-headers.conf` (com `Permissions-Policy: camera=(self)` para o *Ler QR*).
  `index.html`, `sw.js`, `manifest.webmanifest` e `registerSW.js` vão com `no-cache`; `/assets/` com `immutable`.
  `/beta` e `/beta/…` respondem 301 para `/`.

## Releases

1. `npm version <x.y.z>` (ou `x.y.z-beta.N`) e `git push`.
2. `git tag vX.Y.Z` e `git push origin vX.Y.Z` — a tag tem de ser igual à versão do `package.json`.
3. O workflow `release` corre primeiro testes + build (job `check`) e só depois gera os instaladores
   (Windows NSIS, macOS ARM/Intel), assina os artefactos do updater e publica a release. O job `android`
   corre depois do desktop e anexa o APK universal **assinado** à mesma release (finais e pré-releases); se
   falhar, não bloqueia a release. A assinatura vem dos secrets `ANDROID_KEYSTORE_BASE64` (keystore em base64),
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD` e `ANDROID_KEY_ALIAS`; `scripts/android-signing.mjs`
   escreve o `keystore.properties` e injeta o `signingConfig` no `build.gradle.kts` que o `tauri android init` gera.
   O updater desktop requer `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Tags com `-` (ex.: `v2.0.0-beta.1`) saem como **pré-release**: o updater de produção lê
   `releases/latest/download/latest.json`, que aponta só para a última release final, por isso não as vê.
   O `latest.json` que conta é o da release final.

As chaves (keystore Android e chave privada do updater) **não** estão no repositório.

## Deploy web

- **Produção:** `powershell -ExecutionPolicy Bypass -File scripts/deploy-prod.ps1` — build com
  `VITE_BASE=/`, envia para `/var/www/led-calculator.new`, guarda a versão publicada em
  `/root/backups/led-calculator-<versão publicada>-<aaaammdd-hhmm>.tgz` (`$live` no script; sem backup não há
  troca) e troca de pasta no fim (o site nunca fica vazio; a versão anterior fica também em `led-calculator.old`).
- **Beta:** `scripts/deploy-beta.ps1` (build com `VITE_BASE=/beta/`, pasta `/var/www/led-calculator-beta`).
  Só serve enquanto há uma beta pública; desde a 2.1.0 o nginx voltou a redirecionar `/beta/` para `/`.

## Rollback

A 2.2.1 só acrescenta o APK assinado ao CI (a app é igual à 2.2.0): para recuar basta
`gh release edit v2.2.1 --prerelease` (o `releases/latest` volta à `v2.2.0`) e, na web, o mesmo procedimento
abaixo com os backups `led-calculator-2.2.0-*.tgz`.

Se a 2.2.0 em produção tiver de voltar à 2.1.2 (no VPS, como root):

```bash
ls -t /root/backups/led-calculator-2.1.2-*.tgz | head -1          # backup mais recente
rm -rf /var/www/led-calculator.rollback && mv /var/www/led-calculator /var/www/led-calculator.rollback
tar xzf /root/backups/led-calculator-2.1.2-<aaaammdd-hhmm>.tgz -C /var/www   # recria /var/www/led-calculator
```

O nginx não mudou entre a 2.0.0 e a 2.2.0 (`/beta/` → 301 `/`), por isso não há conf a repor.
No GitHub, `gh release edit v2.2.0 --prerelease` faz o `releases/latest` voltar à `v2.1.2`. Os projetos
guardados pela 2.2.0 abrem na 2.1.2: a controladora e a porta escolhidas na Cablagem (`layout.controllerId`,
`layout.redundancy`, `layout.manualPorts`) são ignoradas (a 2.1.2 usa as do projeto e a ordem automática das
portas) e o marcador `routing: 4` é tratado como projeto por migrar (sem perda de dados). A contagem de
controladoras com redundância por portas volta à regra antiga (1 unidade backup por main). Para voltar da
2.1.2 à 2.1.1, ver o procedimento correspondente nas versões anteriores deste README.

Para a 2.1 voltar à 2.0.0 o procedimento é o mesmo com os backups `led-calculator-2.0.0-*.tgz`
(`/root/backups/led-calculator-nginx-<aaaammdd-hhmm>-pre-21.conf` é a conf que servia a beta 2.1 em `/beta/`).

Se a 2.0 tiver de voltar à 1.6.0:

```bash
ls -t /root/backups/led-calculator-1.6.0-*.tgz | head -1          # backup mais recente
rm -rf /var/www/led-calculator.rollback && mv /var/www/led-calculator /var/www/led-calculator.rollback
tar xzf /root/backups/led-calculator-1.6.0-<aaaammdd-hhmm>.tgz -C /var/www   # recria /var/www/led-calculator
cp /root/backups/led-calculator-nginx-<aaaammdd-hhmm>.conf /etc/nginx/sites-available/led-calculator
cp /root/backups/led-calculator-headers-nginx-<aaaammdd-hhmm>.conf /etc/nginx/snippets/led-calculator-headers.conf
nginx -t && systemctl reload nginx
```

A conf guardada é a da 1.6.0 (sem CSP, `camera=()`) com a `/beta/` ainda a servir `/var/www/led-calculator-beta`
(os snippets `led-calculator-beta-headers.conf` e `led-calculator-csp.conf` ficam no VPS para isso).
No GitHub, marcar a release `v2.0.0` como **pré-release** (`gh release edit v2.0.0 --prerelease`) faz o
`releases/latest` voltar à `v1.6.0` e o updater da app desktop deixa de propor a 2.0.0.
