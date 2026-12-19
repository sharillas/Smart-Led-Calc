# Smart Led Calc 2.1.2 — Draw ao toque e Ligar híbrido (desenho)

Data: 19 dez 2026. Dono: Nelson Teixeira. Estado: aprovado em conversa (gestos e híbrido), por aprovar o plano.

## Intenção

No telemóvel a mesa do Draw luta com o gesto natural de puxar a página: qualquer toque dentro da mesa cria um
tile, o desenho não fica enquadrado (a mesa tem 432 px de largura mínima e desliza na horizontal) e não há
zoom nem anular. A 2.1.2 torna o Draw usável com dedos sem mudar o cálculo. Ao mesmo tempo o Ligar passa a
**híbrido por ecrã**: só os ecrãs onde se desenham circuitos à mão deixam a serpentina automática.

## Decisões do dono (19 dez)

- **Um dedo faz o que a ferramenta diz** (Pintar/Apagar/Ligar pintam logo; Mover desliza a mesa).
- **Dois dedos mandam sempre**: pinch = zoom, arrastar com dois dedos = deslizar a mesa, em qualquer ferramenta.
- **Ligar híbrido por ecrã** entra na mesma versão.

## Objetivos

1. No telemóvel a mesa abre em **Mover**, enquadrada ("ajustar") e sem criar tiles por acidente.
2. **Zoom** 1× (mesa toda) a 4× (tile ≥ 44 px) com pinch, botões − / + / Ajustar e roda do rato com Ctrl.
3. **Anular** o último traço (pintar, apagar ou ligar), com botão e Ctrl+Z.
4. Um segundo dedo a meio de um traço **cancela e reverte** esse traço (rejeição de palma).
5. Sem menu de contexto/seleção do iOS ao manter o dedo; sem "puxar para atualizar" enquanto se desenha.
6. **Ligar híbrido**: um ecrã é manual quando tem pelo menos um circuito manual; os outros mantêm a serpentina.
   "Por ligar" conta só nos ecrãs manuais. Apagar o último circuito manual de um ecrã devolve-o ao automático.
   **Repor automático** continua a repor todos.
7. Projetos 2.1.1 com ligações manuais: os ecrãs que estavam a cinzento passam a automáticos ao abrir; o
   picking é revalidado como na 2.1.1 (marcador `routing: 3`).

## Não objetivos

Mudar o cálculo, o PDF ou a picking list (só o que decorre do híbrido). Rotação da mesa. Multi-seleção. Zoom
na Calculator/Setup. Persistir o zoom no rascunho.

## Abordagens consideradas

1. **Scroll nativo + `touch-action`** (como hoje): não dá zoom, nem rejeição de segundo dedo, nem enquadrar.
2. **Canvas 2D**: perde-se a acessibilidade (288 botões com foco e aria) e o CSS existente. Rejeitada.
3. **Viewport com `transform`** (escolhida): a mesa (grid de botões) fica dentro de `.dw-viewport` com
   `overflow: hidden` e `transform: translate(var(--dw-x), var(--dw-y)) scale(var(--dw-s))`; um motor de
   gestos por `pointer events` decide entre traço (1 ponteiro) e gesto (2 ponteiros). Mantém DOM, aria,
   teclado e CSS; só muda quem interpreta os toques.

## Como se comporta

- `.dw-viewport`: 100 % da largura, altura = largura × 12/24 (+ margem) em telemóvel, até 60 vh; em ecrã largo
  como hoje. `touch-action: none` em ponteiro grosso **exceto** quando a mesa está "ajustada" e a ferramenta é
  Mover: aí `touch-action: pan-y` para a página continuar a puxar com um dedo sobre a mesa.
- Transform: `{s, x, y}`; `fit()` enquadra as células pintadas (ou a mesa toda se vazia) com 1 tile de margem;
  `s` ∈ [fit, 4]; `x,y` limitados para a mesa não sair toda do viewport.
- Gestos: 1.º ponteiro inicia traço (ferramenta) ou pan (Mover); 2.º ponteiro → o traço em curso é revertido
  e passa-se a gesto (pan + pinch à volta do ponto médio); ao largar um dos dois dedos acaba o gesto (o dedo
  que fica não pinta até ser levantado).
- Ligar com o dedo: a célula só muda quando o ponteiro entra ≥ 30 % na célula nova (histerese), para não saltar
  na fronteira.
- Anular: pilha de até 50 estados do `layout` (um por traço; `setMaxPort`, Limpar e Repor também contam);
  botão `Anular` (desativado quando vazia), Ctrl+Z/Cmd+Z com foco na mesa.
- Botões − / Ajustar / + no cabeçalho da mesa (44 px em toque), tooltip/aria. Roda do rato com Ctrl faz zoom
  no cursor; roda simples continua a ser a página.
- Telemóvel (ponteiro grosso): ao abrir o Draw a ferramenta é **Mover** (o rascunho não repõe a ferramenta);
  escolher Pintar/Apagar/Ligar mostra uma dica uma vez: "Um dedo pinta · dois dedos deslizam e fazem zoom".
- Híbrido: `routeScreen(s, maxPort, manual)` devolve os circuitos manuais do ecrã quando existem, senão a
  serpentina; `ScreenResult.unlinked` só nos ecrãs manuais; resumo "ligações manuais em E2, E3".

## Compatibilidade

`Layout` não muda de forma. Projetos sem `manual` iguais. Projetos 2.1.1 com `manual`: ecrãs sem circuitos
manuais passam a automáticos (mais circuitos do que antes) → `upgradeRouting` compara a semântica 2.1.1
(`legacyRouting: 2`) com a nova e revalida; marcador `routing: 3`. Links/`.ledcalc` da 2.1.1 abrem na 2.1.2 e
vice-versa (a 2.1.1 mostra esses ecrãs a cinzento, como antes).

## Fica para quem constrói

Nomes de ícones, valores exatos de margem/limites de pan, animação do fit (motion tokens), e a dica única
(onde a guardar — `localStorage` `slc.draw.hint`).
