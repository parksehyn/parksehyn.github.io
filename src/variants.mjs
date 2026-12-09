import { readFileSync, realpathSync, existsSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import YAML from 'yaml';

const own = (o, k) => Object.hasOwn(o, k);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (path, message) => { throw new Error(`${path}: ${message}`); };
const keyOf = (value, path) => {
  if (typeof value === 'string') return value;
  for (const field of ['slug', 'company', 'group', 'title', 'label']) {
    if (typeof value?.[field] === 'string') return value[field];
  }
  return fail(path, '항목에 slug/company/group/title/label 식별자가 필요합니다.');
};
function keysOf(items, path) {
  const keys = items.map(v => keyOf(v, path));
  if (new Set(keys).size !== keys.length) fail(path, '중복 식별자입니다.');
  return keys;
}

// Arrays are never replaced. An order is a priority list; omitted members follow.
export function mergeOverride(base, patch, path = 'resume') {
  if (Array.isArray(base)) {
    if (!object(patch)) fail(path, '배열 교체 대신 order/patch/append를 사용하세요.');
    for (const k of Object.keys(patch)) if (!['order', 'patch', 'append'].includes(k)) fail(path, `알 수 없는 배열 연산: ${k}`);
    for (const k of Object.keys(patch)) if (patch[k] === null) fail(path, '배열 연산에 null을 사용할 수 없습니다.');
    const order = patch.order ?? [];
    const edits = patch.patch ?? {};
    const additions = patch.append ?? [];
    if (!Array.isArray(order) || !object(edits) || !Array.isArray(additions)) fail(path, '잘못된 배열 연산 형식입니다.');
    if (additions.length && (base.some(v => typeof v !== 'string') || additions.some(v => typeof v !== 'string' || !v.trim()))) fail(path, 'append는 성과·기술 등 문자열 목록에만 사용할 수 있습니다.');
    if (order.some(k => typeof k !== 'string') || new Set(order).size !== order.length) fail(path, 'order는 중복 없는 문자열 목록이어야 합니다.');
    const combined = [...base, ...additions];
    const keys = keysOf(combined, path);
    for (const k of [...order, ...Object.keys(edits)]) if (!keys.includes(k)) fail(path, `존재하지 않는 식별자: ${k}`);
    const ranked = [...order, ...keys.filter(k => !order.includes(k))];
    const merged = ranked.map(k => own(edits, k) ? mergeOverride(combined[keys.indexOf(k)], edits[k], `${path}[${k}]`) : structuredClone(combined[keys.indexOf(k)]));
    const result = merged;
    keysOf(result, path);
    return result;
  }
  if (object(base)) {
    if (!object(patch)) fail(path, '객체를 교체하거나 삭제할 수 없습니다.');
    const result = structuredClone(base);
    for (const [key, value] of Object.entries(patch)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key) || !own(base, key)) fail(path, `알 수 없는 필드: ${key}`);
      if (['slug', 'company', 'group'].includes(key) && value !== base[key]) fail(path, `${key} 식별자는 바꿀 수 없습니다.`);
      result[key] = mergeOverride(base[key], value, `${path}.${key}`);
    }
    return result;
  }
  if (typeof patch !== typeof base || patch === null || (typeof patch === 'string' && !patch.trim())) fail(path, '빈 값·삭제·자료형 변경은 허용하지 않습니다.');
  return patch;
}

export function variantArgument(args) {
  if (!args.length) return null;
  if (args.length !== 2 || args[0] !== '--variant' || !/^[a-z0-9][a-z0-9_-]*$/.test(args[1])) throw new Error('사용법: --variant <영문 소문자·숫자·하이픈·밑줄 이름>');
  return args[1];
}

export function loadResume(root, variant) {
  const base = YAML.parse(readFileSync(join(root, 'data/resume.yml'), 'utf8'));
  if (!variant) return { data: base, label: null, out: join(root, 'dist') };
  variantArgument(['--variant', variant]);
  const file = join(root, 'data/variants', `${variant}.yml`);
  if (!realpathSync(file).startsWith(realpathSync(join(root, 'data/variants')) + '/')) throw new Error('Override 경로가 variants 밖을 가리킵니다.');
  const config = YAML.parse(readFileSync(file, 'utf8'));
  if (!object(config) || config.version !== 1 || !object(config.resume)) throw new Error('Override는 version: 1 및 resume 객체가 필요합니다.');
  for (const k of Object.keys(config)) if (!['version','label','resume'].includes(k)) throw new Error(`알 수 없는 Override 필드: ${k}`);
  if (typeof config.label !== 'string' || !config.label.trim() || /[\x00-\x1f/\\]/.test(config.label)) throw new Error('유효한 label이 필요합니다.');
  const out = join(root, 'output', variant);
  for (const p of [join(root, 'output'), out]) if (existsSync(p) && lstatSync(p).isSymbolicLink()) throw new Error('출력 경로의 심볼릭 링크는 허용하지 않습니다.');
  if (resolve(out) === resolve(root, 'dist')) throw new Error('공개 출력 경로를 사용할 수 없습니다.');
  return { data: mergeOverride(base, config.resume), label: config.label, out };
}
