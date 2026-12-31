# Changelog

所有重要變更皆記錄於此檔案。格式基於 [Keep a Changelog](https://keepachangelog.com/)，版本遵循 [Semantic Versioning](https://semver.org/)。

## [Unreleased]

## [2.4.0] - 待發布

本版整合未獨立發布的 v2.3.0 成果。相較 2.0.1，沒有新增 CLI 旗標或執行相依。更新既有技能前請先閱讀[升級指引](docs/upgrade-v2.md)。

### 新增

- 明確要求執行時，可用自然語言比對既有任務。唯一匹配經確認後可沿用同輪授權，多筆先選擇，零筆不自動建檔。

- Engineering Mode 可從自然語言需求推薦技能與模式，按需載入附件。提供 core、go、sre 三組選裝範例。
- 專案驗證優先選取受影響的測試，保留強制檢查。缺陷修復使用相同反例重驗，重複問題優先補測。
- Standard 支援 PM 與 Developer 平行唯讀分析、衝突彙整及有限重試，維持單一寫入者與獨立 QA。

### 修正

- 程式審查、CI/CD 管線設計、事故復盤及簡報設計預設只回覆。新增全技能靜態檢查，防止恢復強制建立工作目錄或寫入中間檔的指令。

- 唯讀任務退件即停。另開修正輪次前須核實修改與委派授權。
- 建立正式規格須直接套用 SDD 原始範本，依專案指定檔名核對章節及引用。Wiki 安裝範例移除舊版釘選。

詳見[發布說明](docs/releases/v2.4.0.md)。

## [2.0.1] - 2026-12-30

npm 的 2.0.0 版本號已使用，2026-12-30 的 v2.0.0 標籤保留，本次 2.0.0 候選未發布。2.0.1 實包僅更新版本欄位。以下為相對 v1.x 的變更。

### 破壞性變更（Breaking Changes）

- 移除 Claude Code、Kiro 的 README Hook 分發與設定寫入。單用或混用 `--hooks` 均以退出碼 1 拒絕。既有引用不會自動停用或清除。原本只安裝 Hook 的步驟應整步移除。
- 安裝目標缺檔才建立，內容相同略過，內容不同或無法安全核對時整批拒絕。升級前請依[升級指引](docs/upgrade-v2.md)處理自訂檔案。
- 非法參數、未知旗標、錯誤技能 ID 會停止安裝，請先檢查自動化腳本。

### 新增

- 新增 Engineering Mode。Lite 預設由單一 Agent 執行，Standard 須明選並授權宿主原生委派及獨立驗收。

### 修正

- 預覽與安裝共用計畫，寫入前重核路徑、擁有者與權限。建立檔案採排他方式，執行中遇錯即停，列出已完成及待處理項目。
- README 更新工具移至儲存庫的 `tools/`，不隨 npm 套件分發。平台與模型限制見[發布說明](docs/releases/v2.0.1.md)。

## [1.5.0] - 2026-12-03

### 新增

- 新增 `productivity/knowledge-wiki`，提供初始化、來源匯入、引用問答、唯讀稽核與授權修復，保留既有知識分類及附件結構。
- 新增 Node.js 標準庫唯讀檢查工具及 18 項測試，檢查連結、來源邊界與已配置索引，區分結構問題、未評估語法與資訊性提示。
- 提供知識頁、來源及維護約定樣本；正文採固定核心與按需章節，支援具來源依據的架構圖、流程圖、時序圖及狀態圖。

### 調整

- README 補充 Wiki 技能安裝、操作模式與使用限制，並提供原始碼目錄內的執行方式。

## [1.4.0] - 2026-10-29

### 新增

- SDD 新增唯讀 Spec 狀態摘要與完成證據檢查，分開呈現宣告狀態、證據缺口與歸檔資格。
- 新增 16 個合成行為案例，涵蓋狀態統計、矛盾、證據適用性與查詢唯讀邊界。

### 調整

- 同步 SDD 共用規範與技能說明，沿用既有歸檔資格，不新增任務狀態。

## [1.3.0] - 2026-10-29

### 新增

- SDD 新增正式 spec 歸檔流程，依完成證據評估資格，保留歷史並維護搬移引用。
- 新增歸檔行為評估案例，涵蓋唯讀候選、目的地衝突與部分失敗處理。

### 調整

- SDD 優先遵循專案 AGENTS.md 的外部 workspace 與任務檔名，並同步共用規範與任務模板。
- 移出 repository 中的既有內部規劃文件，後續於外部 workspace 維護。

## [1.2.2] - 2026-10-06

### 🔧 Fixed
- Knowledge Note 只有在存在實際比較價值時才建立 Comparison Note，避免把共享語意領域或同一來源誤判為比較關係。
- 新增 KN-026 regression case，保護獨立 knowledge identity 的組織方式。

## [1.2.1] - 2026-10-06

### 🔧 Fixed
- Knowledge Note 的 Pattern identity 現在會區分必要成分與可選修飾語，避免將原句中的 optional modifier 固化為句型核心。
- 新增 KN-025 regression case，保護 Pattern Note 的核心結構抽象行為。

## [1.2.0] - 2026-10-06

### ✨ Added
- 新增 `language/english-tutor` skill，支援英文單字、片語、句型、完整句、比較、修正、Learning Focus 與 Knowledge Note。
- 新增 Regression、Generalization、Adversarial、Correction、Learning Focus 與 Knowledge Note 測試案例。

### 📝 Changed
- 新增 Language 分類與 `english-tutor` skill 的 README 登錄。

## [1.1.1] - 2026-09-08

### ✨ Added
- React skills 新增 one-time code／OTP input 指引，涵蓋受控與非受控 API、貼上、SMS autofill、鍵盤導覽、錯誤 ARIA 與 reduced motion。
- 新增 `useOneTimeCode` 狀態模式，處理完整 code、驗證去重、錯誤與重設，並保留重送與驗證 transport 給外層流程管理。

## [1.1.0] - 2026-09-08

### ✨ Added
- Skills 來源改採領域式巢狀分類，Installer 支援遞迴探索與 canonical ID。
- 新增 `documentation/readme` 與 `documentation/technical-writing` skills，包含 references、Mermaid 圖表指南與可複用模板。
- Codex 保留 skill 分類階層；Copilot、Kiro、Antigravity 自動使用扁平化目錄。

### 📝 Changed
- 分類名稱統一為 `programming` 與 `infrastructure`。
- README 自動更新 Hook 支援巢狀 skill，Skills 清單更新為 54 個。

### 🔧 Fixed
- 保留 `aws-eks-ami` 與 `k8s-debug` 舊有選取 ID，避免分類搬遷後既有安裝指令失效。

## [1.0.7] - 2026-07-24

### ✨ Added
- 新增 Codex 安裝目標，支援 `--codex`
  - 專案層級：`AGENTS.md`、`.codex/rules/`、`.codex/skills/`
  - 使用者層級：`~/.codex/AGENTS.md`、`~/.codex/rules/`、`~/.codex/skills/`

### 📝 Changed
- 更新 README.md：新增 Codex 支援、安裝範例與 IDE 安裝路徑對照
- 更新 package version 至 `1.0.7`

## [1.0.6] - 2026-07-24

### ✨ Added
- 新增 `sdd-skill` Skill，Skills 總數從 51 增加至 52 個
  - 支援在實作前建立 `.specs` 下的 `requirements.md`、`design.md`、`tasks.md`
  - 提供正式 spec 與 draft 文件範本
  - 新增 `scripts/create_spec.js`，可建立正式 spec 或 draft 目錄與初始文件
  - 加入文件定位、已知契約狀態、Bounded Context、Protected Behavior、Boundary 與 Verify 等規劃護欄
- 新增 `.specs` 共用規範，供 Codex、Claude、Kiro 與其他 agent 使用
  - 正式 spec 目錄格式：`.specs/{YYYY-MM-DD-HH-mm}_{Type}-{kebab-case-name}/`
  - Draft 目錄格式：`.specs/drafts/{YYYY-MM-DD-HH-mm}_Draft-{kebab-case-name}/`
  - Type 支援 `Feature`、`BugFix`、`Refactor`、`Docs`、`Chore`

### 📝 Changed
- 更新 README.md：新增 `sdd-skill`、`.specs` 共用規範入口與已安裝規範更新說明
- 將 `source/kiro-specs.md` 從 Kiro-only 規範調整為多 agent 共用 `.specs` 規範
- 更新 package version 至 `1.0.6`

### 🔧 Fixed
- 修正 npm package metadata，避免 publish 時由 npm 自動校正 `bin` 與 `repository.url`

## [1.0.5] - 2026-05-07

### ✨ Added
- 新增 `financial-health-risk` Skill（Financial 分類），Skills 總數從 50 增加至 51 個
  - 支援讀入本地 PDF、PDF URL、財務網頁 URL（自動判斷類型）
  - 六維度財務健康分析：流動性、獲利能力、槓桿/償債、現金流、Altman Z-Score、成長性
  - 附 Python 解析腳本 `extract_financials.py`：針對台灣 TWSE/MOPS 財報格式優化（IFRS 科目代碼精確定位）
  - 附三份 references：指標公式速查手冊、台灣/國際行業基準值、風險評分規則
  - 支援繁體中文與英文雙語財報
  - 輸出含風險儀表板、詳細分析表格、Altman Z-Score、改善建議的 Markdown 報告

### 📝 Changed
- 更新 README.md：新增 Financial 分類區塊，Skills 總數更新為 51 個

## [1.0.4] - 2026-05-07

### ✨ Added
- 新增 12 個領域 Skills，總數從 38 增加至 50 個
- **Dev 分類**（3 個）：`dev-code-reviewer`、`dev-vulnerability-patterns`、`dev-refactoring-catalog`
  - 自動化程式碼審查完整流程（風格、安全性、效能、架構 4 領域並行）
  - CWE Top 25 漏洞模式資料庫（Python/JS/Java/Go）
  - 程式碼重構目錄（Code Smells、SOLID、複雜度指標）
- **SRE 分類**（3 個）：`sre-incident-postmortem`、`sre-rca-methodology`、`sre-sla-impact-calculator`
  - 事故事後分析（Postmortem）完整 7 階段流程
  - 根因分析方法論（5 Whys、Fishbone、Fault Tree）
  - SLA/SLO 影響計算與 Error Budget 管理
- **DevOps 分類**（3 個）：`devops-cicd-pipeline`、`devops-deployment-strategies`、`devops-pipeline-security-gates`
  - CI/CD Pipeline 設計與建置（產出可用 YAML 設定檔）
  - 部署策略目錄（Blue-Green/Canary/Rolling + DORA Metrics）
  - Pipeline 安全閘門設計（SAST/SCA/Container Scan 工具選擇）
- **Presentation 分類**（3 個）：`pres-presentation-designer`、`pres-slide-layout-patterns`、`pres-data-visualization-guide`
  - 簡報設計完整製作流程（故事結構 → 視覺設計 → 講者備稿）
  - 投影片版面模式庫（20 種版面 + 設計 Token）
  - 資料視覺化指南（圖表選擇矩陣 + LATCH + 色彩無障礙）

### 🔗 Changed
- 建立 skills 間的雙向關聯（`sre-cicd-pipeline` ↔ `devops-cicd-pipeline`、`sre-sla-impact-calculator` ↔ `sre-documentation-generation` 等）
- 更新 README.md Skills 總數為 50 個，新增 Dev 與 Presentation 分類區塊

## [1.0.3] - 2026-04-29

### ✨ Added
- 新增 GitHub Copilot Skills 安裝支援（專案層級 `.github/skills/`、使用者層級 `~/.copilot/skills/`）
- 新增 `git-repo-init` Skill：掃描目錄偵測語言與工具，自動產生 .gitignore、LICENSE、README.md 等初始化檔案

### 📝 Changed
- 更新 README.md：Skills 支援 IDE 從 2 個增加為 3 個（Copilot、Kiro、Antigravity）
- 更新 Skills 總數為 38 個

## [1.0.1] - 2026-04-21

### ✨ Added
- 新增會議錄音轉錄技能（meeting-transcriber），支援透過 whisper.cpp 將音訊/視訊轉為結構化會議紀要
- 更新 README.md 技能數量與說明

### 🐛 Fixed
- 修正版本號至 1.0.1

## [1.0.0] - 2026-04-20

### ✨ Added
- 初始版本發布
- 支援 5 種 AI IDE（Copilot、Cursor、Claude Code、Kiro、Antigravity）
- 涵蓋 9 種程式語言規範（Go、Rust、Python、TypeScript、React、Bash、YAML、Helm、Pulumi）
- 內建 37 個領域 Skills
- 支援專案層級與全域安裝
- 提供 `--dry-run` 預覽模式
