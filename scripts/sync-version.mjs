// Sincroniza a versão do package.json (fonte) para src-tauri/tauri.conf.json e src-tauri/Cargo.toml.
// Uso: npm run sync-version   (também corre no hook "version" do npm)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Escreve `version` em `<dir>/tauri.conf.json` e na linha `version = "…"` da secção [package]
 * de `<dir>/Cargo.toml` (a primeira linha `^version = "…"$`; as de [dependencies] não mudam).
 * @param {string} dir
 * @param {string} version
 */
export function syncVersion(dir, version) {
  const confPath = join(dir, 'tauri.conf.json');
  const conf = JSON.parse(readFileSync(confPath, 'utf-8'));
  conf.version = version;
  writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');

  const cargoPath = join(dir, 'Cargo.toml');
  const cargo = readFileSync(cargoPath, 'utf-8');
  // `\r?` antes do fim de linha: no Windows o git (autocrlf) deixa o ficheiro com CRLF.
  const re = /^version = "[^"\r\n]*"(?=\r?$)/m;
  if (!re.test(cargo)) throw new Error(`Cargo.toml sem linha version em ${cargoPath}`);
  writeFileSync(cargoPath, cargo.replace(re, `version = "${version}"`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf-8'));
  syncVersion('src-tauri', version);
  console.log(`versão ${version} -> src-tauri/tauri.conf.json e src-tauri/Cargo.toml`);
  console.log('aviso: o src-tauri/Cargo.lock só é atualizado no próximo `npm run tauri build`.');
}
