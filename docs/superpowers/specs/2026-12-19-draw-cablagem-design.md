# Smart Led Calc 2.2 — Cablagem no Draw (desenho)

Data: 19 dez 2026. Dono: Nelson Teixeira. Estado: por aprovar (plano a seguir).

## Intenção

O dono quer fazer no Draw a cablagem de sinal como se faz no armazém: escolher a **controladora**, ver as
suas **portas** com a ocupação, escolher a porta e **arrastar o cabo tile a tile**, com números pequenos e
**setas de direção** entre tiles. O Ligar (2.1.1/2.1.2) só ordenava tiles; não dizia a que porta ligam nem
mostrava a ocupação. A 2.2 substitui-o por um modo **Cablagem**.

## Decisões do dono (19 dez)

- Ferramentas passam a **Criar** / Apagar / **Cablagem** / Mover (eram Pintar e Ligar).
- Em Cablagem: escolher a controladora; ver as portas; escolher a porta que vai ligar os tiles; ligar
  arrastando a partir do primeiro tile; números pequenos e setas de direção entre tiles; **% de ocupação em
  tempo real por porta** (tiles na porta ÷ tiles por porta). **A % é só por porta, não da unidade** (dono, 19 dez).
- Várias unidades: **separadores por unidade** (Ctrl 1 / Ctrl 2 …) com o número de portas usadas (`12/16 portas`), sem percentagem.
- Números nos tiles (dono, 19 dez, 20:27): em **Criar** cada tile pintado mostra em pequeno a sua **coordenada na
  mesa** — coluna em letra (A–X) e linha em número (1–12), ex. `C4` — com réguas à volta da mesa; **só em Criar**.
  Em **Cablagem** (vista Sinal) cada tile mostra **`P1.1`, `P1.2`, …, `P2.1`, `P2.2`, …** (porta.ordem na porta);
  com várias unidades `C2·P1.3`. A cor continua a ser por porta e as setas dão o sentido.
- **Redundância por portas** (dono, 19 dez): as portas backup são as portas **livres da mesma controladora** depois
  das main (MCTRL 4K: P1–P8 main → P9–P16 backup), e cada backup liga ao **último tile** da cadeia da sua main.
  Se numa unidade sobrarem **menos portas livres do que cadeias main**, acrescenta-se uma **controladora backup**
  (espelho 1:1) e é preciso **splitar o sinal HDMI/DP** vindo do media server / presentation switcher (item na
  picking list).
- A redundância escolhe-se **no Setup e na Cablagem do Draw** (mesmo valor, sincronizado pelo projeto).

## Objetivos

1. Painel **Cablagem** sobre a mesa: controladora (catálogo), separadores de unidade (`Ctrl 1 · 12/16 portas`),
   chips de porta `P1…Pn` com `% = tiles na porta ÷ tiles por porta`. Não há % por unidade; a capacidade da
   controladora continua a ser o aviso `ctrl:capacidade` da picking list.
2. Porta selecionada → tocar no primeiro tile e arrastar pelos vizinhos liga-os a essa porta (um circuito por
   porta). Ao chegar ao limite de tiles por porta a porta fica a 100 % e o traço pára (toast).
3. Vista **Sinal** redesenhada para todos (automático e manual): etiqueta da porta (`P3`, e `C2·P3` com mais
   de uma unidade) no primeiro tile, número pequeno = ordem dentro da porta, seta entre tiles consecutivos;
   cor por porta (paleta de 8, como hoje por circuito).
4. Portas sem cablagem manual continuam automáticas (serpentina por ecrã, como na 2.1.2), ocupando as portas
   livres por ordem.
5. A controladora escolhida no Draw segue para o projeto do Setup (`controllerId`), picking list e PDF.
6. Power continua a seguir o sinal (mesmos circuitos → fases).
7. **Redundância**: com "Portas", as backups ocupam as portas livres da mesma unidade (`Pm+k` ← fim da cadeia
   `Pk`) quando `livres ≥ cadeias main`; senão a unidade ganha uma backup 1:1 e a picking list acrescenta
   `Splitter HDMI/DP` (1 por par main+backup). Com "Unidade", como hoje (reserva 1:1, sem cabos próprios).
   Sem redundância, nada.

## Não objetivos

Escolher à mão a porta backup (é sempre a porta livre seguinte da mesma unidade). Editar a serpentina automática sem ser
redesenhando. Mais do que um circuito por porta. Alterar a Calculator.

## Abordagens consideradas

1. **Só rótulos** — mostrar a porta de cada circuito automático e deixar o Ligar como está. Não dá escolha
   de porta nem %; rejeitada.
2. **Portas explícitas por circuito manual** (escolhida): `Layout` ganha `controllerId` e, por circuito
   manual, a porta global (`unidade × portas + porta`). O core atribui as portas livres aos circuitos
   automáticos e deriva unidades/portas/fases da atribuição. Compatível: sem `manualPorts` tudo fica como
   hoje.
3. **Modelo de grafo de cabos** (arestas tile→tile): mais fiel mas obriga a reescrever rotas, picking e PDF;
   excessivo para o resultado pedido.

## Como se comporta

### Dados
- `Layout.controllerId?: string` (ausente = controladora por defeito do catálogo).
- `Layout.redundancy?: 'none' | 'ports' | 'unit'` (ausente = `none`); ao Enviar/Atualizar vai para `project.redundancy`;
  "Abrir no Draw" traz a do projeto. A folha Enviar deixa de perguntar a redundância (fica a do layout).
- `Layout.manualPorts?: (number | null)[]` — paralelo a `manual`: porta global de cada circuito manual
  (`g = unit * ctrl.ports + port`, 0-based) ou `null` (sem porta pedida, ex. troço criado por `pruneManual`). Sem
  `manualPorts`, os circuitos manuais ocupam portas pela ordem (2.1.2). Validação: inteiros ≥ 0 ou `null`, números
  únicos, comprimento = `manual.length`.
- Resultado: `ProjectResult.ports: PortInfo[]` com `{ unit, port, circuit (índice global), tiles, pct, manual }`
  ordenado por `(unit, port)`; `ProjectResult.unitLoad: { tiles, ports }[]` (contagens, sem %); `ProjectResult.controllerId`.
- Ordem global dos circuitos (que define fases e numeração `C…`) passa a ser por `(unit, port)` quando há
  `manualPorts`; sem eles, igual à de hoje.

### Atribuição de portas (core)
1. Circuitos manuais com porta: ficam na porta pedida. Duas portas iguais → `RangeError('Layout inválido')`.
2. Circuitos automáticos e manuais sem porta: ocupam as portas livres por ordem `(unit 0, P1…), (unit 1, …)`,
   abrindo unidades conforme precisas. `unitsMain = max(unit) + 1`; `chainsPerUnit`/`tilesPerUnit` derivam da
   atribuição; `unitsNeeded` e `capacityWarn` como hoje (por tiles).
3. `pct` da porta = `tiles / maxPort` (limitado a 100). Por unidade só contagens (`tiles`, `ports`); a capacidade
   da unidade fica no aviso `ctrl:capacidade` já existente.
4. **Backups (redundância "Portas")** — regra do dono (19–20 dez): `half = ⌊ports/2⌋`. Se o total de mains cabe na
   metade inferior de uma unidade (`mains ≤ half`) → **uma só unidade**: mains em `P1…P<half>` (pedidos manuais
   `≥ half` passam a automáticos), e a backup da k-ésima main (por ordem de porta) fica **fixa na metade superior**,
   em `P<half+k>` (MCTRL 4K: P1–P8 main, P9–P16 backup; R5: P1–P4 / P5–P8), ligada ao último tile da cadeia. As
   portas livres da metade inferior continuam disponíveis para mais mains. Se as mains não cabem (`mains > half`)
   → mains distribuídas pelo **mínimo de unidades (`ceil(mains/ports)`), equilibradas como na 1.6.0**; por unidade,
   `m ≤ half` → backups em-unidade em `P<half+k>`; `m > half` → **controladora backup 1:1** (`backupUnits++`) e a
   picking list leva `ctrl:splitter` (`Splitter HDMI/DP`, qty = backupUnits, regra `1 por par main + backup — sinal
   do media server / presentation switcher`). Ex.: 8 cadeias → 1 unidade (P1–8 + P9–16); 9 ou 12 cadeias → Ctrl 1
   com as mains + Ctrl 2 backup + splitter; 17 → [9,8]: Ctrl 1 backup unit, Ctrl 2 com backups P9–P16. Na UI, com a
   metade inferior cheia (`m = half`) as chips superiores passam a escolhíveis para a cadeia seguinte, com aviso
   `A partir da 9.ª cadeia a controladora passa a precisar de uma unidade backup + splitter`. Redundância "Unidade":
   como hoje (`units = unitsMain × 2`, sem cabos de backup).

### Draw — ferramenta Cablagem
- Ao escolher Cablagem (vista muda para Sinal se estava em Plano) abre o painel: `Controladora` (segmentado
  com `short`), `Redundância` (Sem / Portas / Unidade), separadores `Ctrl 1 · 12/16 portas`…, chips `P1 · 75 %` (cor da porta, `aria-pressed` na
  selecionada, `is-full` a 100 %, `is-auto` quando ocupada por um circuito automático, `is-free` vazia).
  Com redundância "Portas" os chips backup aparecem a seguir aos main como `P9 ← P1` (`is-backup`, não
  selecionáveis); na vista Sinal a etiqueta `P9` fica no **último** tile da cadeia de P1.
- Selecionar uma porta e tocar num tile livre começa (ou continua, se a porta já tem circuito e o tile é vizinho
  do último) o circuito dessa porta; arrastar acrescenta vizinhos; não vizinho → nada (toast
  `Tile não adjacente — continua a partir do último tile`); limite → `Porta Pn cheia (16 tiles)`.
- Tocar num tile já ligado corta a cadeia **mantendo o tile tocado** como fim atual (o resto cai); arrastar a
  seguir continua a partir dele. Se o tile tocado é o primeiro e está escolhida outra porta livre, a cabeça muda para
  essa porta (ruling 20 dez). **Primeiro toque num circuito automático**: a mesa
  inteira fica fixa nas portas atuais (todos os circuitos automáticos, de todos os ecrãs, passam a manuais com a sua
  porta — a imagem não muda) e só
  depois se aplica a regra ao tile tocado; assim "escolher P1, tocar no primeiro tile e arrastar" corta a cadeia
  nesse tile e redesenha-a (ruling 19 dez, Task 2). Portas backup não são selecionáveis.
- `Repor automático` (confirmação) limpa `manual`/`manualPorts`; `Novo circuito` deixa de existir (a porta é o
  circuito).
- Sem porta selecionada, tocar num tile livre usa a primeira porta livre da unidade visível.
- Gestos 2.1.2 mantêm-se (um dedo = ferramenta, dois = pan/zoom, Anular).

### Vista Sinal (todos os modos)
- Cada tile ligado mostra `P<porta>.<ordem>` em pequeno, **no canto superior esquerdo do tile** (dono, 19 dez)
  (ex. `P1.1`, `P1.2`; com `unitsMain > 1`, `C2·P1.3`);
  o primeiro tile tem o anel (`is-start`); com redundância "Portas", o último tile ganha a etiqueta `← P9`.
- Camada SVG sobre a grelha (mesmo `transform`): seta curta entre centros de tiles consecutivos; cor por porta.

### Ferramenta Criar
- Tiles pintados mostram em pequeno, **no canto superior esquerdo**, a coordenada `A1 … X12` (coluna em letra A–X,
  linha em número 1–12).
- Réguas: letras A–X por cima da mesa, números 1–12 à esquerda (dentro do viewport, acompanham o zoom/pan).
- Em Apagar, Cablagem e Mover as coordenadas e réguas não aparecem (Cablagem mostra `P…`; Apagar/Mover o que a
  vista mostrar).
- Plano e Power não mudam (Power mantém `L1/L2/L3`).

### Setup / picking / PDF
- `Enviar`/`Atualizar no Setup` gravam `controllerId` do layout no projeto. No formulário do Setup, a
  controladora de um projeto do Draw é só de leitura ("Abrir no Draw").
- Picking list e PDF Sinal usam `r.ports`: linhas `MAIN u · Pn → E1 · C3 · 16 tiles`; backups como hoje.

## Compatibilidade

Projetos/links/`.ledcalc` 2.1.x: sem `controllerId`/`manualPorts` → iguais. 2.2 → 2.1.2: campos ignorados
pelo `normalizeLayout` da 2.1.2 (descarta chaves desconhecidas); a porta escolhida perde-se, o resto fica.
Migração de picking: atribuir portas não muda quantidades, mas a nova regra de redundância **muda a contagem de
controladoras** nos projetos com redundância "Portas" (ex.: 8 cadeias numa MCTRL 4K passam de 2 para 1 unidade).
`upgradeRouting` passa a marcar `routing: 4` e revalida o picking desses projetos uma vez (semântica anterior:
`legacyRouting: 3` = backup sempre em unidade própria).

## Fica para quem constrói

Geometria exata das setas e etiquetas (tamanhos relativos ao tile, legíveis a 1× e 4×), paleta de 8 cores por
porta, animações (motion tokens), texto da dica única de Cablagem.
