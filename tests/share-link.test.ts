// @vitest-environment node
import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { beforeEach, describe, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import type { Layout } from '../src/core/types';
import { projectResult } from '../src/storage/project-input';
import { getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { getProject, newProject, saveProject, type Project } from '../src/storage/projects';
import {
  decodeShareLink,
  encodeShareLink,
  fromLedcalc,
  ledcalcFileName,
  toLedcalc,
  upsertImported,
} from '../src/storage/share';

const BASE = 'https://led.smartvideo.tech/beta/';

beforeEach(async () => {
  await clear(projectStore);
});

function composite(): Project {
  return newProject({
    name: 'Gala Traulux',
    client: 'Cliente',
    eventDate: '2026-12-20',
    redundancy: 'ports',
    screens: [
      { wM: 1, hM: 3 },
      { wM: 2, hM: 4 },
      { wM: 8, hM: 4.5 },
      { wM: 2, hM: 4 },
      { wM: 1, hM: 3 },
    ],
  });
}

function itemsOf(p: Project) {
  const { screens, brandId, controllerId, redundancy, mount, gapM } = p;
  return pickingItems(compute({ screens, brandId, controllerId, redundancy, mount, gapM }, getCatalog()), getCatalog());
}

describe('link #p=', () => {
  test('round-trip do projeto composto com link curto', async () => {
    const p = composite();
    const enc = await encodeShareLink(p, BASE);
    expect(enc.ok).toBe(true);
    expect(enc.length).toBeLessThan(600);
    expect(enc.url.startsWith(BASE + '#p=')).toBe(true);
    for (const input of [enc.url, '#p=' + enc.url.split('#p=')[1], enc.url.split('#p=')[1]!]) {
      const back = await decodeShareLink(input);
      expect(back.id).toBe(p.id);
      expect(back.createdAt).toBe(p.createdAt);
      expect(back.name).toBe(p.name);
      expect(back.screens).toEqual(p.screens);
      expect(back.picking).toEqual({ items: {}, checkedBy: null, checkedAt: null });
      expect(back.source?.kind).toBe('link');
    }
  });

  test('o link não inclui o picking', async () => {
    const p = { ...composite(), picking: { items: { 'scr:tiles': { status: 'done' as const } }, checkedBy: null, checkedAt: null } };
    const back = await decodeShareLink((await encodeShareLink(p, BASE)).url);
    expect(back.picking.items).toEqual({});
  });

  test('acima de 2 000 caracteres: ok false e o URL não é truncado', async () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const noise = (n: number) => Array.from({ length: n }, () => chars[rnd() % chars.length]).join('');
    const p = newProject({
      name: noise(900),
      client: noise(900),
      screens: Array.from({ length: 12 }, (_, i) => ({ wM: 1 + (rnd() % 16) / 2 + i * 0.5, hM: 1 + (rnd() % 12) / 2 })),
    });
    const enc = await encodeShareLink(p, BASE);
    expect(enc.ok).toBe(false);
    expect(enc.length).toBe(enc.url.length);
    expect(enc.length).toBeGreaterThan(2000);
    const back = await decodeShareLink(enc.url);
    expect(back.name).toBe(p.name);
    expect(back.screens).toEqual(p.screens);
  });

  test('12 ecrãs com nome de 120 caracteres cabem no limite (a compressão deflate-raw chega)', async () => {
    const p = newProject({ name: 'N'.repeat(120), client: 'C'.repeat(120), screens: Array.from({ length: 12 }, (_, i) => ({ wM: 2 + i * 0.5, hM: 3 + (i % 3) * 0.5 })) });
    const enc = await encodeShareLink(p, BASE);
    expect(enc.ok).toBe(true);
    expect(enc.length).toBeLessThanOrEqual(2000);
  });

  test('rejeita schema 3 e schema 2 sem layout', async () => {
    const three = await encodeShareLink({ ...composite(), schema: 3 as unknown as 1 }, BASE);
    await expect(decodeShareLink(three.url)).rejects.toThrow('Versão de projeto não suportada');
    const two = await encodeShareLink({ ...composite(), schema: 2 }, BASE);
    await expect(decodeShareLink(two.url)).rejects.toThrow('Versão de projeto não suportada');
  });

  test('projeto retangular continua schema 1 no link (a 2.0 abre-o)', async () => {
    const p = composite();
    expect(p.schema).toBe(1);
    const enc = await encodeShareLink(p, BASE);
    const back = await decodeShareLink(enc.url);
    expect(back.schema).toBe(1);
  });

  test('rejeita medidas inválidas com RangeError', async () => {
    const enc = await encodeShareLink({ ...composite(), screens: [{ wM: -1, hM: 3 }] }, BASE);
    await expect(decodeShareLink(enc.url)).rejects.toBeInstanceOf(RangeError);
  });

  test('normaliza medidas ao múltiplo de 0,5', async () => {
    const enc = await encodeShareLink({ ...composite(), screens: [{ wM: 2.3, hM: 4.1 }] }, BASE);
    expect((await decodeShareLink(enc.url)).screens).toEqual([{ wM: 2.5, hM: 4 }]);
  });
});

describe('.ledcalc', () => {
  test('round-trip preserva o picking', async () => {
    const p = { ...composite(), picking: { items: { 'scr:tiles': { status: 'falta' as const, missing: 2 } }, checkedBy: null, checkedAt: null } };
    const blob = toLedcalc(p);
    expect(blob.type).toBe('application/json');
    const back = fromLedcalc(await blob.text());
    expect(back.picking).toEqual(p.picking);
    expect(back.source?.kind).toBe('file');
    expect(back.id).toBe(p.id);
  });

  test('sem picking fica vazio; schema 3 e schema 2 sem layout rejeitados', () => {
    const { picking: _x, ...rest } = composite();
    expect(fromLedcalc(JSON.stringify(rest)).picking.items).toEqual({});
    expect(fromLedcalc(JSON.stringify(rest)).schema).toBe(1);
    expect(() => fromLedcalc(JSON.stringify({ ...rest, schema: 3 }))).toThrow('Versão de projeto não suportada');
    expect(() => fromLedcalc(JSON.stringify({ ...rest, schema: 2 }))).toThrow('Versão de projeto não suportada');
    expect(() => fromLedcalc(JSON.stringify({ ...rest, schema: 2, layout: null }))).toThrow('Versão de projeto não suportada');
    expect(() => fromLedcalc(JSON.stringify({ ...rest, screens: [{ wM: 0, hM: 1 }] }))).toThrow(RangeError);
  });

  test('nome do ficheiro', () => {
    expect(ledcalcFileName(newProject({ name: 'Gala Açoreana — 2026!' }))).toBe('gala-acoreana-2026.ledcalc');
    expect(ledcalcFileName(newProject({ name: '  ' }))).toBe('projeto.ledcalc');
  });
});

describe('upsertImported', () => {
  test('id novo cria', async () => {
    const r = await upsertImported(await decodeShareLink((await encodeShareLink(composite(), BASE)).url));
    expect(r.action).toBe('created');
    expect(await getProject(r.project.id)).toBeDefined();
  });

  test('mesmo id atualiza, mantém ✓ dos itens iguais e marca changed nos alterados', async () => {
    const orig = newProject({ name: 'Palco', screens: [{ wM: 2, hM: 4 }] });
    const all = itemsOf(orig).filter((i) => !i.warn);
    const stored = await saveProject({
      ...orig,
      picking: { items: Object.fromEntries(all.map((i) => [i.key, { status: 'done' as const }])), checkedBy: null, checkedAt: null },
    });
    const incoming = await decodeShareLink((await encodeShareLink({ ...orig, screens: [{ wM: 2, hM: 4.5 }] }, BASE)).url);
    const r = await upsertImported(incoming);
    expect(r.action).toBe('updated');
    const next = new Map(itemsOf(incoming).filter((i) => !i.warn).map((i) => [i.key, i.qty]));
    let same = 0;
    let diff = 0;
    for (const i of all) {
      const e = r.project.picking.items[i.key];
      if (!next.has(i.key)) continue;
      if (next.get(i.key) === i.qty) {
        same++;
        expect(e).toEqual({ status: 'done' });
      } else {
        diff++;
        expect(e).toEqual({ status: 'todo', changed: true });
      }
    }
    expect(same).toBeGreaterThan(0);
    expect(diff).toBeGreaterThan(0);
    expect(r.project.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
    expect(r.project.screens).toEqual([{ wM: 2, hM: 4.5 }]);
    expect(r.project.createdAt).toBe(stored.createdAt);
    expect((await listCount())).toBe(1);
  });

  test('missing nunca excede a nova quantidade', async () => {
    const orig = newProject({ screens: [{ wM: 2, hM: 4 }] });
    const tiles = itemsOf(orig).find((i) => i.key === 'scr:tiles')!;
    await saveProject({ ...orig, picking: { items: { 'scr:tiles': { status: 'falta', missing: tiles.qty } }, checkedBy: null, checkedAt: null } });
    const incoming = await decodeShareLink((await encodeShareLink({ ...orig, screens: [{ wM: 1, hM: 1 }] }, BASE)).url);
    const r = await upsertImported(incoming);
    const nt = itemsOf(incoming).find((i) => i.key === 'scr:tiles')!;
    expect(r.project.picking.items['scr:tiles']?.missing ?? 0).toBeLessThanOrEqual(nt.qty);
  });
});

async function listCount(): Promise<number> {
  const { listProjects } = await import('../src/storage/projects');
  return (await listProjects()).length;
}

describe('.ledcalc com picking danificado', () => {
  test('picking com forma errada → Ficheiro inválido', () => {
    const p = composite();
    for (const picking of [{ items: null }, { items: [] }, { items: { k: { status: 'x' } } }, { items: { k: { status: 'done', changed: 'sim' } } }, { items: {}, checkedBy: 3 }]) {
      expect(() => fromLedcalc(JSON.stringify({ ...p, picking }))).toThrow('Ficheiro inválido');
    }
    // `picking: null` conta como sem picking.
    expect(fromLedcalc(JSON.stringify({ ...p, picking: null })).picking).toEqual({ items: {}, checkedBy: null, checkedAt: null });
  });

  test('criado: picking revalidado antes da única gravação', async () => {
    const p = composite();
    const [first] = itemsOf(p).filter((i) => !i.warn);
    const file = { ...p, picking: { items: { 'zzz:velho': { status: 'done' }, [first!.key]: { status: 'falta', missing: 1e6 } }, checkedBy: null, checkedAt: null } };
    const r = await upsertImported(fromLedcalc(JSON.stringify(file)));
    expect(r.action).toBe('created');
    const stored = (await getProject(p.id))!;
    expect(stored.picking.items['zzz:velho']).toBeUndefined();
    expect(stored.picking.items[first!.key]).toEqual({ status: 'falta', missing: first!.qty });
    expect(stored).toEqual(r.project);
  });

  test('marca/controladora desconhecidas: caem nas predefinidas e o projeto grava', async () => {
    const catalog = getCatalog();
    const p = { ...composite(), brandId: 'nao-existe', controllerId: 'nao-existe' };
    const incoming = fromLedcalc(JSON.stringify(p));
    expect(incoming.brandId).toBe(catalog.brands[0]!.id);
    expect(incoming.controllerId).toBe((catalog.controllers.find((c) => c.default) ?? catalog.controllers[0])!.id);
    const r = await upsertImported(incoming);
    expect(r.action).toBe('created');
    expect((await getProject(p.id))?.brandId).toBe(catalog.brands[0]!.id);
  });
});

describe('layout do Draw', () => {
  const rect = (r0: number, r1: number, c0: number, c1: number) => {
    const out: number[] = [];
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c);
    return out;
  };
  const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)];
  const layout = (): Layout => ({ cols: 24, rows: 12, cells: LSHAPE, maxPort: 16, pack: 'h' });
  const lProject = () => newProject({ name: 'Palco L', createdBy: 'draw', screens: [{ wM: 6, hM: 4.5 }], layout: layout() });

  test('link round-trip preserva o layout e cabe em menos de 900 caracteres', async () => {
    const p = lProject();
    const enc = await encodeShareLink(p, BASE);
    expect(enc.ok).toBe(true);
    expect(enc.length).toBeLessThan(900);
    const back = await decodeShareLink(enc.url);
    expect(back.layout).toEqual(layout());
    expect(back.createdBy).toBe('draw');
    expect(projectResult(back).tt).toBe(60);
    // O link leva o schema 2 (a 2.0 recusa-o: "Versão de projeto não suportada").
    expect(p.schema).toBe(2);
    expect(back.schema).toBe(2);
  });

  test('.ledcalc round-trip preserva o layout', async () => {
    const text = await toLedcalc(lProject()).text();
    expect(JSON.parse(text).schema).toBe(2);
    const back = fromLedcalc(text);
    expect(back.schema).toBe(2);
    expect(back.layout).toEqual(layout());
    expect(back.screens).toEqual([{ wM: 6, hM: 4.5 }]);
  });

  test('schema 1 com layout (2.1.0-beta.1) é aceite e passa a schema 2', () => {
    const back = fromLedcalc(JSON.stringify({ ...lProject(), schema: 1 }));
    expect(back.schema).toBe(2);
    expect(back.layout).toEqual(layout());
  });

  test('schema 2 sem layout é rejeitado', async () => {
    const noLayout = { ...lProject(), schema: 2 as const, layout: null };
    expect(() => fromLedcalc(JSON.stringify(noLayout))).toThrow('Versão de projeto não suportada');
    const enc = await encodeShareLink(noLayout, BASE);
    await expect(decodeShareLink(enc.url)).rejects.toThrow('Versão de projeto não suportada');
  });

  test('com layout, screens vêm do layout (os recebidos são ignorados)', async () => {
    const back = fromLedcalc(JSON.stringify({ ...lProject(), screens: [{ wM: 1, hM: 1 }] }));
    expect(back.screens).toEqual([{ wM: 6, hM: 4.5 }]);
  });

  test('layout inválido: Ficheiro inválido / Link inválido e nada gravado', async () => {
    const bad = { ...lProject(), layout: { ...layout(), cells: [999] } };
    expect(() => fromLedcalc(JSON.stringify(bad))).toThrow('Ficheiro inválido');
    const enc = await encodeShareLink(bad as unknown as Project, BASE);
    await expect(decodeShareLink(enc.url)).rejects.toThrow('Link inválido');
    expect(await (await import('../src/storage/projects')).listProjects()).toEqual([]);
  });

  test('layout null ou ausente continua válido (projeto de ecrãs)', () => {
    expect(fromLedcalc(JSON.stringify({ ...composite(), layout: null })).layout).toBeNull();
    const { layout: _l, ...rest } = composite();
    expect(fromLedcalc(JSON.stringify(rest)).layout).toBeNull();
  });

  test('upsertImported revalida o picking com os itens do layout', async () => {
    const p = lProject();
    const items = pickingItems(projectResult(p), getCatalog()).filter((i) => !i.warn);
    const tiles = items.find((i) => i.key === 'scr:tiles')!;
    expect(tiles.qty).toBe(60);
    const file = { ...p, picking: { items: { [tiles.key]: { status: 'falta', missing: 1e6 } }, checkedBy: null, checkedAt: null } };
    const r = await upsertImported(fromLedcalc(JSON.stringify(file)));
    expect(r.project.layout).toEqual(layout());
    expect(r.project.picking.items[tiles.key]).toEqual({ status: 'falta', missing: 60 });
  });
});

describe('robustez (2.1.1)', () => {
  const deflate = async (text: string): Promise<string> => {
    const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  test('link: payload descomprimido acima de 1 MiB e Link invalido', async () => {
    const big = JSON.stringify({ ...composite(), name: 'x'.repeat(1024 * 1024 + 10) });
    await expect(decodeShareLink('#p=' + (await deflate(big)))).rejects.toThrow('Link inválido');
  });

  test('ficheiro: acima de 1 MiB e Ficheiro invalido', () => {
    const big = JSON.stringify({ ...composite(), name: 'x'.repeat(1024 * 1024 + 10) });
    expect(() => fromLedcalc(big)).toThrow('Ficheiro inválido');
  });

  test('ledcalcFileName: slug limitado a 60 caracteres', () => {
    const p = newProject({ name: 'Palco principal '.repeat(10) });
    const name = ledcalcFileName(p);
    expect(name.endsWith('.ledcalc')).toBe(true);
    const slug = name.slice(0, -'.ledcalc'.length);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.startsWith('palco-principal-palco')).toBe(true);
  });

  test('marca desconhecida: upsertImported devolve warnings [marca]', async () => {
    const r = await upsertImported(fromLedcalc(JSON.stringify({ ...composite(), brandId: 'nao-existe' })));
    expect(r.warnings).toEqual(['marca']);
    const ok = await upsertImported(fromLedcalc(JSON.stringify(newProject({ name: 'ok', screens: [{ wM: 2, hM: 2 }] }))));
    expect(ok.warnings).toEqual([]);
  });

  test('registo guardado corrompido e reparado pelo importado em vez de lancar', async () => {
    const { set } = await import('idb-keyval');
    for (const damage of [{ picking: { items: null, checkedBy: null, checkedAt: null } }, { layout: { cols: 1, rows: 1, cells: [], maxPort: 1, pack: 'x' } }]) {
      const p = composite();
      await set(p.id, { ...p, ...damage }, projectStore);
      const r = await upsertImported(fromLedcalc(JSON.stringify(p)));
      expect(r.project.id).toBe(p.id);
      const stored = (await getProject(p.id))!;
      expect(stored.layout).toBeNull();
      expect(typeof stored.picking.items).toBe('object');
      expect(stored.picking.items).not.toBeNull();
    }
  });

  test('layout.cells vazio e Ficheiro invalido', () => {
    const p = { ...newProject({ name: 'Vazio', createdBy: 'draw', screens: [{ wM: 1, hM: 1 }] }), schema: 2, layout: { cols: 24, rows: 12, cells: [], maxPort: 16, pack: 'h' } };
    expect(() => fromLedcalc(JSON.stringify(p))).toThrow('Ficheiro inválido');
  });
});

describe('reparacao so estrutural (2.1.1, ronda 1)', () => {
  const doneAll = (p: Project): Project['picking'] => ({
    items: Object.fromEntries(itemsOf(p).filter((i) => !i.warn).map((i) => [i.key, { status: 'done' as const }])),
    checkedBy: 'Rui',
    checkedAt: '2026-12-01T10:00:00.000Z',
  });

  test('registo guardado com marca desconhecida mas estrutura boa NAO e apagado', async () => {
    const { set } = await import('idb-keyval');
    const p = composite();
    const picking = doneAll(p);
    await set(p.id, { ...p, brandId: 'nao-existe', picking }, projectStore);
    const r = await upsertImported(fromLedcalc(JSON.stringify(p)));
    expect(r.action).toBe('updated');
    const stored = (await getProject(p.id))!;
    expect(stored.brandId).toBe(p.brandId);
    expect(stored.picking.checkedBy).toBe('Rui');
    expect(stored.picking.items).toEqual(picking.items);
  });

  test('registo guardado saudavel continua a fazer merge (picking guardado vence)', async () => {
    const p = composite();
    const picking = doneAll(p);
    await saveProject({ ...p, picking });
    const r = await upsertImported(fromLedcalc(JSON.stringify({ ...p, name: 'Renomeado' })));
    expect(r.action).toBe('updated');
    expect(r.project.name).toBe('Renomeado');
    expect(r.project.picking).toEqual(picking);
  });

  test('link com layout de cells vazio e Link invalido', async () => {
    const p = { ...newProject({ name: 'Vazio', createdBy: 'draw', screens: [{ wM: 1, hM: 1 }] }), schema: 2, layout: { cols: 24, rows: 12, cells: [], maxPort: 16, pack: 'h' } };
    const enc = new TextEncoder().encode(JSON.stringify(p));
    const stream = new Blob([enc]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const payload = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await expect(decodeShareLink('#p=' + payload)).rejects.toThrow('Link inválido');
  });

  test('marca desconhecida via link: warnings [marca]', async () => {
    const enc = await encodeShareLink({ ...composite(), brandId: 'nao-existe' }, BASE);
    const r = await upsertImported(await decodeShareLink(enc.url));
    expect(r.warnings).toEqual(['marca']);
  });
});

describe('layout do Draw com ligações manuais', () => {
  // 2 × 3 tiles (linhas 2–3, colunas 2–4); circuito manual em U e dois tiles por ligar.
  const cells = [50, 51, 52, 74, 75, 76];
  const manual = [[52, 51, 50, 74]];
  const layout = (): Layout => ({ cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', manual: manual.map((c) => [...c]) });
  const mProject = () => newProject({ name: 'Manual', createdBy: 'draw', screens: [{ wM: 1.5, hM: 1 }], layout: layout() });

  test('link round-trip preserva manual e o resultado conta os tiles por ligar', async () => {
    const enc = await encodeShareLink(mProject(), BASE);
    expect(enc.ok).toBe(true);
    const back = await decodeShareLink(enc.url);
    expect(back.layout).toEqual(layout());
    const r = projectResult(back);
    expect(r.circuits).toEqual([4]);
    expect(r.unlinked).toBe(2);
    expect(r.tt).toBe(6);
  });

  test('.ledcalc round-trip preserva manual; sem manual continua sem a chave', async () => {
    const back = fromLedcalc(await toLedcalc(mProject()).text());
    expect(back.layout).toEqual(layout());
    const { manual: _m, ...plain } = layout();
    const noManual = newProject({ name: 'Auto', createdBy: 'draw', screens: [{ wM: 1.5, hM: 1 }], layout: plain });
    const again = fromLedcalc(await toLedcalc(noManual).text());
    expect('manual' in again.layout!).toBe(false);
  });

  test('manual com tile repetido é rejeitado como layout inválido', async () => {
    const bad = { ...mProject(), layout: { ...layout(), manual: [[50], [50]] } };
    expect(() => fromLedcalc(JSON.stringify(bad))).toThrow();
  });
});
