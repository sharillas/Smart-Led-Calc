// @vitest-environment node
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error script .mjs sem tipos
import { syncVersion } from '../scripts/sync-version.mjs';

const dir = join(process.cwd(), 'tmp', 'sync-test');

const CARGO = `[package]
name = "smart-led-calc"
version = "1.6.0"
edition = "2021"

[dependencies]
serde_json = "1"
foo = { version = "1" }
version = "1"
`;

const LOCK = `version = 4

[[package]]
name = "serde_json"
version = "1.6.0"

[[package]]
name = "smart-led-calc"
version = "1.6.0"
dependencies = [
 "serde_json",
]

[[package]]
name = "smart-led-calc-extra"
version = "1.6.0"
`;

describe('syncVersion', () => {
  beforeEach(() => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'tauri.conf.json'),
      JSON.stringify({ productName: 'Smart-Led-Calc', version: '1.6.0', identifier: 'x' }, null, 2) + '\n',
    );
    writeFileSync(join(dir, 'Cargo.toml'), CARGO);
    rmSync(join(dir, 'Cargo.lock'), { force: true });
  });

  it('atualiza só a entrada da app no Cargo.lock (se existir)', () => {
    writeFileSync(join(dir, 'Cargo.lock'), LOCK);
    syncVersion(dir, '2.0.0');
    const lock = readFileSync(join(dir, 'Cargo.lock'), 'utf-8');
    expect(lock).toContain('name = "smart-led-calc"\nversion = "2.0.0"\n');
    expect(lock).toContain('name = "serde_json"\nversion = "1.6.0"\n');
    expect(lock).toContain('name = "smart-led-calc-extra"\nversion = "1.6.0"\n');
    expect(lock.match(/2\.0\.0/g)).toHaveLength(1);
  });

  it('Cargo.lock com CRLF', () => {
    writeFileSync(join(dir, 'Cargo.lock'), LOCK.replace(/\n/g, '\r\n'));
    syncVersion(dir, '2.0.0');
    const lock = readFileSync(join(dir, 'Cargo.lock'), 'utf-8');
    expect(lock).toContain('name = "smart-led-calc"\r\nversion = "2.0.0"\r\n');
  });

  it('sem Cargo.lock não falha', () => {
    expect(() => syncVersion(dir, '2.0.0')).not.toThrow();
  });

  it('escreve a versão no tauri.conf.json e no [package] do Cargo.toml', () => {
    syncVersion(dir, '2.0.0-beta.1');
    const conf = JSON.parse(readFileSync(join(dir, 'tauri.conf.json'), 'utf-8')) as Record<string, string>;
    expect(conf.version).toBe('2.0.0-beta.1');
    expect(conf.productName).toBe('Smart-Led-Calc');
    const cargo = readFileSync(join(dir, 'Cargo.toml'), 'utf-8');
    expect(cargo).toContain('[package]\nname = "smart-led-calc"\nversion = "2.0.0-beta.1"\n');
  });

  it('não mexe noutras linhas version = "1" de [dependencies]', () => {
    syncVersion(dir, '2.0.0-beta.1');
    const cargo = readFileSync(join(dir, 'Cargo.toml'), 'utf-8');
    expect(cargo).toContain('[dependencies]\nserde_json = "1"\nfoo = { version = "1" }\nversion = "1"\n');
    expect(cargo.match(/2\.0\.0-beta\.1/g)).toHaveLength(1);
  });

  it('funciona com fins de linha CRLF (git autocrlf no Windows)', () => {
    writeFileSync(join(dir, 'Cargo.toml'), CARGO.replace(/\n/g, '\r\n'));
    syncVersion(dir, '2.0.0-beta.1');
    const cargo = readFileSync(join(dir, 'Cargo.toml'), 'utf-8');
    expect(cargo).toContain('version = "2.0.0-beta.1"\r\nedition');
    expect(cargo).toContain('\r\nversion = "1"\r\n');
  });
});
