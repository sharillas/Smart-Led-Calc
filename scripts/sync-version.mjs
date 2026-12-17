// Sincroniza a versão do package.json (fonte) para src-tauri/tauri.conf.json, Cargo.toml e Cargo.lock.
// Uso: npm run sync-version   (também corre no hook "version" do npm)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Escapa um texto para usar dentro de uma RegExp. */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Escreve `version` em `<dir>/tauri.conf.json`, na linha `version = "…"` da secção [package]
 * de `<dir>/Cargo.toml` (a primeira linha `^version = "…"$`; as de [dependencies] não mudam) e,
 * se existir, na entrada `[[package]]` da própria app em `<dir>/Cargo.lock` (as dependências não mudam).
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

  const lockPath = join(dir, 'Cargo.lock');
  if (!existsSync(lockPath)) return;
  const name = /^name = "([^"\r\n]+)"(?=\r?$)/m.exec(cargo)?.[1];
  if (!name) throw new Error(`Cargo.toml sem linha name em ${cargoPath}`);
  const lock = readFileSync(lockPath, 'utf-8');
  // A linha version logo a seguir a `name = "<app>"`: só a entrada da app (o nome é único no lock).
  const lockRe = new RegExp(`^(name = "${esc(name)}"\\r?\\nversion = )"[^"\\r\\n]*"`, 'm');
  if (!lockRe.test(lock)) throw new Error(`Cargo.lock sem a entrada ${name} em ${lockPath}`);
  writeFileSync(lockPath, lock.replace(lockRe, `$1"${version}"`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf-8'));
  syncVersion('src-tauri', version);
  console.log(`versão ${version} -> src-tauri/tauri.conf.json, Cargo.toml e Cargo.lock`);
}
