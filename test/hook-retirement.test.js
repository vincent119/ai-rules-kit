const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-retirement-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(cwd, script, ...args) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd, encoding: 'utf8', env: { HOME: cwd, USERPROFILE: cwd, PATH: process.env.PATH },
  });
}

test('移除旗標優先於查詢、取值與預設安裝', t => {
  const cwd = fixture(t);
  const cli = path.join(root, 'cli/install.js');
  for (const flags of [[], ['--help'], ['--all'], ['--dry-run'], ['--lang'], ['--skills', 'list']]) {
    const result = run(cwd, cli, '--claude', ...flags, '--hooks');
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^--hooks 已移除。.*遷移.*\n$/);
    assert.deepEqual(fs.readdirSync(cwd), []);
  }
});

test('Claude 與 Kiro 全裝保留舊設定及腳本，不新增維護資源', t => {
  for (const ide of ['claude', 'kiro']) {
    const cwd = fixture(t);
    const base = path.join(cwd, '.' + ide);
    const scripts = path.join(base, 'hooks/update-readme/script');
    fs.mkdirSync(scripts, { recursive: true });
    const script = path.join(scripts, 'update-readme.js');
    const settings = path.join(base, 'settings.json');
    fs.writeFileSync(script, '自訂腳本');
    fs.writeFileSync(settings, '既有設定');
    const result = run(cwd, path.join(root, 'cli/install.js'), '--' + ide, '--all');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(script, 'utf8'), '自訂腳本');
    assert.equal(fs.readFileSync(settings, 'utf8'), '既有設定');
    assert.deepEqual(fs.readdirSync(path.join(base, 'hooks')), ['update-readme']);
    assert.equal(fs.existsSync(path.join(base, 'agents')), false);
  }
});

function maintenance(t) {
  const dir = fixture(t);
  for (const name of ['package.json', 'tools', 'source']) {
    fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
  }
  fs.mkdirSync(path.join(dir, 'skills/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills/demo/SKILL.md'), '---\nname: demo\ndescription: 範例。\n---\n');
  return { dir, file: path.join(dir, 'README.md'), update: () => run(dir, 'tools/update-readme.js') };
}

const tags = ['languages:start', 'languages:end', 'skills:start', 'skills:end']
  .map(name => '<!-- generated:' + name + ' -->');

test('只替換兩個生成區，保留 BOM、換行與相似標題，第二次略過', t => {
  const { file, update } = maintenance(t);
  for (const nl of ['\n', '\r\n']) {
    const prefix = '\uFEFF手寫  ' + nl + tags[0] + nl;
    const middle = [tags[1], '## Engineering Mode', '## Skills 清單', '  ', tags[2], ''].join(nl);
    const end = tags[3] + nl + '## 通用 Wiki 技能  ';
    fs.writeFileSync(file, prefix + '舊表' + nl + middle + '舊清單' + nl + end);
    const result = update();
    assert.equal(result.status, 0, result.stderr);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.startsWith(prefix) && text.includes(middle) && text.endsWith(end));
    assert.match(text, /go-core-minimal/);
    assert.match(text, /範例。/);
    assert.doesNotMatch(text, /舊表|舊清單/);
    const before = fs.statSync(file, { bigint: true });
    assert.equal(update().status, 0);
    assert.equal(fs.statSync(file, { bigint: true }).ctimeNs, before.ctimeNs);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  }
});

test('缺漏、重複、倒置及巢狀標記一律保留原件', t => {
  const { file, update } = maintenance(t);
  const [a, b, c, d] = tags;
  for (const lines of [[a, b, c], [a, b, b, c, d], [b, a, c, d], [a, c, b, d]]) {
    const original = lines.join('\n');
    fs.writeFileSync(file, original);
    assert.equal(update().status, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  }
});

test('Kiro v1.5.0 的 Agent、編輯事件與實際腳本路徑在遷移前後均不由安裝器修改', t => {
  const cwd = fixture(t);
  const script = '.kiro/hooks/update-readme/script/update-readme.js';
  const agent = '.kiro/agents/update-readme.json';
  const ui = '.kiro/hooks/update-readme.kiro.hook';
  const custom = { matcher: 'custom', command: '保留使用者設定' };
  const original = {
    name: 'ai-rules-kit-maintainer',
    description: '合成舊設定',
    hooks: { postToolUse: [
      { matcher: 'fs_write', command: 'node -e "/* ' + script + ' */"', timeout_ms: 15000 },
      custom,
    ] },
  };
  const files = {
    [agent]: JSON.stringify(original),
    [ui]: JSON.stringify({ version: '1.0.0', enabled: true, name: 'update-readme',
      when: { type: 'fileEdited', patterns: ['source/*.md', 'skills/**/SKILL.md'] },
      then: { type: 'runCommand', command: 'node "$PWD/' + script + '"' } }),
    [script]: 'throw new Error("舊腳本不得執行");',
  };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
    fs.writeFileSync(path.join(cwd, name), text);
  }
  const cli = path.join(root, 'cli/install.js');
  for (const flags of [['--hooks'], ['--all', '--dry-run'], [], ['--all']]) {
    const result = run(cwd, cli, '--kiro', ...flags);
    assert.equal(result.status, flags.includes('--hooks') ? 1 : 0, result.stderr);
    for (const [name, text] of Object.entries(files)) {
      assert.equal(fs.readFileSync(path.join(cwd, name), 'utf8'), text);
    }
  }
  // 模擬使用者先移除引用，再自行清理已確認的舊腳本。
  original.hooks.postToolUse = [custom];
  fs.writeFileSync(path.join(cwd, agent), JSON.stringify(original));
  fs.unlinkSync(path.join(cwd, ui));
  fs.unlinkSync(path.join(cwd, script));
  assert.equal(run(cwd, cli, '--kiro', '--all').status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd, agent))), original);
  for (const name of [script, ui]) assert.equal(fs.existsSync(path.join(cwd, name)), false);
});
