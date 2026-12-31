const assert = require('assert');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '../skills');

function entries(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) return entries(file);
    return item.isFile() && item.name === 'SKILL.md' ? [file] : [];
  });
}

// 限定工作目錄與固定中間檔，避免攔截一般專案的建置指令。
function violations(file, text) {
  const action = /(?:建立|創建|新增|寫入|存為|複製到|輸出[：:]?|\bmkdir\b(?:\s+-\w+)*|>>?|\btee\b)\s*(?:(?:工作)?目錄\s*)?["']?(?:\.\/)?(?:_workspace\b|00_input\.md\b)|建立工作目錄(?=$|[，、。；;])/gi;
  const issues = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const plain = line.replace(/[\x60*]/g, '');
    // 同一行可能先否定一個動作，再要求另一個動作。
    for (const match of plain.matchAll(action)) {
      const prefix = plain.slice(0, match.index);
      if (/(?:不得|不要|禁止|無需|不需|不可|不應|不)\s*(?:自動|自行|執行)?\s*$/.test(prefix)) continue;
      if (/(?:明確(?:寫入)?授權|獲准|核准)(?:後|時)[，, ]*(?:才可|才能|才|可)?\s*$/.test(prefix)) continue;
      issues.push(file + ':' + (i + 1));
      break;
    }
  });
  return issues;
}

test('遞迴檢查所有技能入口，保留四個重點案例', () => {
  const files = entries(root);
  const issues = files.flatMap(f => violations(path.relative(root, f), fs.readFileSync(f, 'utf8')));
  assert.deepStrictEqual(issues, []);
  for (const name of ['dev-code-reviewer', 'devops-cicd-pipeline', 'sre-incident-postmortem', 'pres-presentation-designer']) {
    const file = files.find(f => path.basename(path.dirname(f)) === name);
    assert.ok(file, name);
    const body = fs.readFileSync(file, 'utf8');
    assert.match(body, /唯讀.*不建立/);
    assert.match(body, /明確授權.*指定/);
    assert.match(body, /不自行委派/);
  }
});

test('固定中間輸出與新分類的違規行可定位，說明及授權例外不誤報', () => {
  const file = 'new/category/example/SKILL.md';
  for (const instruction of ['建立 _workspace/ 目錄', 'mkdir -p ./_workspace', '存為 _workspace/00_input.md', 'echo x > 00_input.md', '寫入 _workspace/result.md', '禁止建立 _workspace/，改為 mkdir _workspace']) {
    assert.deepStrictEqual(violations(file, '禁止建立 _workspace/\n' + instruction), [file + ':2']);
  }
  for (const example of ['路徑說明：_workspace/00_input.md', 'mkdir -p build', '禁止建立 _workspace/', '僅在明確授權後才寫入 _workspace/report.md', '禁止執行 mkdir _workspace', '不建立工作目錄']) {
    assert.deepStrictEqual(violations(file, example), []);
  }
});

test('CI/CD 解析失敗只提供診斷，建立設定檔須明確寫入授權', () => {
  const body = fs.readFileSync(path.join(root, 'infrastructure/devops/devops-cicd-pipeline/SKILL.md'), 'utf8');
  const rule = body.split('\n').find(line => line.includes('現有 YAML 解析失敗'));
  assert.match(rule, /僅回報.*錯誤.*修正建議.*明確寫入授權後才可.*建立/);
  assert.doesNotMatch(rule, /手動分析並建立/);
});

test('同一行的禁止或授權只適用於對應動作', () => {
  const file = 'example/SKILL.md';
  for (const text of [
    '禁止建立 _workspace/，寫入 _workspace/output.md',
    '不得寫入 _workspace/a.md 但存為 00_input.md',
    '禁止執行 mkdir _workspace || echo x > _workspace/result',
    '明確授權後才可建立 _workspace/，另寫入 _workspace/report.md',
    '不建立工作目錄，但建立工作目錄，寫入 00_input.md',
  ]) {
    assert.deepStrictEqual(violations(file, text), [file + ':1'], text);
  }
  for (const text of [
    '禁止建立 _workspace/，不得寫入 00_input.md',
    '禁止建立 _workspace/，取得明確寫入授權後才可寫入 _workspace/report.md',
    '路徑說明：_workspace/ 與 00_input.md',
    '明確授權後，才可建立 _workspace/',
  ]) {
    assert.deepStrictEqual(violations(file, text), [], text);
  }
});
