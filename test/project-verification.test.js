const assert = require('assert');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '../skills/engineering/agent-development/engineering-mode');
const entry = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8');
const guide = fs.readFileSync(path.join(root, 'references/verification.md'), 'utf8');

test('專案驗證附件位於技能內，保留舊任務入口及授權限制', () => {
  assert.match(entry, /\[專案驗證\]\(references\/verification\.md\)/);
  assert.match(entry, /舊專案可沿用 tasks\.md/);
  assert.match(entry, /只要求分析時不執行指令/);
  assert.match(entry, /不自動委派/);
});

test('驗證計畫先選受影響測試，保留強制聚合目標及缺件停止條件', () => {
  assert.match(guide, /Test、Lint、Build/);
  assert.match(guide, /受影響測試.*相鄰回歸.*Benchmark/);
  assert.match(guide, /不拆掉強制聚合目標/);
  assert.match(guide, /缺必要工具.*BLOCKED/);
});

test('修復判準排除假通過，規則提案保留強制限制', () => {
  assert.match(guide, /同一測試.*原反例.*零命中.*跳過/);
  assert.match(guide, /重跑不計次.*同症異因分開/);
  assert.match(guide, /完全等效才引用去重/);
  assert.match(guide, /保留差集與較嚴要求/);
  assert.match(guide, /強制要求無法同時滿足即 BLOCKED/);
  assert.match(guide, /不能只依日期停用.*未核准不得刪改或繞過/);
});
