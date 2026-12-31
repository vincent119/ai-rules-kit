const assert = require('assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function writeSkill(root, id, extraFiles = {}) {
  const skillDir = path.join(root, 'skills', ...id.split('/'));
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), `---\nname: ${id.replace(/\//g, '-')}\ndescription: 測試用 skill。\n---\n`);
  for (const [relativePath, content] of Object.entries(extraFiles)) {
    const filePath = path.join(skillDir, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
}

function createFixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-rules-kit-'));
  const root = path.join(base, 'package');
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(root, 'source'));
  fs.cpSync(path.join(PROJECT_ROOT, 'cli'), path.join(root, 'cli'), { recursive: true });
  writeSkill(root, 'documentation/readme', { 'references/checklist.md': 'checklist' });
  writeSkill(root, 'programming/go/grpc');
  writeSkill(root, 'infrastructure/api');
  writeSkill(root, 'documentation/api');
  writeSkill(root, 'conflict/alpha-beta');
  writeSkill(root, 'conflict-alpha/beta');
  writeSkill(root, 'sdd-skill');
  return root;
}

function run(root, cwd, args, options = {}) {
  return spawnSync(process.execPath, [path.join(root, 'cli', 'install.js'), ...args], {
    cwd,
    encoding: 'utf8',
    ...options,
  });
}

test('遞迴列出 canonical ID，忽略分類目錄', () => {
  const root = createFixture();
  const result = run(root, root, ['--skills', 'list']);

  assert.strictEqual(result.status, 0, result.stderr);
  assert.match(result.stdout, /programming\/go\/grpc/);
  assert.match(result.stdout, /documentation\/readme/);
  assert.match(result.stdout, /sdd-skill/);
  assert.doesNotMatch(result.stdout, /^  documentation$/m);
});

test('Codex 保留巢狀 skill 目錄', () => {
  const root = createFixture();
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const result = run(root, target, ['--codex', '--skills', 'documentation/readme', '--dry-run']);

  assert.strictEqual(result.status, 0, result.stderr);
  assert.match(result.stdout, /\.codex\/skills\/documentation\/readme/);
});

test('扁平化 Adapter 使用完整 canonical ID', () => {
  const root = createFixture();
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const result = run(root, target, ['--kiro', '--skills', 'documentation/readme', '--dry-run']);

  assert.strictEqual(result.status, 0, result.stderr);
  assert.match(result.stdout, /\.kiro\/skills\/documentation-readme/);
});

test('唯一短名稱可選取，歧義短名稱會被拒絕', () => {
  const root = createFixture();
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const unique = run(root, target, ['--codex', '--skills', 'grpc', '--dry-run']);
  const ambiguous = run(root, target, ['--codex', '--skills', 'api', '--dry-run']);

  assert.strictEqual(unique.status, 0, unique.stderr);
  assert.match(unique.stdout, /programming\/go\/grpc/);
  assert.notStrictEqual(ambiguous.status, 0);
  assert.match(ambiguous.stdout, /Skill 名稱 "api" 不明確/);
  assert.match(ambiguous.stdout, /documentation\/api/);
  assert.match(ambiguous.stdout, /infrastructure\/api/);
});

test('舊有公開 skill ID 仍可選取搬遷後的 skill', () => {
  const root = createFixture();
  writeSkill(root, 'infrastructure/aws/eks-ami');
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const result = run(root, target, ['--codex', '--skills', 'aws-eks-ami', '--dry-run']);

  assert.strictEqual(result.status, 0, result.stderr);
  assert.match(result.stdout, /\.codex\/skills\/infrastructure\/aws\/eks-ami/);
});

test('一層 skill 與附帶資源會完整複製', () => {
  const root = createFixture();
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const nested = run(root, target, ['--codex', '--skills', 'documentation/readme']);
  const flat = run(root, target, ['--codex', '--skills', 'sdd-skill']);

  assert.strictEqual(nested.status, 0, nested.stderr);
  assert.strictEqual(flat.status, 0, flat.stderr);
  assert.strictEqual(
    fs.readFileSync(path.join(target, '.codex', 'skills', 'documentation', 'readme', 'references', 'checklist.md'), 'utf8'),
    'checklist',
  );
  assert.ok(fs.existsSync(path.join(target, '.codex', 'skills', 'sdd-skill', 'SKILL.md')));
});

test('扁平化輸出名稱衝突時不寫入任何 skill', () => {
  const root = createFixture();
  const target = path.join(root, '..', 'target');
  fs.mkdirSync(target);
  const result = run(root, target, ['--kiro', '--skills', 'conflict/alpha-beta,conflict-alpha/beta']);

  assert.notStrictEqual(result.status, 0);
  assert.match(result.stdout, /Skill 輸出目錄衝突/);
  assert.ok(!fs.existsSync(path.join(target, '.kiro', 'skills')));
});

const core = 'engineering/agent-development/engineering-mode';
const profiles = {
  core: [core],
  go: [core, 'programming/go/go-testing-advanced', 'programming/go/go-api-design'],
  sre: [core, 'infrastructure/sre/sre-rca-methodology', 'infrastructure/sre/sre-incident-postmortem'],
};

function profilePreview(t, tool, ids) {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'profiles-'));
  t.after(() => fs.rmSync(target, { recursive: true, force: true }));
  const result = run(PROJECT_ROOT, target,
    ['--' + tool, '--skills', ...(ids ? [ids.join(',')] : []), '--dry-run'],
    { env: { ...process.env, HOME: target, USERPROFILE: target } });
  assert.deepStrictEqual(fs.readdirSync(target), []);
  return result;
}

test('README Profiles 的完整 ID 與 Codex 預覽集合一致', t => {
  const readme = fs.readFileSync(path.join(PROJECT_ROOT, 'README.md'), 'utf8');
  for (const [name, ids] of Object.entries(profiles)) {
    const example = readme.split('# ' + name + '：')[1]?.split('\n')[1];
    assert.strictEqual(example, 'npx --yes @vincent119/ai-rules-kit --codex --skills "' + ids.join(',') + '" --dry-run');
    const result = profilePreview(t, 'codex', ids);
    assert.strictEqual(result.status, 0, result.stderr);
    const output = result.stdout.replace(/\\/g, '/');
    const selected = Array.from(output.matchAll(/\.codex\/skills\/(.+?)\/SKILL\.md/g), match => match[1]);
    assert.deepStrictEqual(selected.sort(), [...ids].sort());
    assert.ok(output.includes(core + '/references/standard.md'));
  }
});

test('Profiles 沿用扁平落點及不支援工具的略過行為', t => {
  for (const [tool, dir] of [['copilot', '.github'], ['kiro', '.kiro'], ['antigravity', '.agent']]) {
    const result = profilePreview(t, tool, profiles.go);
    assert.strictEqual(result.status, 0, result.stderr);
    for (const id of profiles.go) {
      assert.ok(result.stdout.includes(path.join(dir, 'skills', id.split('/').join('-'), 'SKILL.md')));
    }
  }
  for (const tool of ['cursor', 'claude']) {
    const result = profilePreview(t, tool, profiles.core);
    assert.strictEqual(result.status, 0);
    assert.match(result.stderr, /略過不支援項目 skills/);
    assert.doesNotMatch(result.stdout, /SKILL\.md/);
  }
});

test('全裝涵蓋三組及組外技能，混入不存在的 ID 拒絕整批', t => {
  const all = profilePreview(t, 'codex');
  assert.strictEqual(all.status, 0, all.stderr);
  for (const id of [...profiles.go, ...profiles.sre, 'documentation/readme']) {
    assert.ok(all.stdout.includes(path.join('.codex', 'skills', id, 'SKILL.md')));
  }
  const invalid = profilePreview(t, 'codex', [core, 'missing/unknown']);
  assert.strictEqual(invalid.status, 1);
  assert.match(invalid.stdout + invalid.stderr, /missing\/unknown/);
  assert.doesNotMatch(invalid.stdout, /SKILL\.md/);
});
