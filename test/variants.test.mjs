import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import YAML from 'yaml';
import { mergeOverride, variantArgument, loadResume } from '../src/variants.mjs';
const base = YAML.parse(readFileSync('data/resume.yml', 'utf8'));
test('partial nested patch preserves siblings and never mutates source', () => {
  const copy = structuredClone(base);
  const changed = mergeOverride(base, { projects: { patch: { mochi: { summary: 'new' } } } });
  assert.equal(changed.projects.find(p => p.slug === 'mochi').summary, 'new');
  changed.projects.find(p => p.slug === 'mochi').summary = base.projects.find(p => p.slug === 'mochi').summary;
  assert.deepEqual(changed, base);
  assert.deepEqual(base, copy);
});
test('partial order preserves every omitted item; append can be prioritized', () => {
  const items = ['first', 'second', 'third'];
  assert.deepEqual(mergeOverride(items, { order: ['third'] }), ['third', 'first', 'second']);
  assert.deepEqual(mergeOverride(items, { append: ['new'], order: ['new'], patch: { second: 'edited' } }), ['new', 'first', 'edited', 'third']);
});
test('source array reordering does not change the patch target', () => {
  const reordered = structuredClone(base); reordered.projects.reverse();
  const changed = mergeOverride(reordered, { projects: { patch: { slink: { summary: 'Slink changed' } } } });
  assert.equal(changed.projects.find(p => p.slug === 'slink').summary, 'Slink changed');
});
test('errors reject deletion, unknown IDs, duplicate IDs, index edits and typos', () => {
  for (const patch of [[], null, { order: ['missing'] }, { order: ['first','first'] }, { patch: { 0: 'oops' } }, { append: ['first'] }, { replace: [] }, { patch: { first: '' } }]) {
    assert.throws(() => mergeOverride(['first','second'], patch));
  }
  assert.throws(() => mergeOverride(base, { typo: true }));
  assert.throws(() => mergeOverride(['x'], { order: null }));
  assert.throws(() => mergeOverride([{slug:'x'}], { append: [{slug:'../../dist'}] }));
  assert.throws(() => mergeOverride([{ slug: 'x' }], { patch: { x: { slug: 'y' } } }));
});
test('variant CLI rejects traversal and extra/invalid arguments', () => {
  assert.equal(variantArgument([]), null);
  assert.equal(variantArgument(['--variant','example']), 'example');
  for (const args of [['--variant','../dist'],['--variant','/tmp/a'],['--variant'],['--variant','a','--bad'],['--unknown','x']]) assert.throws(() => variantArgument(args));
});
test('generic build is still dist-only with all details and assets', () => {
  execFileSync(process.execPath, ['src/build.mjs']);
  const html = readFileSync('dist/index.html','utf8');
  for (const p of base.projects) {
    assert.ok(html.includes(p.title));
    assert.ok(existsSync(`dist/projects/${p.slug}/index.html`));
  }
  for (const p of base.experience.flatMap(e=>e.projects)) assert.ok(existsSync(`dist/work/${p.slug}/index.html`));
  assert.ok(existsSync('dist/assets/photo.jpg'));
  assert.equal(loadResume(process.cwd(),null).out, `${process.cwd()}/dist`);
});
test('repository contains no tracked application data or output', () => {
  execFileSync(process.execPath,['src/check-public.mjs']);
});
