# Smart-Led-Calc — SmartChoice LED Calculator

Calculadora de painéis LED para eventos: tiles 500×500 mm (P2.6), controladoras NovaStar,
circuitos de sinal e power, quadro elétrico por fases, estrutura e picking list de armazém.
Gera PDFs técnicos (plano de ecrãs estilo CAD, diagramas de sinal/power e lista de material).

- **Web (PWA):** https://led.smartvideo.tech
- **Desktop / Android:** [Releases](https://github.com/sharillas/Smart-Led-Calc/releases) (Tauri 2)

## Estrutura

```
src/                 frontend (index.html único, sw.js, manifest, vendor offline, logos)
src-tauri/           wrapper Tauri 2 (Rust): janela, updater, opener
.github/workflows/   release.yml — build Windows/macOS/Android + release no GitHub
docs/mockups/        mockups HTML aprovados (plano AutoCAD, picking list, protótipo canvas)
docs/logos/          logos originais (PNG/SVG) da Smartchoice
docs/pdf/            exemplos de PDFs gerados (não versionado)
```

## Desenvolvimento

```bash
npm ci
npm run tauri dev        # app desktop em modo dev
npm run tauri build      # bundles em src-tauri/target/release/bundle/
```

O frontend não tem build step: `src/` é servido tal como está (web) ou embutido no executável (Tauri).

## Versão

A versão vive em quatro sítios e tem de ser igual em todos:
`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (+ `Cargo.lock`) e `src/sw.js`
(`CACHE_NAME`). O rodapé da app e dos PDFs em `src/index.html` também mostra a versão.

## Release

1. Atualizar a versão nos ficheiros acima e fazer commit.
2. `git tag vX.Y.Z && git push --tags`
3. O workflow `release` compila para Windows (NSIS + MSI), macOS (ARM + Intel) e Android (APK),
   assina os artefactos do updater e publica a release com `latest.json`.
   Requer os secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` no repositório.
4. A app Windows procura atualizações no botão **Atualizações** (endpoint `releases/latest/download/latest.json`).

As chaves (keystore Android e chave privada do updater) **não** estão no repositório.

## Deploy web

Copiar `src/` (sem alterações) para `/var/www/led-calculator` no VPS (nginx, site `led-calculator`).
O service worker é network-first; mudar `CACHE_NAME` em `sw.js` a cada versão.
