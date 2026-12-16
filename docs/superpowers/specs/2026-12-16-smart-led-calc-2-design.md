# Smart Led Calc 2.0 — documento de desenho

Data: 2026-12-16 · Estado: aprovado pelo dono (Nelson Teixeira) em 2026-12-16, após revisão por um construtor independente · Mockups vivos: canvas "Smart-Led-Calc 2.0 — mockups" (https://claude.ai/artifact/9XrBGv4sXCzJA6JcpH6X2B)

## 1. Intenção e porquê

Reescrever a app Smart-Led-Calc (hoje `src/index.html` único, ~2000 linhas, v1.6.0 em led.smartvideo.tech e em Tauri 2 para Windows/macOS/Android) como uma app nova com três modos para três pessoas:

- **Calculator** — calculadora de bolso para os **comerciais** quando vendem ecrãs LED ao cliente: resposta em segundos, no telemóvel, sem scroll.
- **Setup** — preparação em **armazém**: lista de material (picking list) interativa por projeto, para que não falte nada no camião; plano/sinal/power consultáveis no telemóvel pelo técnico no evento.
- **Draw** (fase 2) — construção livre de ecrãs com o stock da empresa, com encaminhamento de sinal/power e pixel map para o media server.

Motivos: a app atual cresceu como duas páginas de desktop coladas, com cálculo e desenho misturados no mesmo ficheiro, sem testes, sem CSP (handlers `onclick` inline) e com dados (marcas, stock, regras) escritos no código. O produto final real são os PDFs e a lista; a UI é o formulário que os alimenta.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Calculator utilizável com uma mão, num telemóvel, offline, com o resultado sempre visível.
- Setup com estado persistente no dispositivo (separado / em falta), partilhável por link ou ficheiro, offline.
- Um único motor de cálculo partilhado, puro e testado, que reproduz 1:1 as regras da v1.6.0.
- PDFs iguais ou melhores que os atuais (plano CAD, sinal, power, picking list), com os mockups aprovados em `docs/mockups/` como referência.
- Catálogo (marcas, stock, controladoras, regras) fora do código, versionado, embutido na app.
- CSP ativo no Tauri e na web; sem JS/CSS inline.
- Mesma base para web (PWA), Windows/macOS (Tauri) e Android.

**Não-objetivos (fase 1)**
- Servidor, base de dados remota, login ou sincronização entre dispositivos.
- Edição do catálogo dentro da app (edita-se o ficheiro no repo e sai release).
- Formas não retangulares de tiles (triângulos, curvas) — o stock é de tiles 500×500 mm.
- iOS (sem conta Apple Developer).
- Draw (é fase 2; a arquitetura tem de o permitir sem refazer).

**Anti-objetivos (seria um falhanço mesmo que funcionasse)**
- Calculator que obrigue a scroll para ver tiles/resolução/energia no telemóvel.
- Setup que perca o estado da lista ao fechar a app ou sem rede.
- Regras de cálculo divergentes entre Calculator, Setup, Draw e PDF.
- Tema claro. A app é dark médio (ardósia), não preto.

## 3. Utilizadores e contexto de uso

| Quem | Onde | O que precisa |
|---|---|---|
| Comercial | telemóvel, ao pé do cliente, por vezes sem rede | tiles, resolução, proporção, peso, kW/A, ficha de energia, marca e stock, controladora; partilhar por WhatsApp/PDF |
| Armazém | telemóvel ou PC, no armazém | lista por projeto, marcar separado / em falta, conferir, enviar faltas, PDF |
| Técnico no evento | telemóvel | plano, sinal, power do projeto (zoom), ficha de energia |
| Dono (Nelson) | PC | editar catálogo, publicar releases, exportar projeto completo |

Sem login: a app é aberta a todos. Tudo funciona offline.

## 4. Decisões de produto (aprovadas)

### 4.1 Navegação
- Três modos: **Calculator · Setup · Draw**. Telemóvel: barra de separadores em baixo. Portátil: separadores no cabeçalho.
- Layout em ecrã largo (chamada minha, sem mockup próprio): a **Calculator** mantém a coluna única aprovada, centrada, com largura máxima ~480 px (é uma calculadora de bolso, também no portátil); o **Setup** passa a painel dividido — lista de projetos à esquerda, picking list à direita — reutilizando exatamente os mesmos componentes dos mockups de 390 px; o **Draw** é o artboard de portátil. Qualquer layout largo novo é mostrado ao dono antes de se fechar a fase respetiva.
- Fluxo principal: Calculator → "Guardar projeto" → abre no Setup com a lista gerada.

### 4.2 Calculator (ver artboard "Calculator")
Ordem vertical fixa, tudo visível num ecrã de 390×844 sem scroll:
1. Cabeçalho: ícone + "Smart Led **Calc**" (Calc em ciano) · chip "P2.6 · 500 × 500 mm".
2. **Palco 3D** (único sítio com 3D na app): ecrã LED em perspetiva, à escala, com moldura, sombra projetada, mancha de luz no chão e reflexo; tiles acendem-se um a um quando a parede cresce (stagger ≤ 280 ms); tiles acima do stock da marca ficam **vermelhos**. Sem barra de truss. Por baixo, em fluxo normal (nunca dentro da caixa 3D): número grande de tiles (conta até ao valor em 300 ms), "tiles · L × A", resolução em px (ciano), "L × A m · área m²".
3. **Proporção**: chips 16:9 / 4:3 / Custom (ativo a verde) + "ratio 1,667 · 16:9 exato" ou, em Custom, "ratio X · mais perto de 16:9 (5,5 × 3,0 m)" — o formato mais próximo e a largura que o tornaria exato para a altura atual.
4. **Marca de LED**: 2×2 botões com nome completo e "stock N ✓/⚠"; à direita "W/tile · tiles por caixa" da marca ativa.
5. **Largura / Altura**: valor grande + botões ± (passo 0,5 m = 1 tile). Sem presets.
6. Faixa de 4 números: kg · kW · A por fase (fase mais carregada, ver 6.3) · nº de MCTRL 4K.
7. **Caixa de energia + stock**: "1× ficha 16 A monofásica" se corrente total ≤ 16 A; senão "1× ficha {16|32|63|125} A trifásica" pelo maior valor de A por fase; acima de 125 A/fase: "Mais de 125 A por fase · dividir em 2 quadros". Linha 2: "X A por fase · 230 V · N circuitos". À direita: "stock N ✓" ou "faltam N tiles". Verde quando há stock, vermelho quando falta.
8. Botões: **Partilhar resumo** (texto para WhatsApp/email) · **Guardar projeto** (→ Setup). PDF do plano fica acessível no menu de partilha.
9. **Guardar projeto** (chamada minha) abre uma folha curta: nome do projeto (obrigatório), montagem Chão / Suspenso (por omissão Chão), e a escolha "Novo projeto" ou "Adicionar como ecrã a…" (lista dos projetos abertos). Redundância por omissão: por portas; controladora por omissão: MCTRL 4K. Esses valores ficam editáveis no Setup (4.7).

Entrada por metros; a conversão para tiles é `ceil(m × 2)` (tile = 0,5 m). (Toggle metros/tiles fica para depois, se pedido.)

### 4.3 Setup — projetos (artboard "Setup — projetos")
- Pesquisa por nome/cliente; filtros Todos / Abertos / Prontos.
- Cartões: nome, data do evento, nº ecrãs, tiles, marca; chip de estado (Por separar / Em curso / Pronto); barra de separação; "N em falta" a vermelho; nota de origem (recebido por link, criado pelo comercial, conferido por quem).
- Importar projeto (ficheiro `.ledcalc` ou link); novo projeto; leitor de QR (o PDF do projeto traz um QR com o link). Também importa o JSON do "Export Project" da v1.6.0 (mapeado para o esquema 6.2), para não se perderem projetos já exportados.
- Importar um projeto cujo `id` já existe no dispositivo (chamada minha): **atualiza** o projeto (ecrãs, metadados, marca) e **mantém o `picking`**; as chaves dos itens são estáveis (sigla+slug do item), as quantidades são revalidadas (`missing` nunca acima da nova quantidade; um item cuja quantidade mudou perde o ✓ e fica marcado "quantidade alterada"). Nunca cria duplicados; o cartão mostra "atualizado por link em <data>".
- Estado vazio com instrução.

### 4.4 Setup — picking list (artboard "Setup — picking list")
- Cabeçalho do projeto (nome, data, ecrãs, tiles, marca, montagem) · partilhar.
- Separadores **Lista · Plano · Sinal · Power**.
- **Lista**: barra de progresso + "separados / total · N em falta"; grupos **SCR · EST · CAB · PWR · CTRL** (as mesmas siglas da app e do PDF); cada item: ✓ (separado, fica riscado), nome, regra, quantidade, ⚠ (em falta). Em falta: cartão vermelho e linha "Em falta − N +" com "separados X de Y".
- **Plano**: vista frontal **2D** (sem 3D), ecrãs à escala alinhados pela base, cor suave por ecrã, largura de cada um e total, espaçamento. **Sinal**: tiles por circuito (cor + número). **Power**: tiles por fase L1 âmbar / L2 azul / L3 verde.
- Rodapé: **Enviar faltas** (ativo só com faltas) · **PDF projeto** · **Conferir** (ativo só com tudo separado e sem faltas; fica verde "Conferido ✓").
- O estado (separado/falta/quantidade/conferido) persiste no dispositivo.

### 4.5 Draw — fase 2 (artboard "Draw")
- Portátil. Mesa 24 × 12 m, 1 quadrado = 1 tile; **Pintar / Apagar** por clique ou arrasto. Cada grupo de tiles ligados (4-vizinhança) é um ecrã.
- Circuitos: coluna a coluna, serpentina, até **N tiles por porta** (ajustável, 4–16). Vistas Plano (tiles acima do stock a vermelho) / Sinal / Power.
- Painel: totais, ficha de energia + stock (mesma lógica da Calculator), **pixel map** com os ecrãs **encostados** em Horizontal (lado a lado, canvas = Σ larguras × altura máx.) ou Vertical (empilhados) — nunca com o espaço físico da mesa. Cada ecrã mantém a **forma real** desenhada na mesa (um L fica um L, tile a tile; só a caixa envolvente é usada para o empacotar, as células sem tile ficam vazias); x/y/largura/altura em px por ecrã (caixa envolvente); "Copiar para Resolume / Pixera" (texto). Lista de ecrãs detetados.
- "Enviar para o Setup" cria o projeto com estes ecrãs.

### 4.6 PDFs (mantêm-se, com a nova identidade só no cabeçalho)
- Export Project: 1 plano de ecrãs (CAD, carimbo), 2 sinal, 3 power, 4 picking list — como na v1.6.0, com as siglas SCR/EST/CAB/PWR/CTRL. Referências: `docs/mockups/planta-autocad-mockup.html`, `docs/mockups/export-materiais-mockup.html`.
- Plano simples a partir da Calculator.
- Lockup claro: ícone + "Smart Led Calc" com o ciano a #0E9AAB no papel. Logos Smartchoice (`src/logos/`) continuam no carimbo.
- Cores de fase nos PDFs mantêm-se (L1 #D97706, L2 #2563EB, L3 #16A34A).

### 4.7 Formulário de projeto (chamada minha; sem mockup, segue a linguagem dos artboards)
Folha/página dentro do Setup, aberta por "+ Novo" e por "Editar" no cabeçalho do projeto: nome, cliente, data do evento, montagem (Chão / Suspenso), redundância (Nenhuma / Por portas / Por unidade), controladora (do catálogo), marca de LED, e a lista de ecrãs (largura × altura em m, com ± de 0,5 m, adicionar/remover/reordenar). É o equivalente do formulário da página "Diagrama" da v1.6.0. Alterar um ecrã recalcula a lista e aplica a mesma revalidação do `picking` descrita em 4.3. Faz parte da fase 1b.

## 5. Identidade visual (artboard "Identidade final")

- **Paleta ardósia**: fundo #2A303A · painel #353C48 · painel 2 #3E4654 · palco #1B2028 · borda #46505E (borda 2 #55606F) · texto #F1F4F8 · texto 2 #AEB7C4 · **acento ciano #36C5D9** (texto sobre acento #0A1F24; no papel #0E9AAB) · tile aceso #EAF4FD (gradiente #FFFFFF→#DCE8F3) · falta/erro #E5484D (fundo #4A2328, borda #8A3A45, texto #FF9FB0) · OK #3DBE78 (fundo #223A2E, borda #2F6A4A, texto #8FE0A9).
- Regra: ciano só no que se toca (botão primário, seleção, separador ativo, links) e no "Calc" do título. Verde só estado OK; vermelho só falta/erro. Um acento por ecrã.
- **Ícone**: grelha 3×3 de tiles arredondados sobre #1B2028 (raio 28/128), tiles acesos #EAF4FD e os quatro cantos nas cores do ícone original: branco (TL), **ciano #36C5D9** (TR, substitui o azul), vermelho #FF5A5F (BL), verde #3DDC84 (BR). A 16 px os tiles juntam-se (sem gap). Gerar: `icon.png` 1024, `.ico`, `.icns`, Android mipmaps, PWA 128/192/256/512, apple-touch 180, favicon SVG. Fonte: `src-tauri/icons/source.svg` (substituir).
- **Título**: "Smart Led Calc", caixa normal, Rajdhani 700, "Calc" em ciano. Sem maiúsculas forçadas em lado nenhum.
- **Tipografia**: **Rajdhani** (600/700) para título, números grandes, botões; **Manrope** (500/600/700/800) para o resto. Dígitos tabulares. Fontes embutidas (woff2 em `src/vendor/fonts/`, como hoje com a Inter), nunca carregadas da Google em runtime.
- **Movimento** (com função, nunca decorativo): durações 150/200/300 ms, ease-out `cubic-bezier(.16,1,.3,1)`; só `transform`/`opacity`; tiles acendem com stagger; números fazem tween de 300 ms; botões `scale(.95)` ao premir; `prefers-reduced-motion` desliga tudo. Sem loops.
- Alvos de toque ≥ 44 px nos controlos principais; contraste ≥ 4,5:1 em texto (verificado nos mockups).

## 6. Dados

### 6.1 Catálogo (`src/data/catalog.json`, versionado, embutido)
```json
{
  "version": "2026-12-16",
  "tile": { "sizeMm": 500, "pxPerTile": 192, "weightKg": 9 },
  "brands": [
    { "id": "reto",  "name": "Traulux T-Rent Reto",   "short": "Traulux Reto",  "powerW": 210, "perBox": 8, "stock": 440 },
    { "id": "flex",  "name": "Traulux T-Rent FLEX",   "short": "Traulux FLEX",  "powerW": 210, "perBox": 8, "stock": 160 },
    { "id": "omega", "name": "Prolight Omegapix 26B", "short": "Omegapix 26B",  "powerW": 160, "perBox": 8, "stock": 240 },
    { "id": "uni",   "name": "Unillumin UPADIII",     "short": "Unillumin",     "powerW": 160, "perBox": 6, "stock": 80 }
  ],
  "controllers": [
    { "id": "mctrl4k", "name": "NovaStar MCTRL 4K", "ports": 16, "maxTiles": 128, "default": true },
    { "id": "mx40pro", "name": "NovaStar MX40 PRO", "ports": 20, "maxTiles": 160 },
    { "id": "r5",      "name": "NovaStar MCTRL R5", "ports": 8,  "maxTiles": 64 }
  ],
  "rules": {
    "voltage": 230, "tilesPerPortCap": 16, "circuitsPerSocapex": 6,
    "stackEveryCols": 3, "pesosPerMeter": 2, "garrasPerStack": 2, "pesoKg": 10,
    "quadroOptionsA": [32, 63, 125], "plugOptionsA": [16, 32, 63, 125], "singlePhaseMaxA": 16,
    "spensPerFrames": 2, "ratio": { "r169": [1.66, 1.88], "r43": [1.2, 1.45] }
  },
  "cables": [ { "id": "rede20", "name": "Cabos rede 20 m" }, { "id": "link70", "name": "Cabos rede link 70 cm" }, { "id": "powercon10", "name": "PowerCon CE 10 m" }, { "id": "linkp70", "name": "Cabos link power 70 cm" }, { "id": "socapex", "name": "Socapex M/F" }, { "id": "polvo", "name": "Polvos Socapex 6×CE" } ]
}
```
Validado no build (schema JSON + testes). Atualizar stock = editar, versão nova, release.

### 6.2 Projeto (guardado em IndexedDB; exportado como `.ledcalc` JSON; codificado no link)
```json
{
  "schema": 1, "id": "uuid", "name": "IAPMEI Batalha 2026", "client": "IAPMEI", "eventDate": "2026-01-14",
  "createdAt": "…", "updatedAt": "…", "createdBy": "comercial|armazem|draw",
  "brandId": "reto", "controllerId": "mctrl4k", "mount": "chao|suspenso", "redundancy": "none|ports|unit", "gapM": 0.5,
  "screens": [ { "wM": 1, "hM": 3 }, { "wM": 2, "hM": 4 }, { "wM": 8, "hM": 4.5 } ],
  "layout": null,
  "picking": { "items": { "tiles": { "status": "done" }, "powercon": { "status": "falta", "missing": 4 } }, "checkedBy": null, "checkedAt": null }
}
```
- `layout` (fase 2, Draw): `{ "cols": 24, "rows": 12, "cells": [índices pintados], "maxPort": 16, "pack": "h|v" }`; quando existe, `screens` é derivado dele.
- Link de partilha: `https://led.smartvideo.tech/#p=<base64url(deflate(json sem picking))>`; ao abrir, a app oferece "Guardar nos meus projetos". Limite prático: ~2 KB por URL; o `.ledcalc` leva tudo, incluindo `picking`.
- O estado `picking` é por dispositivo e não viaja no link (viaja no `.ledcalc` para poder ser transferido entre telemóveis).

### 6.3 Motor de cálculo (`src/core/`, puro, sem DOM, testado)
Entradas: catálogo + projeto. Saídas: por ecrã (tw, th, tt, px, circuitos e tamanhos, posições de cablagem), totais (tiles, caixas, frames, stacks, pesos, garras, spens, manilhas, cabos, socapex, polvos), elétrica (W, A, A por fase com distribuição cíclica CE1+2=L1, CE3+4=L2, CE5+6=L3, quadro, ficha), controladoras (unidades main/backup, portas por unidade, tiles por unidade, aviso de capacidade), proporção (modo e mais próximo), stock (ok/faltam), picking list (itens com sigla, nome, regra, quantidade), pixel map (empacotado h/v, com a máscara real de tiles por ecrã).
Regras: as da v1.6.0 (`src/index.html` → `diagCompute`, `signalChainTiles`, `wiringOrder`, `updateAll`) são a fonte de verdade e prevalecem sobre a lógica inline dos mockups quando divergem. Pontos que os mockups simplificaram e que o core tem de reproduzir:
- **Circuitos (sinal = power, mesmos tamanhos)**: por ecrã, `cols = floor(16 / th)`; se `cols < 2` e `th ≥ 9` → `cols = 2` (circuito de `2·th` tiles, pode passar os 16 — acende o aviso `warnOver16` quando `tiles × W / 230 > 16 A`); se `cols < 1` → 1; tiles por circuito = `cols × th`, limitado a `tt`; nº de circuitos = `ceil(tt / tilesPorCircuito)`, último circuito com o resto.
- **Fases**: distribuição cíclica por circuito global `fase = floor((i mod 6) / 2)` (CE1+2 = L1, CE3+4 = L2, CE5+6 = L3); "A por fase" é a **fase mais carregada**, não `total/3` (chamada minha: o mockup da Calculator usava `total/3`; o core usa a cíclica em todos os modos, para não haver regras divergentes).
- **Ficha / quadro são a mesma coisa**: a ligação de energia que o local tem de fornecer. Regra única: `A total ≤ 16` → "1× ficha 16 A monofásica"; senão, o primeiro de `[16, 32, 63, 125]` ≥ A da fase mais carregada → "1× ficha N A trifásica"; acima de 125 A por fase → "dividir em 2 quadros". (Substitui o `quadroOptions [32,63,125]` da v1.6.0 por decisão do dono.)
- **Controladoras**: unidades main = `ceil(portas / portasDaControladora)`, distribuição de circuitos por unidade equilibrada e dentro do limite de portas e de tiles (`maxTiles`); redundância "por portas" = mesmas portas no fim de cada circuito (backup = main); redundância "por unidade" = unidades duplicadas.
- **Potência por marca** vem do catálogo (160 W Unillumin/Omegapix, 210 W Traulux), não de uma constante.

Casos de referência: os valores esperados dos testes são **gerados a partir da v1.6.0** (correr `diagCompute`/`updateAll` da v1.6.0 sobre as entradas de referência e gravar as saídas como golden files), não transcritos à mão deste documento. Entradas mínimas: 5×3 m Traulux Reto (60 tiles, 1920×1152, 16:9, 540 kg, 12,6 kW, 54,8 A, 5 circuitos de 12 tiles → L1 21,9 A → ficha 32 A trifásica, 1× MCTRL 4K); 7×1 m (28 tiles, 2 circuitos ambos em L1 → ficha 32 A trifásica); 8×4,5 m (th = 9 → circuitos de 18 tiles, aviso > 16 A); o preset composto 1×3, 2×4, 8×4,5, 2×4, 1×3 em redundância por portas e por unidade.

## 7. Abordagens consideradas

| | Abordagem | Trocas | Decisão |
|---|---|---|---|
| A | Reescrita modular: Vite + TypeScript, módulos ES, sem framework (DOM direto com pequenos helpers), core puro | mais código de UI à mão; zero dependências de runtime; CSP trivial | **escolhida** |
| B | Vite + Preact + TypeScript | componentes e estado mais fáceis; +~10 KB; mais uma camada para aprender | rejeitada por agora (pode entrar se a UI do Draw o justificar) |
| C | Refactor incremental do `index.html` atual | menor risco imediato; mantém o monólito, o tema antigo e os onclick | rejeitada: não atinge o design nem o CSP |
| Dados | JSON embutido vs SQLite vs API+Postgres | o dono pediu offline total, sem login, catálogo a viajar com a app | **JSON embutido + IndexedDB** |

## 8. Arquitetura e estrutura de código

```
src/
  core/            motor puro (calc.ts, picking.ts, electrical.ts, ratio.ts, pixelmap.ts, routing.ts) + tests
  data/            catalog.json + catalog.schema.json + loader com validação
  ui/              calculator/, setup/, draw/ (fase 2), shared/ (botões, chips, stage3d, plan2d, grids)
  pdf/             plan.ts, signalpower.ts, picking.ts, project.ts (jsPDF; desenhos a partir do core)
  storage/         projects.ts (IndexedDB via idb-keyval ou mínimo próprio), share.ts (link/ficheiro .ledcalc)
  app.ts           router por hash (#calculator, #setup, #setup/<id>, #draw), tema, service worker
  styles/          tokens.css (paleta, tipo, motion), base.css, componentes
  vendor/          fontes woff2 (Rajdhani, Manrope), jspdf
public/            manifest, ícones, logos
src-tauri/         inalterado na estrutura; `frontendDist` passa a apontar para `dist/`; CSP definida
```
- **Build**: Vite → `dist/` (um `index.html` + `app.[hash].js` + `app.[hash].css` + assets com hash). O service worker (Workbox ou manual com manifest de precache gerado no build) substitui o `sw.js` à mão. Tauri embute `dist/`.
- **CSP** (tauri.conf.json e header nginx): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'`. Sem handlers inline, sem `style=` gerados por JS (classes/variáveis CSS).
- **Estado**: store simples (objeto + subscribe) por modo; o core é chamado a cada alteração; render por diffs mínimos nas zonas que mudam (número, grelha de tiles, caixa de energia).
- **3D do palco**: CSS 3D transforms (perspective/rotateY/rotateX), grelha de divs; sem WebGL.
- **Testes**: Vitest para `core/` (obrigatório, casos de referência da v1.6.0) e `storage/share`; teste de fumo do build; Playwright opcional para o fluxo Calculator → Setup.
- **Versão**: `package.json` é a fonte; script sincroniza `tauri.conf.json`, `Cargo.toml` e injeta `__APP_VERSION__` na UI/PDF e no nome do cache do SW.
- **Release**: workflow atual (`.github/workflows/release.yml`, updater assinado) mantém-se; acrescenta `npm run build` antes do `tauri build` e `npm test` como gate.
- **Deploy web**: `dist/` → `/var/www/led-calculator` (nginx já configurado com cache/headers); acrescentar header CSP.

## 9. Constrangimentos
- Repositório público `sharillas/Smart-Led-Calc`; commits só com a identidade do dono.
- Chaves (updater, keystore) fora do repo (`H:\Smart-Led-Calc-Keys`).
- Deve continuar a correr em WebView2 (Windows 10+), Safari iOS 16+ (PWA), Chrome Android, macOS.
- iOS: o Safari pode apagar o IndexedDB de uma PWA não instalada após 7 dias sem uso. A app pede `navigator.storage.persist()`, e no Setup em iOS mostra um aviso para "Adicionar ao ecrã principal" enquanto não estiver instalada; o `.ledcalc` é o seguro de vida do estado de separação.
- Sem rede em runtime além do updater (GitHub) e do próprio site.
- Português de Portugal em toda a UI e PDFs; vírgula decimal nos textos apresentados.

## 10. Faseamento
1. **Fase 1a** — base: Vite+TS, tokens, core + testes, catálogo, Calculator completa, PDF do plano, PWA + Tauri build, CSP. **Não vai para produção sozinha.**
2. **Fase 1b** — Setup: projetos (IndexedDB), formulário de projeto, picking list com estado, Plano/Sinal/Power 2D, partilha por link/ficheiro/QR, Export Project PDF, "Enviar faltas" (texto), Conferir.
3. **Fase 2** — Draw: mesa, deteção de ecrãs, routing com N por porta, pixel map h/v, envio para Setup.
4. **Fase 3 (opcional)** — API no VPS para sincronizar picking entre dispositivos; leitura de stock do STOCKROOM.

**Lançamento (decisão do dono)**: a 2.0.0 só substitui a 1.6.0 em led.smartvideo.tech e no updater quando **1a + 1b estiverem ambas prontas**. Até lá a 1.6.0 fica em produção intocada; o trabalho da 2.0 vive no ramo `v2` e, para testes, numa publicação interna em `led.smartvideo.tech/beta/` (nginx: `location /beta/` com o mesmo cabeçalho de segurança, `sw.js` com `scope: /beta/` para não pisar o da 1.6.0) e em pré-releases GitHub `2.0.0-beta.N` marcadas *pre-release*, que o updater da 1.6.0 ignora (o `latest.json` só é gerado na release final). Não há dados a migrar: a 1.6.0 não guarda nada no dispositivo; os JSON do Export Project importam-se (4.3).

**Android (decisão do dono)**: a PWA no Chrome é a app principal do armazém (links e QR dos PDFs abrem lá; instalar no ecrã inicial). O APK Tauri continua a ser construído e publicado como opcional, **sem App Links** nesta fase — nele importa-se por "colar link" ou ficheiro `.ledcalc`. App Links verificados (`assetlinks.json` no VPS) ficam para depois, se o APK vier a ser o principal.

## 11. O que fica ao critério de quem constrói
- Implementação concreta do store/render (desde que sem framework pesado e sem inline).
- Biblioteca de IndexedDB (idb-keyval ou própria) e de QR (geração no PDF; leitura por câmara pode usar a API BarcodeDetector onde exista, com fallback "colar link").
- Como gerar o pacote de ícones a partir do SVG (icon-creator do repo ou `tauri icon`).
- Organização interna dos módulos de PDF, desde que reproduzam os mockups aprovados.
- Formato exato do "Partilhar resumo" (texto curto com medidas, tiles, resolução, energia, ficha, marca/stock).
