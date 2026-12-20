import { fmt, fmtInt, plural } from './format';
import type { Catalog, PickingGroup, PickingItem, ProjectResult } from './types';

/**
 * Regra dos tiles: "12×9 + 2×8 (colunas × filas por ecrã)" (v1.6.0); com forma livre do Draw, os tiles reais.
 * Forma livre = o resultado vem de um `layout` (o mesmo critério do resumo do PDF), mesmo que só tenha retângulos.
 */
function tilesRule(r: ProjectResult): string {
  if (r.layout) return r.screens.map((s) => String(s.tt)).join(' + ') + ' tiles (forma livre)';
  return r.screens.map((s) => `${s.tw}×${s.th}`).join(' + ') + ' (colunas × filas por ecrã)';
}

function item(key: string, group: PickingGroup, name: string, rule: string, qty: number, unit: 'un' | 'cx'): PickingItem {
  return { key, group, name, rule, qty, unit, qtyText: `${fmtInt(qty)} ${unit}` };
}

function warning(key: string, group: PickingGroup, name: string, rule: string, qtyText = ''): PickingItem {
  return { key, group, name, rule, qty: 0, unit: '', qtyText, warn: true };
}

/** Picking list do projeto — mesmas linhas, nomes, regras e quantidades de `diagBuildBom`/`drawListPDF` da v1.6.0. */
export function pickingItems(r: ProjectResult, c: Catalog): PickingItem[] {
  const rules = c.rules;
  const t = r.totals;
  const k = r.controller;
  const ctrl = k.ctrl;
  const e = r.electrical;
  const brand = r.stock.brand;
  const perSocapex = `1 por cada ${rules.circuitsPerSocapex} PowerCon CE`;

  const items: PickingItem[] = [
    item('scr:tiles', 'scr', 'Tiles 500×500mm', tilesRule(r), r.tt, 'un'),
    item('scr:caixas', 'scr', 'Caixas de tiles', `1 caixa = ${brand.perBox} tiles · ${brand.name}`, t.caixas, 'cx'),
    item('est:frames', 'est', 'Frames de chão 50cm', '1 por coluna de tiles', t.frames, 'un'),
  ];

  if (r.mount === 'suspenso') {
    items.push(
      item('est:spens', 'est', 'Spens de truss 2m', `1 spen de 2m por cada ${rules.spensPerFrames} frames de chão`, t.spens, 'un'),
      item('est:manilhas', 'est', 'Manilhas', '1 manilha por spen', t.manilhas, 'un'),
    );
  } else {
    items.push(
      item('est:stacks', 'est', 'Stacks (1m)', `1 por metro de altura × 1 por cada ${rules.stackEveryCols} colunas (mín. 1)`, t.stacks, 'un'),
      {
        ...item('est:pesos', 'est', `Pesos ${rules.pesoKg}kg`, '2 por metro de altura por stack (mín. 2)', t.pesosCount, 'un'),
        qtyText: `${fmtInt(t.pesosCount)} un (${fmtInt(t.pesosCount * rules.pesoKg)} kg)`,
      },
      item('est:garras', 'est', 'Garras', `${rules.garrasPerStack} por stack`, t.garras, 'un'),
    );
  }

  // Redundância deduzida das unidades e das portas: 'unit' → units = 2×main sem unitsBackup; 'ports' → backups na
  // metade superior das portas da mesma unidade (entradas com `backupOf`) e/ou unidades backup (`backupUnits`, com splitter).
  const inUnit = r.ports.filter((p) => p.backupOf !== undefined).length;
  const mainPorts = r.ports.length - inUnit;
  const tilesTxt = k.tilesPerUnit.join('/');
  let ctrlRule: string;
  if (k.unitsMain !== k.units && k.unitsBackup === 0) {
    ctrlRule = `${k.unitsMain} main + ${k.unitsMain} backup (1:1) · ${tilesTxt} tiles por unidade`;
  } else if (r.backupUnits > 0) {
    ctrlRule = `${k.unitsMain} main + ${plural(r.backupUnits, 'unidade', 'unidades')} backup · ${ctrl.ports} portas cada · ${tilesTxt} tiles`;
    if (inUnit > 0) ctrlRule += ` · ${inUnit} backup na metade superior (P${Math.floor(ctrl.ports / 2) + 1}–P${ctrl.ports})`;
  } else if (inUnit > 0) {
    ctrlRule =
      k.unitsMain === 1
        ? `${ctrl.ports} portas · ${mainPorts} main + ${inUnit} backup na mesma unidade`
        : `${k.unitsMain} unidades · ${ctrl.ports} portas cada · ${mainPorts} main + ${inUnit} backup nas mesmas unidades · ${tilesTxt} tiles`;
  } else {
    ctrlRule = `${ctrl.ports} portas cada · distribuição ${tilesTxt} tiles`;
  }

  items.push(
    item('cab:rede20', 'cab', 'Cabos rede 20m', `1 por porta (${k.portsMain} main + ${k.portsBackup} backup) · 20 m ou 40 m; 6 cabos podem ir numa malha de 30/40 m`, k.portsTotal, 'un'),
    item('cab:link70', 'cab', 'Cabos rede link 70cm', '1 por tile', r.tt, 'un'),
    item('cab:powercon10', 'cab', 'PowerCon CE 10m', `1 por circuito de power (igual ao sinal · ${fmt(e.maxCircuitA, 1)}A máx)`, r.circuits.length, 'un'),
    item('cab:linkp70', 'cab', 'Cabos link power 70cm', '1 por tile', r.tt, 'un'),
    item('cab:socapex', 'cab', 'Socapex M/F', perSocapex, r.socapex, 'un'),
    item('cab:polvos', 'cab', 'Polvos Socapex 6×CE', perSocapex, r.polvos, 'un'),
    {
      key: 'pwr:ficha',
      group: 'pwr',
      name: 'Ficha de energia',
      rule: `L1 ${fmt(e.loads[0], 1)} · L2 ${fmt(e.loads[1], 1)} · L3 ${fmt(e.loads[2], 1)} A/fase`,
      qty: 1,
      unit: '',
      qtyText: r.plug.label.replace(/^1× /, ''),
    },
    item('ctrl:unidades', 'ctrl', `Controladoras ${ctrl.name}`, ctrlRule, Math.max(k.unitsNeeded, k.units), 'un'),
  );

  // Unidade backup 1:1 (redundância por portas sem portas livres): o sinal do media server tem de ser splitado.
  if (r.backupUnits > 0) {
    items.push(item('ctrl:splitter', 'ctrl', 'Splitter HDMI/DP', '1 por par main + backup — sinal do media server / presentation switcher', r.backupUnits, 'un'));
  }

  if (k.capacityWarn) {
    items.push(warning('ctrl:capacidade', 'ctrl', 'Capacidade excedida', `${r.tt} tiles > ${k.unitsMain} × ${ctrl.maxTiles} — precisas de ${k.unitsNeeded} unidades`));
  }
  if (r.unlinked > 0) {
    // Ligações manuais do Draw incompletas: estes tiles contam nos cabos link, mas não têm circuito nem porta.
    items.push({
      key: 'layout:porligar',
      group: 'ctrl',
      name: 'Tiles por ligar',
      rule: 'sem circuito nem porta — liga-os no Draw',
      qty: r.unlinked,
      unit: 'tiles',
      qtyText: `${fmtInt(r.unlinked)} tiles`,
      warn: true,
    });
  }
  if (e.over16) {
    // Linha da v1.6.0 (diagBuildBom): quantidade "X A/circuito", regra "circuito igual ao sinal — verificar cabos CE".
    items.push(warning('pwr:over16', 'pwr', '⚠ PowerCon acima de 16A', 'circuito igual ao sinal — verificar cabos CE', `${fmt(e.maxCircuitA, 1)} A/circuito`));
  }
  return items;
}
