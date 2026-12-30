'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { compileFunction } = require('vm');
const { checkCoverage, calibrationCoverage } = require('./helpers/installer-isolation');

const source = fs.readFileSync(path.join(__dirname, '../cli/install.js'), 'utf8');

// 保持既有 CLI 入口不變，測試僅載入定義且不提供檔案系統。
assert.match(source, /\nmain\(\);\s*$/);
const load = compileFunction(source.replace(/^#!.*\n/, '').replace(/\nmain\(\);\s*$/,
  '\nreturn { parseInstallArgs, validateArguments, resolveInstallIntent };'), ['require']);
let accesses = 0;
const api = load(name => {
  if (name === 'os') return { homedir: () => '/fixture' };
  if (name === 'path') return path;
  assert.equal(name, 'fs');
  return new Proxy({}, { get() { accesses++; assert.fail('不得存取檔案'); } });
});
const catalog = ['engineering/sdd-skill', 'infrastructure/aws/eks-ami', 'a/api', 'b/api']
  .map(id => ({ id, name: id.split('/').pop() }));
function resolve(args, skills = catalog) {
  return api.resolveInstallIntent(api.validateArguments(api.parseInstallArgs(args)), skills);
}
const codex = (...args) => resolve(['--codex', ...args]);

test('新增檔案入口、未校準與別名都需重審', () => {
  const covered = calibrationCoverage();
  checkCoverage(source, covered);
  for (const extra of ['fs.renameSync(a,b)', 'fs.promises.writeFile(a,b)', 'const x=fs',
    'fs["writeFileSync"](a,b)', "require('node:fs')", "require('child_process')"]) {
    assert.throws(() => checkCoverage(source + '\n' + extra, covered));
  }
  covered.delete('mkdirSync');
  assert.throws(() => checkCoverage(source, covered));
});

test('十一種意圖、規則修飾、技能子集與明點警告', () => {
  const cases = [
    ['', 'rs', 0], ['--lang go', 'rs', 0], ['--mode extended', 'rs', 0],
    ['--extras commit,pr', 'rs', 0], ['--rules --extras commit', 'r', 0],
    ['--skills sdd-skill --extras commit', 's', 0], ['--all --skills sdd-skill', 'rs', 0],
    ['--skills sdd-skill --skills', 's', 0], ['--hooks', '', 1],
    ['--rules --skills --hooks', 'rs', 1], ['--all --hooks', 'rs', 1],
  ];
  for (const [line, expected, warnings] of cases) {
    const args = line ? line.split(' ') : [];
    const result = codex(...args);
    if (line.includes("--hooks")) { assert.equal(result.code, 1); continue; }
    assert.equal(result.code, 0);
    assert.equal(result.components.map(c => c[0]).join(''), expected);
    assert.equal(result.mode, line.includes('extended') ? 'extended' : 'minimal');
    assert.equal(result.warnings.length, warnings);
    assert.equal(result.writeBlocked, !expected);
    if (expected.includes('s')) assert.deepEqual(result.sources.skills.ids,
      line.includes('sdd-skill') ? ['engineering/sdd-skill'] : null);
    if (expected.includes('r')) {
      assert.equal(result.sources.rules.includes('commit-message.md'), line.includes('commit'));
      assert.equal(result.sources.rules.includes('pull-request.md'), line.includes('pr'));
    }
    assert.deepEqual(codex(...args, '--dry-run').sources, result.sources);
  }
  assert.deepEqual(codex('--lang', 'go').sources.rules, ['global.md', 'go-core-minimal.md', 'kiro-specs.md']);
});

test('六工具兩層能力及必要來源，僅明點不支援才警告', () => {
  for (const [tool, skills, hooks, minimal] of [
    ['copilot', true, false, true], ['cursor', false, false, false],
    ['claude', false, true, true], ['codex', true, false, true],
    ['kiro', true, true, false], ['antigravity', true, false, false],
  ]) {
    for (const global of [false, true]) {
      const args = ['--' + tool, ...(global ? ['--global'] : [])];
      const r = resolve(args);
      assert.equal(r.warnings.length, 0);
      assert.equal(r.mode, minimal ? 'minimal' : 'extended');
      assert.deepEqual(r.sources, resolve([...args, '--all']).sources);
      assert.equal(r.sources.rules.includes('kiro-specs.md'), ['kiro', 'codex'].includes(tool));
      for (const [key, allowed] of [['rules', true], ['skills', skills]]) {
        assert.equal(!!r.sources[key], allowed);
        const only = resolve([...args, '--' + key, '--' + key]);
        assert.equal(only.kind, allowed ? 'install' : 'empty');
        assert.deepEqual(Object.keys(only.sources), allowed ? [key] : []);
        assert.equal(only.warnings.length, allowed ? 0 : 1);
      }
    }
  }
  assert.equal(resolve(['--global', '--hooks']).code, 1);
});

test('別名、原始位置、重複與覆值', () => {
  const r = resolve(['--vscode', '--copilot', '--rules', '--rules', '--lang', 'rust', '--lang', 'go, go']);
  assert.equal(r.warnings.length, 0);
  assert.equal(r.ide, 'copilot');
  assert.deepEqual(r.input.tokens.map(t => t.index), [0, 1, 2, 3, 4, 6]);
  assert.equal(r.input.tokens[0].flag, '--vscode');
  assert.deepEqual(r.sources.rules, ['global.md', 'go-core-minimal.md']);
  const conflict = codex('--cursor', '--claude', '--mode', 'extended', '--mode', 'minimal');
  assert.equal(conflict.ide, 'claude');
  assert.equal(conflict.mode, 'minimal');
  assert.deepEqual(conflict.warnings.map(w => w.channel), ['stderr']);
  assert.deepEqual(codex('--extras', 'pr', '--extras', 'commit').input.values.extras, ['commit']);
});

test('錯誤優先，逐次驗值，不能以後值或查詢掩蓋', () => {
  for (const flag of ['--lang', '--mode', '--extras']) {
    for (const tail of [[], ['--rules'], ['--dry-run'], ['-h']]) {
      const r = codex(flag, ...tail);
      assert.equal(r.code, 1);
      assert.equal(r.error.reason, flag + ' 缺值');
    }
  }
  for (const args of [['--skill', 'foo'], ['--unknown'], ['foo'], ['--lang', 'go,invalid'],
    ['--mode', 'minimal,extended'], ['--lang', 'bad', '--lang', 'go'], ['--mode', 'bad', '-h'],
    ['--extras', 'pr,bad'], ['--skills', '', '--lang', 'list'], ['--skills', 'list,id'],
    ['--lang', 'constructor'], ['--lang', '__proto__'], ['--extras', 'toString'],
    ...['--lang', '--mode', '--extras', '--skills'].flatMap(flag =>
      ['', '  ', ',go', 'go,', 'go,,go'].map(v => [flag, v]))]) {
    const r = codex(...args);
    assert.equal(r.error.index, 1);
    assert.equal(r.code, 1);
    assert(r.writeBlocked);
    assert.equal(r.error.channel, 'stderr');
  }
});

test('合法查詢不可覆消，不需 IDE 或安裝技能清單', () => {
  const unavailable = new Proxy([], { get() { assert.fail('不應查庫'); } });
  for (const [line, query] of [['--skills -h', 'help'], ['--lang list --lang go', 'lang'],
    ['--skills list --skills id', 'skills'], ['--skills list --lang list', 'lang'],
    ['--lang list --skills list --help', 'help']]) {
    const r = resolve(line.split(' '), unavailable);
    assert.equal(r.kind, 'query');
    assert.equal(r.query, query);
    assert.equal(r.writeBlocked, true);
    assert.deepEqual(r.sources, query === 'skills' ? { skills: { markersOnly: true } } : {});
  }
  assert.equal(resolve(['--cursor', '--skills', 'unknown'], unavailable).kind, 'empty');
  assert.equal(resolve(['--cursor', '--skills', ' '], unavailable).code, 1);
});

test('完整、舊名、短名與歧義，未驗子集不可寫', () => {
  for (const bad of ['.', '..', 'a/../b', '/root', 'a//b', 'a/', 'c:/a', 'a\\b', 'a\0b', 'x\n']) {
    assert.equal(codex('--skills', bad, '-h').code, 1);
  }
  const r = codex('--skills', 'aws-eks-ami,infrastructure/aws/eks-ami,sdd-skill');
  assert.deepEqual(r.sources.skills.ids, ['infrastructure/aws/eks-ami', 'engineering/sdd-skill']);
  const ambiguous = codex('--skills', 'api');
  assert.equal(ambiguous.error.channel, 'stdout');
  assert.match(ambiguous.error.reason, /a\/api, b\/api/);
  for (const id of ['unknown', 'sdd-skill,unknown']) {
    const missing = codex('--skills', id, '--skills', 'sdd-skill');
    assert.equal(missing.error.index, 1);
    assert.match(missing.error.reason, /--skills list/);
  }
  assert.equal(resolve(['--codex', '--skills', 'id'], null).writeBlocked, true);
  const broken = { find() { throw new Error('/private/sensitive'); } };
  const failure = resolve(['--codex', '--skills', 'id'], broken);
  assert.equal(failure.error.channel, 'stderr');
  assert.doesNotMatch(failure.error.reason, /sensitive/);
  assert.equal(codex('--skills', 'sdd-skill', '--skills', 'aws-eks-ami').sources.skills.ids[0],
    'infrastructure/aws/eks-ami');
});

test('各詞元邊界插入預覽，錯誤與查詢不進安裝，替身寫入為零', () => {
  let installs = 0;
  let writes = 0;
  function dispatch(result) {
    if (result.kind !== 'install') return;
    installs++;
    if (!result.writeBlocked) writes++;
  }
  for (const args of [['--codex', '--lang'], ['--codex', '--skills', 'unknown'], ['-h'], ['--skills', 'list']]) {
    dispatch(resolve(args));
  }
  assert.equal(installs, 0);
  for (const scope of [[], ['--global']]) {
    for (const flag of ['--lang', '--mode', '--extras']) {
      for (const tail of [[flag, '--dry-run'], ['--dry-run', flag]]) {
        const result = codex(...scope, ...tail);
        assert.equal(result.kind, 'error');
        assert(result.dryRun && result.writeBlocked);
      }
    }
  }
  for (const scope of [[], ['--global']]) {
    const args = ['--codex', ...scope, '--lang', 'go', '--mode', 'minimal', '--extras', 'pr', '--skills', 'sdd-skill'];
    for (let i = 0; i <= args.length; i++) {
      const r = resolve([...args.slice(0, i), '--dry-run', ...args.slice(i)]);
      assert(r.dryRun && r.writeBlocked);
      assert.throws(() => { r.writeBlocked = false; }, TypeError);
      assert.throws(() => { r.input.dryRun = false; }, TypeError);
      dispatch(r);
    }
  }
  assert(installs > 0);
  assert.equal(writes, 0);
  assert.equal(accesses, 0);
  dispatch(codex('--rules'));
  assert.equal(writes, 1);
});

test('先拒絕原始控制字元，再處理空白、清單及查詢優先序', () => {
  for (const [flag, value] of [['--lang', 'list'], ['--skills', 'list'], ['--lang', 'go'],
    ['--skills', 'sdd-skill'], ['--mode', 'minimal'], ['--extras', 'commit,pr']]) {
    for (const control of ['\t', '\n', '\r', '\0', '\x1f', '\x7f', '\x85']) {
      for (const raw of [control + value, value + control]) {
        const r = codex(flag, raw, '--help', '--dry-run');
        assert.equal(r.kind, 'error');
        assert.equal(r.error.index, 1);
        assert.equal(r.error.channel, 'stderr');
        assert(r.dryRun && r.writeBlocked);
        assert(!r.error.reason.includes(control));
      }
    }
  }
  assert.equal(codex('--extras', 'commit,\tpr').code, 1);
  assert.equal(codex('--skills', 'list\n').code, 1);
  assert.equal(resolve(['--skills', ' list ']).query, 'skills');
  assert.equal(resolve(['--skills', 'list', '--lang', ' list ']).query, 'lang');
  assert.equal(codex('--mode', ' minimal ', '--extras', ' commit, pr ').kind, 'install');
});
