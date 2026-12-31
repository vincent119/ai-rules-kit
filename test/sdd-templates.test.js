const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '../skills/engineering/agent-development');
const sdd = path.join(root, 'sdd-skill');
const files = ['design.md', 'requirements.md', 'tasks.md'];

test('正式規格 helper 保留預設 tasks.md 並逐檔複製原範本', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-spec-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  execFileSync(process.execPath, [path.join(sdd, 'scripts/create_spec.js'), 'spec', 'Feature', 'sample'], { cwd });
  const specs = path.join(cwd, '.specs');
  const entries = fs.readdirSync(specs);
  assert.strictEqual(entries.length, 1);
  const target = path.join(specs, entries[0]);
  assert.deepStrictEqual(fs.readdirSync(target).sort(), files);
  for (const file of files) {
    assert.deepStrictEqual(fs.readFileSync(path.join(target, file)),
      fs.readFileSync(path.join(sdd, 'assets/templates', file)), file);
  }
});

test('兩技能的正式規格指引保留來源、命名與交付檢查', () => {
  for (const skill of ['engineering-mode', 'sdd-skill']) {
    const text = fs.readFileSync(path.join(root, skill, 'SKILL.md'), 'utf8');
    const section = text.split(/^## 正式規格.*$/m)[1]?.split(/^## /m)[0];
    assert.ok(section, skill);
    for (const term of ['AGENTS.md', 'assets/templates', ...files, 'task.md', '直接複製',
      '必要章節', '欄位', '文件狀態', '交叉引用', '不適用', '錨點']) {
      assert.ok(section.includes(term), skill + ' 缺少 ' + term);
    }
  }
});
