const assert = require('assert');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '../skills/engineering/agent-development/engineering-mode');
const entry = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8');
const guide = fs.readFileSync(path.join(root, 'references/standard.md'), 'utf8');

test('模式推薦保留手選、純分析限制及 Lite 按需載入', () => {
  assert.match(entry, /簡單任務建議 Lite.*建議不改變明選或預設值/);
  assert.match(entry, /依賴前一步.*循序 Standard.*互不依賴.*效益證據.*平行 Standard/);
  assert.match(entry, /只要求分析.*不載入附件.*不委派/);
  assert.match(entry, /單人執行與自測，不讀取 Standard 附件/);
});

test('必要條件不足停止，僅獨立問題可分派', () => {
  assert.match(guide, /同名.*缺必要技能.*循環.*停止/);
  assert.match(guide, /PM 與 Developer.*QA 待命.*C 等 A 核實.*不寫入、不再委派/);
});

test('彙整排除失效結果，反例與矛盾分開處理', () => {
  assert.match(guide, /晚到結果只留紀錄.*去重.*ISSUES.*BLOCKED/);
  assert.match(guide, /所有分析已停止.*無寫入授權.*唯一寫入權交給 Developer/);
  assert.match(guide, /保留原判.*重跑原反例及受影響回歸/);
});

test('暫時性唯讀失敗須重新授權，禁止重播或自行降級', () => {
  assert.match(guide, /暫時性唯讀失敗.*預設零次.*至多一次.*停止.*明確獲准.*不重播寫入/);
  assert.match(guide, /使用者同意後可另開 Lite.*獨立性不變/);
});

test('入口與附件均禁止唯讀退件自動取得寫入權', () => {
  for (const doc of [entry, guide]) {
    assert.match(doc, /唯讀退件.*ISSUES.*反例.*停止.*退件不授權修改/);
    assert.doesNotMatch(doc, /保留原判並退回 Developer/);
  }
});

test('Standard 退修須先停驗並核實新輪授權，缺一不得重派', () => {
  for (const doc of [entry, guide]) {
    assert.match(doc, /QA 已停驗.*修改範圍.*新輪執行及委派授權均有效.*才可.*唯一寫入權.*缺一不得重派/);
  }
});

test('Wiki 選裝使用完整技能 ID 且不釘選版本', () => {
  const readme = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8');
  assert.match(readme, /^npx --yes @vincent119\/ai-rules-kit --codex --skills productivity\/knowledge-wiki$/m);
  assert.doesNotMatch(readme, /ai-rules-kit@\S+ .*--skills productivity\/knowledge-wiki/);
});

test('自然語言查找限已授權範圍，三種結果分流且錯 ID 不回退', () => {
  assert.match(entry, /已授權.*索引.*不擴大/);
  assert.match(entry, /唯一匹配.*完整 ID.*確認.*直接執行/);
  assert.match(entry, /多筆.*選擇.*不代選/);
  assert.match(entry, /零筆.*建議.*SDD.*不自動建立/);
  assert.match(entry, /無權讀取.*BLOCKED.*零筆/);
  assert.match(entry, /顯式 ID.*錯誤.*不回退/);
});

test('確認範圍可同輪沿用，變更不沿用，手選與受控動作獨立', () => {
  assert.match(entry, /一次確認.*執行.*委派.*不重問/);
  assert.match(entry, /版本.*漂移.*停止.*重新/);
  assert.match(entry, /提權.*高風險.*Git.*發布.*明確授權/);
  assert.match(entry, /先遵守使用者明選與排除/);
  assert.match(entry, /必要項.*不自動安裝/);
});

test('按需載入先核循環再去重，成本資料不取代必要命中', () => {
  assert.match(entry, /先查當前相依路徑.*循環.*各讀一次/);
  assert.match(entry, /必要內容命中率.*100%.*重複讀取.*無關附件.*0 次/);
  assert.match(entry, /Token 僅供參考/);
});
