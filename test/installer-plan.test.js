'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const os = require('os');
const test = require('node:test');
const { compileFunction } = require('vm');
const { checkCoverage, calibrationCoverage } = require('./helpers/installer-isolation');

const source = fs.readFileSync(path.join(__dirname, '../cli/install.js'), 'utf8');
checkCoverage(source, calibrationCoverage());
assert.match(source, /\nmain\(\);\s*$/);
const load = compileFunction(source.replace(/^#!.*\n/, '').replace(/\nmain\(\);\s*$/,
  '\nreturn args => buildInstallPlan(validateArguments(parseInstallArgs(args)), root, cwd);'),
['require', 'root', 'cwd']);

function fixture(t) {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'plan-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'package');
  const cwd = path.join(base, 'project');
  const home = path.join(base, 'home');
  const file = name => path.join(root, name);
  const mkdir = name => fs.mkdirSync(file(name), { recursive: true });
  const put = name => {
    mkdir(path.dirname(name));
    fs.writeFileSync(file(name), '不得讀取的測試正文');
  };
  const skill = id => put('skills/' + id + '/SKILL.md');
  mkdir('');
  let events;
  const verified = new Set();
  const observed = new Proxy({}, {
    get(_, op) {
      return (name, ...args) => {
        const relative = path.relative(root, name);
        assert(!relative.startsWith('..'));
        assert(['lstatSync', 'readlinkSync', 'readdirSync'].includes(op), op);
        if (op === 'readdirSync') {
          assert(verified.has(name), '未核界就列舉 ' + relative);
          assert(!events.dirs.includes(relative), '目錄重掃 ' + relative);
          events.dirs.push(relative);
        } else events.metadata++;
        const value = fs[op](name, ...args);
        if (op === 'lstatSync' && value.isDirectory()) verified.add(name);
        return value;
      };
    },
  });
  const plan = load(name => {
    if (name === 'fs') return observed;
    if (name === 'os') return { homedir: () => home };
    assert.equal(name, 'path');
    return path;
  }, root, cwd);
  function run(...args) {
    verified.clear();
    events = { dirs: [], metadata: 0 };
    try {
      return plan(args);
    } finally {
      console.log(JSON.stringify({ args, ...events }));
      assert(!fs.existsSync(cwd) && !fs.existsSync(home));
    }
  }
  return { file, put, mkdir, skill, run, cwd, home, counts: () => events };
}

test('單次探索與選取，保留空目錄、巢狀資源及預覽同一布局', t => {
  const { run, skill, put, mkdir, counts, cwd } = fixture(t);
  skill('tools/grpc');
  skill('other');
  put('skills/other/private/x');
  put('skills/tools/grpc/data/SKILL.md');
  mkdir('skills/tools/grpc/data/empty');
  const args = ['--codex', '--skills', 'grpc,tools/grpc'];
  const plan = run(...args);
  assert.deepEqual(plan.ids, ['tools/grpc']);
  assert.equal(plan.actions.length, 1);
  const action = plan.actions[0];
  assert.equal(action.dest, path.join(cwd, '.codex/skills/tools/grpc'));
  assert.deepEqual(action.entries.map(e => e.relative).sort(),
    ['SKILL.md', 'data', 'data/SKILL.md', 'data/empty']);
  assert.equal(action.entries.find(e => e.relative === 'data/empty').type, 'directory');
  // 僅列出未選技能的直屬項以核對標記，不得進入 private。
  assert.deepEqual(counts().dirs.slice().sort(), ['skills', 'skills/other', 'skills/tools',
    'skills/tools/grpc', 'skills/tools/grpc/data', 'skills/tools/grpc/data/empty']);
  const preview = run(...args, '--dry-run');
  assert(preview.dryRun && preview.intent.writeBlocked);
  assert.deepEqual(preview.actions, plan.actions);
  assert(!('content' in action));
});

test('舊名稱、完整 ID 及單層技能依序去重，三種扁平布局及全域位置', t => {
  const { run, skill, home } = fixture(t);
  const ids = ['infrastructure/aws/eks-ami', 'infrastructure/kubernetes/debug', 'single'];
  ids.forEach(skill);
  for (const [ide, dir] of [['copilot', '.copilot'], ['kiro', '.kiro'], ['antigravity', '.agent']]) {
    const plan = run('--' + ide, '--global', '--skills', 'aws-eks-ami,k8s-debug,single,' + ids[0]);
    assert.deepEqual(plan.ids, ids);
    assert.deepEqual(plan.actions.map(a => a.dest), ids.map(id => path.join(home, dir, 'skills', id.replace(/\//g, '-'))));
  }
});

test('不可被覆值的錯誤、歧義及扁平衝突在展開之前停止', t => {
  const { run, skill, counts, put } = fixture(t);
  ['a/api', 'b/api', 'alpha-beta/c', 'alpha/beta-c'].forEach(skill);
  put('skills/a/api/resources/file');
  for (const name of ['unknown', 'api']) {
    const plan = run('--codex', '--skills', name, '--skills', 'a/api');
    assert.equal(plan.intent.kind, 'error');
    assert.equal(plan.intent.error.index, 1);
    assert.equal(plan.actions.length, 0);
    if (name === 'api') assert.match(plan.intent.error.reason, /a\/api, b\/api/);
    assert(!counts().dirs.includes('skills/a/api/resources'));
  }
  assert.throws(() => run('--kiro', '--rules', '--skills', 'alpha-beta/c,alpha/beta-c'), /衝突/);
});

test('查詢只探分類與標記，明點不支援或無效輸入不探索', t => {
  const { run, skill, counts, put } = fixture(t);
  skill('a/one');
  skill('two');
  put('skills/two/resources/file');
  const query = run('--skills', 'list', '--skills', 'bad');
  assert.deepEqual(query.ids, ['a/one', 'two']);
  assert.deepEqual(query.actions, []);
  assert.deepEqual(counts().dirs.slice().sort(), ['skills', 'skills/a', 'skills/a/one', 'skills/two']);
  for (const args of [['--skills', 'list', '-h'], ['--lang', 'list'], ['--cursor', '--skills', 'bad'], ['--codex', '--mode']]) {
    assert.deepEqual(run(...args).actions, []);
    assert.deepEqual(counts(), { metadata: 0, dirs: [] });
  }
});

test('主要來源缺失禁止使用 cli 下備援，越界、斷鏈與空庫拒絕', t => {
  const { run, file, put, mkdir, counts } = fixture(t);
  put('cli/skills/example/SKILL.md');
  assert.throws(() => run('--codex', '--skills'), /缺少/);
  mkdir('skills');
  assert.throws(() => run('--skills', 'list'), /標記/);
  fs.symlinkSync('../cli/skills', file('skills/alias'), 'dir');
  assert.throws(() => run('--skills', 'list'), /越界/);
  assert.deepEqual(counts().dirs, ['skills']);
  fs.renameSync(file('skills'), file('old'));
  fs.symlinkSync('missing', file('skills'), 'dir');
  assert.throws(() => run('--codex', '--skills'), /重新導向/);
  assert.deepEqual(counts().dirs, []);
});

test('已選附件與技能標記須先核界，未選附件完全不展開', t => {
  const { run, file, skill, mkdir } = fixture(t);
  skill('ok');
  skill('unsafe');
  fs.symlinkSync('../../outside', file('skills/unsafe/data'), 'dir');
  assert.deepEqual(run('--codex', '--skills', 'ok').ids, ['ok']);
  assert.throws(() => run('--codex', '--skills', 'unsafe'), /越界/);
  mkdir('skills/malformed');
  fs.symlinkSync('../../outside', file('skills/malformed/SKILL.md'), 'file');
  assert.throws(() => run('--skills', 'list'), /越界/);
});

test('規則僅保存轉換來源，無技能或 Hook 庫亦可建計畫', t => {
  const { run, put, cwd, counts } = fixture(t);
  const args = ['--codex', '--rules', '--lang', 'go', '--mode', 'extended', '--extras', 'commit,pr'];
  for (const file of ['global', 'go-core-extended', 'pull-request', 'commit-message']) put('source/' + file + '.md');
  assert.throws(() => run(...args), /缺少/);
  put('source/kiro-specs.md');
  const { actions } = run(...args);
  assert(actions.every(a => a.type === 'write' && a.id && !('content' in a)));
  assert.equal(actions[0].dest, path.join(cwd, 'AGENTS.md'));
  assert.deepEqual(actions.map(a => path.basename(a.dest)), ['AGENTS.md', 'go.md', 'commit-message.md', 'pull-request.md', 'specs.md']);
  assert.match(actions[1].glob, /go\.mod/);
  assert.equal(counts().dirs.length, 0);
});

test('六工具兩層的預設與全部共用選取，限定來源與目的根', t => {
  const { run, skill, put, cwd, home } = fixture(t);
  skill('one');
  for (const name of ['global', 'go-core-minimal', 'go-core-extended', 'kiro-specs']) put('source/' + name + '.md');
  for (const ide of ['copilot', 'cursor', 'claude', 'codex', 'kiro', 'antigravity']) {
    for (const global of [false, true]) {
      const args = ['--' + ide, '--lang', 'go', ...(global ? ['--global'] : [])];
      const plan = run(...args);
      assert.deepEqual(plan.actions, run(...args, '--all').actions);
      assert.equal(plan.ide, ide);
      assert.equal(plan.targetRoot, global ? home : cwd);
      assert(plan.actions.every(a => a.dest.startsWith(plan.targetRoot + path.sep)));
      assert.equal(plan.ids.length, ['cursor', 'claude'].includes(ide) ? 0 : 1);
      assert.equal(!!plan.roots.hooks, false);
      assert.equal(plan.actions.filter(a => a.type === 'write').length, ['codex', 'kiro'].includes(ide) ? 3 : 2);
    }
  }
});

test('必要來源缺失指出相對位置，無選取外的備援或正文存取', t => {
  const { run, put, counts } = fixture(t);
  assert.throws(() => run('--skills', 'list'), /skills：缺少/);
  put('source/global.md');
  put('cli/source/go-core-minimal.md');
  assert.throws(() => run('--codex', '--rules', '--lang', 'go'), /source\/go-core-minimal.md：缺少/);
  assert.equal(counts().dirs.length, 0);
});

test('僅逐字相符的 SKILL.md 可界定根，清單與安裝一致', t => {
  const { put, skill, run } = fixture(t);
  put('skills/category/skill.md');
  put('skills/mixed/Skill.md');
  skill('category/real');
  skill('ok');
  const ids = ['category/real', 'ok'];
  assert.deepEqual(run('--skills', 'list').ids, ids);
  assert.deepEqual(run('--codex', '--skills').ids, ids);
  assert.deepEqual(run('--codex', '--skills', 'real').ids, ['category/real']);
  assert.equal(run('--codex', '--skills', 'mixed').intent.kind, 'error');
});

test('界內連結與原目錄共用列舉，兩種順序都保留各自相對布局', t => {
  const { skill, file, put, mkdir, run, counts } = fixture(t);
  skill('tool');
  put('skills/tool/data/nested/item');
  mkdir('skills/tool/data/empty');
  for (const alias of ['aaa', 'zzz']) fs.symlinkSync('data', file('skills/tool/' + alias), 'dir');
  const plan = run('--codex', '--skills', 'tool');
  const entries = plan.actions[0].entries;
  for (const prefix of ['aaa', 'data', 'zzz']) {
    const subtree = entries.filter(e => e.relative.startsWith(prefix + '/'));
    assert.deepEqual(subtree.map(e => e.relative.slice(prefix.length)).sort(), ['/empty', '/nested', '/nested/item']);
    assert.equal(subtree.find(e => e.relative.endsWith('/empty')).type, 'directory');
  }
  assert.equal(new Set(entries.filter(e => e.relative.endsWith('/item')).map(e => e.id)).size, 1);
  assert.equal(counts().dirs.length, 5);
});

test('跨技能共用資源仍須拒絕循環及越界，快取不能跨計畫', t => {
  const { skill, file, put, run, counts } = fixture(t);
  skill('one');
  skill('two');
  put('skills/one/assets/item');
  fs.symlinkSync('../one/assets', file('skills/two/link'), 'dir');
  const plan = run('--codex', '--skills', 'one,two');
  assert(plan.actions[1].entries.some(e => e.relative === 'link/item'));
  assert.equal(counts().dirs.filter(d => d.endsWith('/assets')).length, 1);
  fs.symlinkSync('.', file('skills/one/assets/cycle'), 'dir');
  assert.throws(() => run('--codex', '--skills', 'two'), /循環/);
  fs.unlinkSync(file('skills/one/assets/cycle'));
  fs.symlinkSync('../../../outside', file('skills/one/assets/escape'), 'dir');
  assert.throws(() => run('--codex', '--skills', 'one,two'), /越界/);
});
