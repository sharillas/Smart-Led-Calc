import { layoutToScreens, normalizeLayout } from '../core/layout';
import type { Layout } from '../core/types';
import { normalizeProjectInput } from '../core/validate';
import { getCatalog } from '../data/catalog';
import { projectInput, projectItems } from './project-input';
import { getProject, newProject, saveProject, schemaFor, type PickingEntry, type Project } from './projects';
import { revalidatePicking } from './picking-state';

/** Limite prático do link (caracteres). */
export const LINK_LIMIT = 2000;

const emptyPicking = (): Project['picking'] => ({ items: {}, checkedBy: null, checkedAt: null });

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Limite do payload descomprimido (link) e do texto de um `.ledcalc`: 1 MiB. */
export const MAX_PAYLOAD = 1024 * 1024;

/** Descomprime com teto: aborta a leitura assim que passa de `cap` bytes (protege contra "zip bombs"). */
async function inflateCapped(bytes: Uint8Array, cap: number): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel();
      throw new RangeError('payload demasiado grande');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Avisos da importacao (ex. `marca`), por projeto construido por `buildImported`; `upsertImported` devolve-os. */
const importWarnings = new WeakMap<Project, string[]>();

/** Link `baseUrl + '#p=' + payload`; `ok` é falso acima de 2 000 caracteres (o URL nunca é truncado). */
export async function encodeShareLink(p: Project, baseUrl: string): Promise<{ url: string; ok: boolean; length: number }> {
  const { picking: _picking, ...rest } = p;
  const json = new TextEncoder().encode(JSON.stringify(rest));
  const url = `${baseUrl}#p=${toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))}`;
  return { url, ok: url.length <= LINK_LIMIT, length: url.length };
}

/** Aceita URL completo, `#p=…` ou o payload nu. */
export async function decodeShareLink(hashOrUrl: string): Promise<Project> {
  let s = hashOrUrl.trim();
  const hash = s.indexOf('#');
  if (hash >= 0) s = s.slice(hash + 1);
  if (s.startsWith('p=')) s = s.slice(2);
  // Colado de apps de mensagens: quebras de linha a meio e parâmetros acrescentados (`&utm_…`).
  s = (s.split('&')[0] ?? '').replace(/\s+/g, '');
  let parsed: Partial<Project>;
  try {
    const json = new TextDecoder().decode(await inflateCapped(fromBase64Url(s), MAX_PAYLOAD));
    parsed = JSON.parse(json) as Partial<Project>;
  } catch {
    throw new Error('Link inválido');
  }
  return buildImported(parsed, 'link');
}

const STATUSES = new Set(['todo', 'done', 'falta']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function validEntry(v: unknown): v is PickingEntry {
  if (!isPlainObject(v) || typeof v.status !== 'string' || !STATUSES.has(v.status)) return false;
  if (v.missing !== undefined && !(typeof v.missing === 'number' && Number.isFinite(v.missing) && v.missing >= 0)) return false;
  return v.changed === undefined || typeof v.changed === 'boolean';
}

const strOrNull = (v: unknown): v is string | null => v === null || v === undefined || typeof v === 'string';

/** Picking de um `.ledcalc`: tem de ter a forma certa; um ficheiro com picking danificado é inválido. */
function validPicking(raw: unknown): Project['picking'] {
  if (!isPlainObject(raw) || !isPlainObject(raw.items) || !strOrNull(raw.checkedBy) || !strOrNull(raw.checkedAt)) throw new Error('Ficheiro inválido');
  const items: Record<string, PickingEntry> = {};
  for (const [k, v] of Object.entries(raw.items)) {
    if (!validEntry(v)) throw new Error('Ficheiro inválido');
    items[k] = { status: v.status, ...(v.missing !== undefined ? { missing: v.missing } : {}), ...(v.changed !== undefined ? { changed: v.changed } : {}) };
  }
  return { items, checkedBy: (raw.checkedBy as string | null) ?? null, checkedAt: (raw.checkedAt as string | null) ?? null };
}

function buildImported(parsed: Partial<Project>, kind: 'link' | 'file'): Project {
  // Schema 1 (ecrãs; ou layout vindo da 2.1.0-beta.1) ou 2 (projeto do Draw: tem de trazer o layout).
  const unsupported = (): Error => new Error('Versão de projeto não suportada');
  if (!parsed || typeof parsed !== 'object' || (parsed.schema !== 1 && parsed.schema !== 2)) throw unsupported();
  if (parsed.schema === 2 && parsed.layout == null) throw unsupported();
  // Layout do Draw: validado como JSON arbitrario; com layout valido os `screens` recebidos sao ignorados.
  let layout: Layout | null = null;
  if (parsed.layout != null) {
    try {
      layout = normalizeLayout(parsed.layout);
      if (layout.cells.length === 0) throw new RangeError('Layout vazio');
    } catch (e) {
      if (e instanceof RangeError) throw new Error(kind === 'file' ? 'Ficheiro inv\u00e1lido' : 'Link inv\u00e1lido');
      throw e;
    }
  } else if (!Array.isArray(parsed.screens)) throw new RangeError('medida inválida');
  const base = newProject();
  // Marca/controladora que este catálogo não conhece (ex. criada numa versão mais nova): usa as predefinidas.
  const catalog = getCatalog();
  const brandKnown = catalog.brands.some((b) => b.id === parsed.brandId);
  const brandId = brandKnown ? (parsed.brandId as string) : base.brandId;
  const controllerId = catalog.controllers.some((c) => c.id === parsed.controllerId) ? (parsed.controllerId as string) : base.controllerId;
  const { screens } = normalizeProjectInput({
    ...projectInput({ ...base, ...parsed, brandId, controllerId, layout } as Project),
    screens: layout ? layoutToScreens(layout) : (parsed.screens as Project['screens']),
  });
  const picking = kind === 'file' && parsed.picking != null ? validPicking(parsed.picking) : emptyPicking();
  const out: Project = { ...base, ...parsed, schema: schemaFor({ layout }), brandId, controllerId, screens, layout, picking, source: { kind, at: new Date().toISOString() } };
  importWarnings.set(out, brandKnown ? [] : ['marca']);
  return out;
}

/** Slug do nome para o ficheiro: minúsculas, sem acentos, não alfanuméricos → `-`. */
export function ledcalcFileName(p: Project): string {
  const slug = p.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `${slug || 'projeto'}.ledcalc`;
}

export function toLedcalc(p: Project): Blob {
  return new Blob([JSON.stringify(p)], { type: 'application/json' });
}

export function fromLedcalc(text: string): Project {
  let parsed: Partial<Project>;
  if (new Blob([text]).size > MAX_PAYLOAD) throw new Error('Ficheiro inválido');
  try {
    parsed = JSON.parse(text) as Partial<Project>;
  } catch {
    throw new Error('Ficheiro inválido');
  }
  return buildImported(parsed, 'file');
}

/** Mesmo `id` atualiza e mantém o `picking` revalidado; id novo cria. */
export async function upsertImported(incomingRaw: Project): Promise<{ project: Project; action: 'created' | 'updated'; warnings: string[] }> {
  const at = new Date().toISOString();
  const warnings = [...(importWarnings.get(incomingRaw) ?? [])];
  // Marca que o catalogo nao conhece (projeto construido fora de `buildImported`): usa a predefinida e avisa.
  let incoming = incomingRaw;
  if (!getCatalog().brands.some((b) => b.id === incoming.brandId)) {
    incoming = { ...incoming, brandId: newProject().brandId };
    if (!warnings.includes('marca')) warnings.push('marca');
  }
  const existing = await getProject(incoming.id);
  // Registo guardado corrompido (picking/layout invalidos ou calculo impossivel): o importado substitui-o.
  if (existing && !isHealthy(existing)) {
    const items = projectItems(incoming);
    const ready = Object.keys(incoming.picking.items).length > 0 ? revalidatePicking(incoming, items, items) : incoming;
    const createdAt = typeof existing.createdAt === 'string' ? existing.createdAt : incoming.createdAt;
    const project = await saveProject({ ...ready, createdAt, source: { kind: incoming.source?.kind ?? 'link', at } });
    return { project, action: 'updated', warnings };
  }
  if (!existing) {
    // Picking vindo de .ledcalc: revalida contra a lista calculada ANTES de gravar (tira chaves velhas, prende `missing`).
    // Se o cálculo falhar (ex. marca desconhecida), lança e nada fica gravado.
    const items = projectItems(incoming);
    const ready = Object.keys(incoming.picking.items).length > 0 ? revalidatePicking(incoming, items, items) : incoming;
    const project = await saveProject({ ...ready, source: { kind: incoming.source?.kind ?? 'link', at } });
    return { project, action: 'created', warnings };
  }
  const merged = revalidatePicking(
    { ...incoming, createdAt: existing.createdAt, picking: existing.picking, source: { kind: incoming.source?.kind ?? 'link', at } },
    projectItems(existing),
    projectItems(incoming),
  );
  return { project: await saveProject(merged), action: 'updated', warnings };
}

/** Registo guardado utilizavel: `picking.items` e objeto, `layout` valido (ou nulo) e a lista calcula. */
function isHealthy(p: Project): boolean {
  try {
    if (!isPlainObject(p.picking) || !isPlainObject(p.picking.items)) return false;
    if (p.layout != null) normalizeLayout(p.layout);
    projectItems(p);
    return true;
  } catch {
    return false;
  }
}
