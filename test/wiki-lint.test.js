const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');

const SCRIPT = path.resolve(__dirname, '../skills/productivity/knowledge-wiki/scripts/lint_wiki.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-lint-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  };
  put('Notion/舊筆記.md', '# 舊筆記\n\n人工內容。\n');
  return { root, put, run: (args = []) => {
    const result = spawnSync(process.execPath, [SCRIPT, root, '--pages-dir', 'Notion', '--json', ...args], { encoding: 'utf8' });
    assert.ok(result.stdout, result.stderr);
    return { status: result.status, report: JSON.parse(result.stdout) };
  } };
}

function article(source, extra = '') {
  return '# 快取\n\n> Wiki-Format: knowledge-wiki/v1\n> Kind: article\n> Identity: 快取失效\n> Scope: 範例\n> Updated: 2026-12-03\n> Sources: ' + source + '\n\n正文。\n' + extra;
}

function snapshot(root) {
  const output = {};
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      const stat = fs.lstatSync(file);
      const relative = path.relative(root, file);
      if (stat.isSymbolicLink()) output[relative] = 'link:' + fs.readlinkSync(file);
      else if (stat.isDirectory()) { output[relative] = 'directory'; walk(file); }
      else output[relative] = fs.readFileSync(file).toString('base64');
    }
  };
  walk(root);
  return output;
}

test('Wiki：舊庫沒有來源、索引與metadata仍可唯讀盤點', (t) => {
  const f = fixture(t); const before = snapshot(f.root); const r = f.run();
  assert.equal(r.status, 0); assert.equal(r.report.pagesRead, 1);
  assert.ok(r.report.findings.some((x) => x.code === 'LEGACY_PAGE'));
  assert.equal(r.report.indexRead, false); assert.equal(r.report.semanticVerified, false);
  assert.deepEqual(snapshot(f.root), before);
});

test('Wiki：新頁來源、跨分類連結、Unicode空白及圖片附件可解析', (t) => {
  const f = fixture(t);
  f.put('raw/來源 (一).md', '# 原文\n'); f.put('Resource/示意 圖.png', '圖片');
  f.put('Notion/AI/快取.md', article('[來源](<../../raw/來源 (一).md>)', '[筆記](../%E8%88%8A%E7%AD%86%E8%A8%98.md)\n![圖](<../../Resource/示意 圖.png>)'));
  const r = f.run(['--sources-dir', 'raw', '--attachments-dir', 'Resource']);
  assert.equal(r.status, 0); assert.equal(r.report.pagesRead, 2);
  assert.ok(!r.report.findings.some((x) => x.code === 'UNREFERENCED_SOURCE'));
  assert.ok(!r.report.findings.some((x) => x.code === 'ORPHAN_CANDIDATE' && x.file === 'Notion/舊筆記.md'));
});

test('Wiki：fenced code、inline code與comment內的連結不執行也不檢查', (t) => {
  const f = fixture(t);
  f.put('Notion/舊筆記.md', '# 舊頁\n~~~markdown\n[例](missing.md)\n~~~\n`[例](missing.md)`\n<!--\n[例](missing.md)\n-->\nVerify: touch 不應執行\n');
  const before = snapshot(f.root); const r = f.run();
  assert.equal(r.status, 0); assert.deepEqual(snapshot(f.root), before);
});

test('Wiki：程式碼中的新頁標記不會誤判舊頁', (t) => {
  const f = fixture(t); f.put('Notion/舊筆記.md', '```md\n# 範例\n> Wiki-Format: knowledge-wiki/v1\n```\n# 真正的舊頁\n內容\n');
  const r = f.run(); assert.equal(r.status, 0);
  assert.ok(r.report.findings.some((x) => x.code === 'LEGACY_PAGE'));
});

test('Wiki：斷鏈與缺附件提供原始行號且不修檔', (t) => {
  const f = fixture(t); f.put('Notion/舊筆記.md', '# 舊頁\n[斷鏈](missing.md)\n![圖](../Resource/missing.png)\n');
  const before = snapshot(f.root); const r = f.run(); assert.equal(r.status, 1);
  assert.deepEqual(r.report.findings.filter((x) => x.code === 'MISSING_TARGET').map((x) => x.line), [2, 3]);
  assert.deepEqual(snapshot(f.root), before);
});

test('Wiki：新頁欄位缺失、日期無效與來源非連結均為結構發現', (t) => {
  const f = fixture(t); f.put('Notion/新頁.md', '# 新頁\n> Wiki-Format: knowledge-wiki/v1\n> Kind: unknown\n> Updated: 2026-02-30\n> Sources: PASS\n');
  const r = f.run(); assert.equal(r.status, 1);
  for (const code of ['MISSING_FIELD', 'INVALID_DATE', 'INVALID_KIND', 'MISSING_SOURCE_LINK']) assert.ok(r.report.findings.some((x) => x.code === code), code);
});

test('Wiki：article來源必須是已配置來源範圍而不是其他知識頁', (t) => {
  const f = fixture(t); f.put('raw/source.md', '# 原文'); f.put('Notion/新頁.md', article('[其他](舊筆記.md)'));
  const r = f.run(['--sources-dir', 'raw']); assert.equal(r.status, 1);
  assert.ok(r.report.findings.some((x) => x.code === 'SOURCE_OUTSIDE_SCOPE'));
});

test('Wiki：未配置來源範圍列未評估，不猜raw目錄', (t) => {
  const f = fixture(t); f.put('raw/source.md', '# 原文'); f.put('Notion/新頁.md', article('[來源](../raw/source.md)'));
  const r = f.run(); assert.equal(r.status, 1);
  assert.ok(r.report.findings.some((x) => x.code === 'SOURCE_SCOPE_UNSET'));
});

test('Wiki：synthesis可引用舊知識頁且保留語意未驗證', (t) => {
  const f = fixture(t); f.put('Notion/綜合.md', article('[筆記](舊筆記.md)').replace('Kind: article', 'Kind: synthesis'));
  const r = f.run(); assert.equal(r.status, 0); assert.equal(r.report.semanticVerified, false);
});

test('Wiki：索引只在明確配置時檢查，含重複與漏列', (t) => {
  const f = fixture(t); f.put('Notion/另一頁.md', '# 另一頁');
  f.put('index.md', '[一](Notion/舊筆記.md)\n[二](Notion/舊筆記.md)\n');
  assert.equal(f.run().status, 0);
  const r = f.run(['--index', 'index.md']); assert.equal(r.status, 1);
  for (const code of ['DUPLICATE_INDEX', 'INDEX_MISSING_PAGE']) assert.ok(r.report.findings.some((x) => x.code === code));
});

test('Wiki：知識目錄內的索引及log不被當作新知識頁', (t) => {
  const f = fixture(t); f.put('Notion/index.md', '[頁](舊筆記.md)\n'); f.put('Notion/log.md', '操作紀錄');
  const r = f.run(['--index', 'Notion/index.md', '--log', 'Notion/log.md']);
  assert.equal(r.status, 0); assert.equal(r.report.pagesRead, 1);
});

test('Wiki：參照式、Wiki連結及anchor不支援時不能exit0', (t) => {
  const f = fixture(t); f.put('Notion/舊筆記.md', '# 舊頁\n[[別頁]]\n[頁][ref]\n[ref]: elsewhere.md\n[節](#章節)\n');
  const r = f.run(); assert.equal(r.status, 1);
  assert.ok(r.report.findings.some((x) => x.code === 'UNSUPPORTED_MARKDOWN'));
  assert.ok(r.report.findings.some((x) => x.code === 'ANCHOR_UNCHECKED'));
});

test('Wiki：根目錄外連結、百分比逃逸與symlink均不跟隨', (t) => {
  const f = fixture(t); const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'private.md'), '不應讀取');
  fs.symlinkSync(outside, path.join(f.root, 'Notion', 'link'));
  fs.symlinkSync(path.join(outside, 'absent.md'), path.join(f.root, 'Notion', 'broken.md'));
  f.put('Notion/舊筆記.md', '[外連](link/private.md)\n[逃逸](../../outside.md)\n[編碼](%2e%2e/%2e%2e/outside.md)\n');
  const r = f.run(); assert.equal(r.status, 1);
  assert.equal(r.report.pagesRead, 1);
  assert.ok(r.report.findings.filter((x) => x.code === 'UNSAFE_LINK').length >= 3);
  assert.equal(r.report.findings.filter((x) => x.code === 'SYMLINK').length, 2);
});

test('Wiki：錯誤配置、未知參數、缺失目錄與輸入型態exit2', (t) => {
  const f = fixture(t);
  for (const args of [['--sources-dir', 'absent'], ['--unknown', 'value'], ['--index', 'Notion'], ['--sources-dir', 'Notion'], ['--pages-dir', '../outside']]) {
    const r = f.run(args); assert.equal(r.status, 2); assert.equal(r.report.findings[0].code, 'INPUT_OR_ACCESS');
  }
});

test('Wiki：來源配置符號連結與附件配置越界exit2', (t) => {
  const f = fixture(t); fs.symlinkSync(path.join(f.root, 'Notion'), path.join(f.root, 'raw'));
  assert.equal(f.run(['--sources-dir', 'raw']).status, 2);
  assert.equal(f.run(['--attachments-dir', '..']).status, 2);
});

test('Wiki：未引用來源、孤立頁與未配置附件都是候選提示', (t) => {
  const f = fixture(t); f.put('raw/待處理.md', '# 原文'); f.put('Resource/圖.png', '圖'); f.put('assets/placeholder.txt', '附件');
  f.put('Notion/舊筆記.md', '![圖](../Resource/圖.png)\n');
  const r = f.run(['--sources-dir', 'raw', '--attachments-dir', 'assets']); assert.equal(r.status, 0);
  for (const code of ['UNREFERENCED_SOURCE', 'ORPHAN_CANDIDATE', 'UNMANAGED_ATTACHMENT']) assert.ok(r.report.findings.some((x) => x.code === code && x.severity === 'info'));
});

test('Wiki：重複pages-dir去重，兩個知識根目錄可互相引用', (t) => {
  const f = fixture(t); f.put('其他分類/頁.md', '[筆記](../Notion/舊筆記.md)');
  const r = f.run(['--pages-dir', 'Notion', '--pages-dir', '其他分類']); assert.equal(r.status, 0); assert.equal(r.report.pagesRead, 2);
});

test('Wiki：平衡括號、外部URL與人讀報告維持可用', (t) => {
  const f = fixture(t); f.put('Notion/other(1).md', '# 範例');
  f.put('Notion/舊筆記.md', '[頁](other(1).md)\n[網址](https://example.invalid/path)');
  assert.equal(f.run().status, 0);
  const r = spawnSync(process.execPath, [SCRIPT, f.root, '--pages-dir', 'Notion'], { encoding: 'utf8' });
  assert.equal(r.status, 0); assert.ok(r.stdout.includes('不驗證事實'));
});
