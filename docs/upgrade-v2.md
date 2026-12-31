# 升級至 AI Rules Kit v2.3.0

## 從 v2.0.1 或其他較早的 v2 版本升級

可直接升級，沿用原有工具、層級與技能 ID。若只安裝規則，無須為取得技能更新而改成全裝。若曾使用 v1.x Hook 且尚未停用，請先完成下方第 1、2 步。

1. 備份目前技能目錄至安裝目標之外，記下原版本與自訂內容。以下以 Codex 專案層為例，請只保留已選用的技能。使用者層請在預覽與安裝時都加上 `--global`。

   ```sh
   npx --yes @vincent119/ai-rules-kit@2.3.0 --codex --skills engineering/agent-development/engineering-mode,engineering/agent-development/sdd-skill --dry-run
   ```

2. 若入口或附件內容不同，整批會被拒絕，即使部分新檔尚不存在。比對備份後，只移出確定要替換的檔案。若要保留自訂版，先縮小選取或暫停更新。不要混用新舊入口與附件。
3. 重複預覽，確認落點與清單後移除 `--dry-run` 安裝。核對 Engineering Mode 的 `SKILL.md`、`references/standard.md` 與 `references/verification.md`。再預覽一次，相同內容應略過。重新載入宿主技能後，先用自然語言要求分析，不授權執行或委派。
4. 若需回復，依第 4 節處理。安裝器不會清理舊檔，請另外核對新版新增的附件。

## 從 v1.x 升級

先在一個專案試行。記下原版本、工作目錄、工具旗標、安裝層級和選取清單。將自訂規則、技能、入口、舊設定及腳本備份到安裝目標之外。使用者層與專案層要分開處理。平台與模型限制見[發布說明](releases/v2.3.0.md)。

## 1. 停用舊 Hook

升級不會代為清理。若未使用 README Hook，可直接檢查安裝命令。

|工具|需要核對的項目|
|---|---|
|Claude Code|在 `.claude/settings.json` 的 `PostToolUse`／`Write` 中，只停用指向 `.claude/hooks/update-readme/script/update-readme.js` 的處理器，同群組其他設定照舊。|
|Kiro|檢查 `.kiro/hooks/update-readme.kiro.hook` 與 `.kiro/agents/update-readme.json`，停用引用 `.kiro/hooks/update-readme/` 下舊腳本的事件。保留其他 Agent 設定。|

先暫停相關自動化。遇到改名、共用或來源不明的腳本，保留原件並向維護者確認。所有引用停用後才考慮自行清理。儲存庫的 `tools/update-readme.js` 只供本專案維護，不需安裝到其他專案。

## 2. 修訂自動化命令

- 只含 `--hooks` 的安裝步驟直接取消。僅留下工具旗標會安裝該工具預設支援的全部元件。
- 混用時移除 `--hooks`，明列仍需要的 `--rules`、`--skills` 及選取範圍。例如原本使用 `--claude --rules --hooks`，改為 `--claude --rules`。
- 檢查參數、語言及技能 ID，任何錯誤都應停止後續部署。若要更新使用者層，預覽和安裝都要帶 `--global`。

## 3. 預覽、比對、安裝

以下以 Codex 專案層 Go 規則為例，仍會包含必要的共用入口。請在目標專案根目錄執行。

```sh
npx --yes @vincent119/ai-rules-kit@2.3.0 --codex --rules --lang go --dry-run
```

- 缺檔會列為建立，相同內容略過。若 `AGENTS.md`、`CLAUDE.md`、技能附件或其他目標內容不同，預檢會整批拒絕，不寫入其他缺檔。
- 依衝突清單逐一比對。要保留自訂版時縮小選取或暫停升級。要採用新版時確認備份可還原，再人工移出衝突檔，重新預覽。必要共用入口仍有衝突時不可略過。
- 路徑、連結或權限無法核實時先確認實體落點與擁有者，不要以提權或放寬權限繞過檢查。

預覽無誤後才執行同一命令並移除 `--dry-run`。

```sh
npx --yes @vincent119/ai-rules-kit@2.3.0 --codex --rules --lang go
```

核對落點，再跑一次預覽。相同內容應略過。若需要人工合併自訂內容，保留差異紀錄，之後重裝仍可能遇到衝突。

## 4. 中斷與恢復

預檢通過後仍可能遇到磁碟滿、權限漂移或其他程序先建立檔案。安裝器首錯即停，不自動刪除或回滾。保存輸出，核對已完成、失敗與未執行項目，備份疑似殘檔。僅移出確認由本次建立的殘件，保留其他程序建立的檔案。修復原因後先預覽再重試。

若決定撤回，暫停部署，逐檔比對外部備份並人工還原。不要直接用舊安裝器覆蓋現有檔案，也不要在尚未核對引用時恢復舊 Hook。
