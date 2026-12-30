'use strict';

const assert = require('assert').strict;
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const { compileFunction } = require('vm');
const { checkCoverage, calibrationCoverage } = require('./helpers/installer-isolation');

const source = fs.readFileSync(path.join(__dirname, '../cli/install.js'), 'utf8');
checkCoverage(source, calibrationCoverage());
assert.match(source, /\nmain\(\);\s*$/);
const load = compileFunction(source.replace(/^#!.*\n/, '').replace(/\nmain\(\);\s*$/,
  '\nreturn { inspectBoundary, pathsOverlap };'), ['require']);

function fixture(t, inject) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'boundary-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name);
  for (const name of ['skills/tool', 'hooks', 'source', 'skills-other', 'dest']) {
    fs.mkdirSync(file(name), { recursive: true });
  }
  fs.writeFileSync(file('skills/tool/SKILL.md'), 'fixture');
  const events = [];
  // 在被測函式外記錄嘗試，連失敗的開檔、列舉及寫入也要讓測試失敗。
  const observed = new Proxy({}, {
    get(_, op) {
      return (name, ...args) => {
        events.push([op, path.relative(root, name)]);
        assert(['lstatSync', 'readlinkSync'].includes(op));
        const value = fs[op](name, ...args);
        return inject ? inject(op, name, value) : value;
      };
    },
  });
  t.after(() => {
    assert(events.every(([op]) => ['lstatSync', 'readlinkSync'].includes(op)));
    console.log(JSON.stringify(events));
  });
  const api = load(name => {
    if (name === 'fs') return observed;
    if (name === 'os') return { homedir: () => root };
    assert.equal(name, 'path');
    return path;
  });
  const src = (name, type = 'file') => api.inspectBoundary(root, name.split('/')[0], name, type);
  const dest = (name, type = 'file', scope = 'dest') => api.inspectBoundary(root, scope, name, type, 'destination');
  const entry = name => api.inspectBoundary(root, 'AGENTS.md', name, 'file', 'entry');
  return { file, events, src, dest, entry, inspect: api.inspectBoundary, overlap: api.pathsOverlap };
}

test('來源逐段核界，無列舉、正文或重複查詢', t => {
  const { src, events } = fixture(t);
  const item = src('skills/tool/SKILL.md');
  assert.deepEqual(events.map(e => e[1]), ['', 'skills', 'skills/tool', 'skills/tool/SKILL.md']);
  assert.equal(item.nodes.length, 4);
  assert(item.id && item.nodes.every(n => n.device === item.device));
  assert(src('skills/tool', 'directory').exists);
  for (const name of ['skills/tool/missing', 'source/missing', 'hooks/missing', 'skills/tool/SKILL.md/a',
    'skills/../hooks', 'skills//x', 'skills/./x', 'skills/a\\b', 'skills/C:x', 'other/x', '/skills']) {
    assert.throws(() => src(name));
  }
  assert.throws(() => src('skills/tool'), /類型/);
});

test('目的精確入口、缺失尾段、阻塞祖先與來源雙向重疊', t => {
  const { src, dest, events, overlap, file } = fixture(t);
  const missing = dest('dest/new/sub/item');
  assert(!missing.exists);
  assert.equal(missing.parent.file, file('dest'));
  assert.equal(events.length, 3);
  assert(!fs.existsSync(file('dest/new')));
  assert(!dest('AGENTS.md', 'file', 'AGENTS.md').exists);
  assert.throws(() => dest('AGENTS.md.bak', 'file', 'AGENTS.md'));
  assert.throws(() => dest('dest-other/file'));
  assert.throws(() => dest('skills/tool/SKILL.md/x', 'file', 'skills'), /祖先/);
  const tree = src('skills/tool', 'directory');
  const child = dest('skills/tool/new', 'file', 'skills');
  assert(overlap(tree, child) && overlap(child, tree));
  assert(overlap(missing, dest('dest/new')));
  assert(!overlap(missing, dest('dest/newer')));
  assert(!overlap(tree, missing));
});

test('界內相對與絕對連結保留實體身分，別名重疊', t => {
  const { src, dest, file, overlap } = fixture(t);
  fs.symlinkSync('tool', file('skills/alias'), 'dir');
  fs.symlinkSync(file('skills/alias/SKILL.md'), file('skills/entry'), 'file');
  const entry = src('skills/entry');
  assert.equal(entry.file, file('skills/tool/SKILL.md'));
  assert(overlap(entry, src('skills/tool/SKILL.md')));
  assert(overlap(dest('skills/alias/new', 'file', 'skills'), dest('skills/tool/new', 'file', 'skills')));
  assert.equal(entry.nodes.filter(n => n.kind === 'link').length, 2);
});

test('斷鏈、循環、跨根及越界再入一律拒絕，區外零呼叫', t => {
  const { src, dest, file, events } = fixture(t);
  for (const [name, target] of [['escape', '../skills-other'], ['return', '../skills/tool'],
    ['absolute', file('skills-other')], ['broken', 'missing'], ['a', 'b'], ['b', 'a'],
    ['tool/back', '..'], ['loop', '.']]) {
    fs.symlinkSync(target, file('skills/' + name), 'dir');
    assert.throws(() => src('skills/' + name, 'directory'));
    assert.throws(() => dest('skills/' + name + '/new', 'file', 'skills'));
  }
  fs.symlinkSync('../skills/tool', file('source/cross'), 'dir');
  assert.throws(() => src('source/cross', 'directory'), /越界/);
  fs.symlinkSync('skills', file('redirect'), 'dir');
  assert.throws(() => dest('redirect/x', 'file', 'redirect'), /重新導向/);
  assert(!events.some(([, name]) => name.startsWith('skills-other') || name === 'skills/tool/SKILL.md'));
});

test('多重硬連結與特殊檔案不可開啟', t => {
  const { src, dest, file } = fixture(t);
  fs.linkSync(file('skills/tool/SKILL.md'), file('dest/shared'));
  assert.throws(() => src('skills/tool/SKILL.md'), /多重/);
  assert.throws(() => dest('dest/shared'), /多重/);
  if (process.platform !== 'win32') {
    execFileSync('/usr/bin/mkfifo', [file('skills/pipe')]);
    assert.throws(() => src('skills/pipe'), /特殊/);
  }
});

test('現存大小寫與 Unicode 依本卷身分，未建立名稱依可信能力', t => {
  const { dest, file, overlap } = fixture(t);
  for (const [a, b, capability] of [['Name', 'name', 'caseSensitive'], ['é', 'e\u0301', 'normalizationSensitive']]) {
    const left = dest('dest/' + a);
    const right = dest('dest/' + b);
    assert(overlap(left, right));
    assert(overlap(left, right, { [capability]: false }));
    assert(!overlap(left, right, { [capability]: true }));
    fs.writeFileSync(file('dest/' + a), 'first');
    const alias = fs.existsSync(file('dest/' + b));
    if (!alias) fs.writeFileSync(file('dest/' + b), 'second', { flag: 'wx' });
    console.log(capability, !alias);
    assert.equal(overlap(dest('dest/' + a), dest('dest/' + b)), alias);
  }
});

test('跨卷、未知身分及非 ENOENT 錯誤不可降為缺失', t => {
  for (const fault of ['device', 'inode', 'access']) {
    const { dest } = fixture(t, (op, name, value) => {
      if (path.basename(name) === 'dest') {
        if (fault === 'access') throw Object.assign(new Error('private'), { code: 'EACCES' });
        if (fault === 'device') value.dev++;
        if (fault === 'inode') value.ino = 0n;
      }
      return value;
    });
    assert.throws(() => dest('dest/new'), /跨卷|身分/);
  }
});

test('祖先被替換後重新核對可區分新身分', t => {
  const { file, dest } = fixture(t);
  const before = dest('dest/new');
  fs.renameSync(file('dest'), file('old'));
  fs.mkdirSync(file('dest'));
  assert.notEqual(dest('dest/new').parent.id, before.parent.id);
});

test('精確入口不容許子項或改指其他檔案', t => {
  const { entry, file } = fixture(t);
  assert(!entry('AGENTS.md').exists);
  assert.throws(() => entry('AGENTS.md/nested'), /範圍/);
  fs.symlinkSync('skills/tool/SKILL.md', file('AGENTS.md'), 'file');
  assert.throws(() => entry('AGENTS.md'), /重新導向/);
});

test('逐跳上限與絕對路徑越界再入', t => {
  const { src, file } = fixture(t);
  for (let i = 0; i <= 40; i++) {
    fs.symlinkSync(i === 40 ? 'tool' : 'hop' + (i + 1), file('skills/hop' + i), 'dir');
  }
  assert.throws(() => src('skills/hop0', 'directory'), /上限/);
  fs.symlinkSync(file('skills') + path.sep + ['..', 'skills', 'tool'].join(path.sep),
    file('skills/again'), 'dir');
  assert.throws(() => src('skills/again', 'directory'), /越界/);
});

test('不同錨點仍須檢出外層包含內層，近似前綴不重疊', t => {
  const { src, inspect, file, overlap } = fixture(t);
  const outer = src('skills', 'directory');
  fs.mkdirSync(file('skills/tool/sub'));
  const inner = inspect(file('skills/tool'), 'sub', 'sub', 'directory', 'destination');
  const sibling = inspect(file('skills/tool'), 'SKILL.md', 'SKILL.md', 'file', 'entry');
  assert.deepEqual([overlap(outer, inner), overlap(inner, outer)], [true, true]);
  assert.deepEqual([overlap(outer, sibling), overlap(sibling, outer)], [true, true]);
  fs.mkdirSync(file('skills-other/tool'));
  const other = inspect(file('skills-other'), 'tool', 'tool', 'directory', 'destination');
  assert.deepEqual([overlap(outer, other), overlap(other, outer)], [false, false]);
});

test('連結經過 a/../b 保留核對紀錄，只與最終 b 重疊', t => {
  const { file, src, dest, overlap } = fixture(t);
  for (const name of ['a', 'b']) fs.mkdirSync(file('skills/' + name));
  fs.symlinkSync('a/../b', file('skills/via'), 'dir');
  const via = src('skills/via', 'directory');
  const a = src('skills/a', 'directory');
  const b = src('skills/b', 'directory');
  assert(via.nodes.some(node => node.id === a.id));
  assert.deepEqual([overlap(via, a), overlap(a, via)], [false, false]);
  assert.deepEqual([overlap(via, b), overlap(b, via)], [true, true]);
  const child = dest('skills/via/new', 'file', 'skills');
  assert.deepEqual([overlap(child, a), overlap(a, child)], [false, false]);
  assert.deepEqual([overlap(child, b), overlap(b, child)], [true, true]);
});
