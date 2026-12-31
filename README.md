# ai-rules-kit

將一套可版本控制的 AI 開發規範與領域 skills，安裝到團隊使用的 AI IDE。

本專案把 `skills/` 視為依領域分類的來源；安裝器會依目標 IDE 的能力，產生相容的規則與技能。來源結構不需要為任何單一工具妥協。

- [快速開始](#快速開始)
- [系統需求](#系統需求)
- [支援的 IDE](#支援的-ide)
- [語言規範](#語言規範)
- [Skills 清單](#skills-清單)
- [Engineering Mode](#engineering-mode)
- [通用 Wiki 技能](#通用-wiki-技能)
- [CLI 參考](#cli-參考)
- [貢獻](#貢獻)

## 適用情境

- 團隊希望在每個專案安裝一致的規則與專業 skills。
- 開發者希望以 `--global` 在自己的環境保留常用規則與 skills。
- 同一份 skill 來源需要同時支援保留巢狀結構與只接受單層目錄的 IDE。

它不是執行期外掛或代理框架；它的責任是把儲存在此 repository 的檔案，複製到各 IDE 可辨識的位置。

## 快速開始

在目標專案的根目錄執行：

```bash
# 僅安裝 Codex skills
npx --yes @vincent119/ai-rules-kit --codex --skills
```

Codex 會保留來源的分類路徑，例如：

```text
.codex/skills/documentation/readme/
.codex/skills/frontend/react/react-component-patterns/
```

若要安裝 Kiro 支援的全部元件，執行：

```bash
npx --yes @vincent119/ai-rules-kit --kiro
```

這會安裝 Kiro 的 rules 與 skills；其 skills 目的端會使用扁平名稱。

## 系統需求

- Node.js 14.0.0 或更新版本。
- npm 或 npx。

不需要預先全域安裝此套件，可直接透過 `npx` 執行。

## 核心能力

- 支援 GitHub Copilot、Cursor、Claude Code、Codex、Kiro 與 Antigravity。
- 提供 9 種程式語言或設定檔的規則，以及額外的 commit、PR 規範。
- 提供依領域分類的 skills，CLI 會遞迴探索所有 `SKILL.md`。
- Codex 保留來源的巢狀 skill 路徑；GitHub Copilot、Kiro 與 Antigravity 會扁平化路徑以相容其目的端。
- 支援專案層級、使用者層級、選擇性安裝與 dry run 預覽。

## 運作方式

```mermaid
flowchart LR
    Source[skills/\n分類來源] --> Installer[ai-rules-kit CLI]
    Installer --> Codex[Codex\n保留巢狀路徑]
    Installer --> Flat[Copilot · Kiro · Antigravity\n扁平化技能名稱]
    Installer --> Components[Rules]
```

例如 `programming/go/go-grpc` 是來源 skill 的 canonical ID。安裝到 Codex 時仍使用此層級；安裝到需要單層目的端的 IDE 時則會成為 `programming-go-go-grpc`。因此新增工具或改變工具限制時，只需調整安裝器的 adapter，不必重組來源 repository。

## 支援的 IDE

| IDE | 旗標 | Rules | Skills |
| --- | --- | --- | --- |
| GitHub Copilot（VS Code） | `--copilot`、`--vscode` | 支援 | 支援 |
| Cursor | `--cursor` | 支援 | 不支援 |
| Claude Code | `--claude` | 支援 | 不支援 |
| Codex | `--codex` | 支援 | 支援 |
| Kiro | `--kiro` | 支援 | 支援 |
| Antigravity | `--antigravity` | 支援 | 支援 |

未指定元件旗標時，CLI 會安裝該 IDE 支援的全部元件。指定 `--rules` 或 `--skills` 後，則只安裝明確指定且該 IDE 支援的元件。

## 語言規範

<!-- generated:languages:start -->
| 語言 | 規範檔案 | 適用檔案類型 |
|------|---------|-------------|
| `go` | `go-core-minimal.md` / `go-core-extended.md` | `*.go`, `go.mod`, `go.sum` |
| `bash` | `bash.md` | `*.sh`, `*.bash` |
| `rust` | `rust.md` | `*.rs`, `Cargo.toml` |
| `python` | `python.md` | `*.py` |
| `typescript` | `typescript.md` | `*.ts`, `*.tsx`, `*.js`, `*.jsx` |
| `react` | `react.md` | `*.tsx`, `*.jsx` |
| `yaml` | `yaml.md` | `*.yaml`, `*.yml` |
| `helm` | `helm.md` | `Chart.yaml`, `values.yaml`, `templates/**/*.yaml` |
| `pulumi` | `pulumi.md` | `Pulumi.yaml`, `Pulumi.*.yaml` |
<!-- generated:languages:end -->

額外規範

| 規範 | 選項 | 用途 |
| --- | --- | --- |
| Commit | `--extras commit` | 提供 Conventional Commits 與提交前檢查原則。 |
| Pull Request | `--extras pr` | 提供 PR 描述、審查與合併前檢查原則。 |

## Engineering Mode

### Profiles 選裝組合

在目標專案根目錄選一組預覽。確認落點後移除 `--dry-run` 安裝；若要安裝到使用者層級，預覽和安裝都加上 `--global`。組合名稱只供閱讀，請將完整 ID 清單傳給 `--skills`。選裝不會啟動任務或授權委派。

```bash
# core：單裝 Engineering Mode
npx --yes @vincent119/ai-rules-kit --codex --skills "engineering/agent-development/engineering-mode" --dry-run

# go：加上 Go 進階測試及 API 設計
npx --yes @vincent119/ai-rules-kit --codex --skills "engineering/agent-development/engineering-mode,programming/go/go-testing-advanced,programming/go/go-api-design" --dry-run

# sre：加上根因分析及事故復盤
npx --yes @vincent119/ai-rules-kit --codex --skills "engineering/agent-development/engineering-mode,infrastructure/sre/sre-rca-methodology,infrastructure/sre/sre-incident-postmortem" --dry-run
```

Codex 保留目錄層級。改用 `--copilot`、`--kiro` 或 `--antigravity` 時，安裝器會將完整 ID 轉成扁平目錄名。Cursor 與 Claude Code 不支援此安裝器的 Skills 選裝，會警告並略過。既有舊 ID 仍可使用；只給 `--skills` 而不列 ID 會安裝全部技能。

### 叫用方式

工具發現技能後，可描述目標或指定規格相對目錄及完整任務 ID。以下為各自獨立的示例，假設已獲准讀取 `docs-guide`。

|用途|對話範例|
|---|---|
|只要建議| `$engineering-mode 請分析 Go 測試缺口，先不要執行。` |
|不手填 ID| `$engineering-mode 請在 docs-guide 找出修正 README 重複主標題的任務，列出範圍讓我確認後執行。` |
|只核對任務| `$engineering-mode docs-guide T01` |
|預設 Lite| `$engineering-mode docs-guide T01` 授權執行 T01，只修正 README.md 的重複主標題並驗證。|
|明選 Standard| `$engineering-mode docs-guide T01 Standard` 授權執行 T01，只修正 README.md 的重複主標題並驗證，並授權本輪原生委派 Developer 與獨立 QA。|

只在授權範圍內找任務。唯一匹配經確認及授權後直接執行，多筆先選擇，零筆只建議另行授權建立 SDD 任務。若無法讀取規格，先停止並說明缺口。可一次核准同輪範圍及驗證，委派須另外明示，範圍變更或高風險動作另核。

預期回報包含模式、對應的驗收條件、實際差異、證據、未驗項及下一步。詳見[入口與範例](skills/engineering/agent-development/engineering-mode/SKILL.md)。

局部修訂建議 Lite。若要先確認規格再依結論檢查實作，建議循序 Standard。複雜任務有兩個獨立唯讀問題且已有同類效益證據時，可推薦平行 Standard。兩者都只填 `Standard`，建議不會啟動委派。

例如 `$engineering-mode docs-guide T01 Standard`，授權執行 T01 及本輪原生委派，允許 PM 核對文件授權、Developer 同時核對同版技能落點，彙整後由獨立 QA 驗收。限唯讀，不授權修改或重試。若證據矛盾未解就停止，不能以多數決放行。

Lite 由單一執行者處理，不要求另裝技能。叫用或選模式不代表授權執行或委派。非法模式會停止。Standard 需要宿主支援原生委派、可核實的不同身分與單一寫入者，缺授權或回執時停寫，不自動降級。兩種模式沿用原驗收等級，技能本身不提供隔離、寫入鎖或發布權限。

### 專案驗證與防復發

例如「`$engineering-mode parser T02` 只列出這次修復需要的測試、Lint 和 Build，先不執行」。技能會依專案規範及指令定義說明選取理由。取得授權後先驗受影響測試，再補必要回歸。沒有相關影響時可略過完整建置或效能測試，但專案強制項目與明確要求仍須保留。

修復前後使用同一反例，核對實際命中與斷言。重複問題優先補測，已有等效規則就引用；規則衝突或疑似過時時，依[專案驗證指引](skills/engineering/agent-development/engineering-mode/references/verification.md)處理，不自動改規則。

## Skills 清單

<!-- generated:skills:start -->
### Documentation

| Skill ID | 說明 |
|----------|------|
| `documentation/changelog-generator` | Transform Git commits into user-facing changelogs. |
| `documentation/readme` | 建立、改善或稽核 GitHub 專案的 README。 |
| `documentation/technical-writing` | 建立、改善或稽核 README 以外的技術文件，例如架構文件、操作手冊、教學、ADR 與概念說明。 |

### Programming

| Skill ID | 說明 |
|----------|------|
| `programming/go/go-api-design` | Go API 設計與版本管理：JSON Envelope、Request/Response 模式、API Versioning、 |
| `programming/go/go-ci-tooling` | Go CI/CD 工具配置：Makefile、golangci-lint、GitHub Actions、Docker、測試覆蓋率、 |
| `programming/go/go-configuration` | Go 設定管理最佳實務：Viper 配置、環境變數優先級、Secrets 處理、設定驗證、 |
| `programming/go/go-database` | Go Database Migration 與 ORM 規範：Migration 工具選擇（golang-migrate/goose）、 |
| `programming/go/go-ddd` | Go DDD 架構設計規範：領域驅動設計 (Domain-Driven Design)、Bounded Context（限界上下文）、 |
| `programming/go/go-dependency-injection` | Go 依賴注入模式與工具：Interface 設計、Constructor Pattern、Uber Fx/Wire 使用、 |
| `programming/go/go-domain-events` | Go Domain Events 實作：事件定義、發布模式、Event Bus、Outbox Pattern、冪等處理、 |
| `programming/go/go-examples` | Go 實作範例庫：完整的 HTTP Client、Repository Pattern、Use Case、Handler、 |
| `programming/go/go-graceful-shutdown` | Go 優雅關機（Graceful Shutdown）模式：Signal 處理、HTTP Server shutdown、gRPC GracefulStop、 |
| `programming/go/go-grpc` | Go gRPC 完整實作規範：Proto 檔案管理、Buf 使用、Interceptor 設計、健康檢查協議、 Deadline 與 Context 處理、錯誤代碼映射、優雅關機（GracefulStop）。 |
| `programming/go/go-http-advanced` | Go HTTP 進階實作：Transport 重用與配置、重試策略與指數退避、Body 重播機制、 |
| `programming/go/go-observability` | Go 可觀測性規範：結構化日誌（zap/slog）、Prometheus Metrics 規範、OpenTelemetry 整合、 |
| `programming/go/go-testing-advanced` | Go 進階測試策略：Table-driven tests 進階模式、Mocking 策略（uber-go/mock）、 |
| `programming/rust/rust-api-design` | Rust API 設計模式。 |
| `programming/rust/rust-async-concurrency` | Rust 非同步與並行模式。 |
| `programming/rust/rust-error-handling` | Rust 錯誤處理模式。 |
| `programming/rust/rust-project-structure` | Rust 專案目錄結構。 |
| `programming/rust/rust-safety-performance` | Rust 安全性與效能最佳實踐。 |
| `programming/rust/rust-testing` | Rust 測試策略。 |

### Frontend

| Skill ID | 說明 |
|----------|------|
| `frontend/react/react-component-patterns` | React 元件設計模式。 |
| `frontend/react/react-hooks-state` | React Hooks 與狀態管理模式。 |
| `frontend/react/react-performance` | React 效能最佳化模式。 |
| `frontend/react/react-project-structure` | React 專案目錄結構。 |

### Infrastructure

| Skill ID | 說明 |
|----------|------|
| `infrastructure/aws/eks-ami` | 查詢 Amazon EKS 專用 AMI (AL2023 x86_64)。 |
| `infrastructure/devops/devops-cicd-pipeline` | CI/CD Pipeline 設計、建置、監控與最佳化完整流程。 |
| `infrastructure/devops/devops-deployment-strategies` | 部署策略目錄。 |
| `infrastructure/devops/devops-pipeline-security-gates` | CI/CD Pipeline 安全閘門設計指南。 |
| `infrastructure/devops/devops-runbooks` | Operational runbook and procedure documentation specialist. |
| `infrastructure/kubernetes/debug` | Kubernetes troubleshooting workflow - Pod status, logs, events, exec, and resource monitoring. |
| `infrastructure/sre/sre-cicd-pipeline` | CI/CD Pipeline 文件產生器。 |
| `infrastructure/sre/sre-documentation-generation` | SRE 文件產生器。 |
| `infrastructure/sre/sre-incident-postmortem` | 事故事後分析（Postmortem）完整流程。 |
| `infrastructure/sre/sre-rca-methodology` | 根因分析（RCA）方法論詳細指南。 |
| `infrastructure/sre/sre-sla-impact-calculator` | 基於 SLA/SLO 量化評估事故影響的計算模型與業務影響矩陣。 |
| `infrastructure/sre/sre-vpc-architecture` | AWS VPC 架構文件產生器。 |

### Engineering

| Skill ID | 說明 |
|----------|------|
| `engineering/agent-development/engineering-mode` | 明確叫用後依既有 SDD 核對任務、驗證與證據。 |
| `engineering/agent-development/sdd-skill` | SDD（Spec Driven Development）工作流程。 |
| `engineering/agent-development/skill-creator` | Guide for creating effective skills. |
| `engineering/code-quality/dev-code-reviewer` | 自動化程式碼審查完整流程。 |
| `engineering/code-quality/dev-refactoring-catalog` | 程式碼重構目錄。 |
| `engineering/security/dev-vulnerability-patterns` | 程式碼漏洞模式資料庫。 |
| `engineering/testing/test-coverage` | Run tests with coverage reports for Go, Python, and Node. |
| `engineering/workflow/git-repo-init` | Git repo 初始化範本產生器。 |
| `engineering/workflow/release-workflow` | Standard release workflow - Test, tag, push. |

### Design

| Skill ID | 說明 |
|----------|------|
| `design/presentation/pres-data-visualization-guide` | 資料視覺化圖表選擇指南與資訊架構設計。 |
| `design/presentation/pres-presentation-designer` | 簡報設計完整製作流程。 |
| `design/presentation/pres-slide-layout-patterns` | 投影片版面模式庫。 |
| `design/ui/ui-component-guidelines` | UI 元件設計規範。 |
| `design/ui/ui-design-principles` | UI 設計原則。 |
| `design/ui/ui-design-tokens` | Design Token 管理。 |

### Business

| Skill ID | 說明 |
|----------|------|
| `business/financial-health-risk` | 財務健康風險分析完整流程。 |

### Productivity

| Skill ID | 說明 |
|----------|------|
| `productivity/knowledge-wiki` | 建立或維護使用者指定的 Markdown Wiki；用於匯入來源、整理跨頁知識、依 Wiki 引用問答、唯讀稽核及授權修復。 |
| `productivity/meeting-transcriber` | 會議錄音轉會議紀要。 |

### Language

| Skill ID | 說明 |
|----------|------|
| `language/english-tutor` | 以繁體中文教學與分析英文字詞、片語、句型、完整句、文法、語感、表達差異、英文修正與知識筆記；僅在使用者有明確英語學習、分析、修正或知識整理意圖時使用。 |
<!-- generated:skills:end -->

## 通用 Wiki 技能

`knowledge-wiki` 將指定來源整理成可追溯的 Markdown 知識頁，支援既有 Obsidian 分類與附件。不要求搬移舊筆記、全面補 metadata，或建立全域索引與 log。

在目標專案安裝：

```bash
npx --yes @vincent119/ai-rules-kit --codex --skills productivity/knowledge-wiki
```

Codex 專案安裝位置為 `.codex/skills/productivity/knowledge-wiki/`。安裝完成後，向 agent 指定 Wiki 根目錄與操作，例如：

```text
使用 knowledge-wiki，依我指定的 Wiki 回答問題，只讀不要寫入。
使用 knowledge-wiki，把我提供的來源整理到指定 Wiki，沿用現有分類。
使用 knowledge-wiki，稽核指定 Wiki 的連結與來源，只回報問題。
```

| 操作 | 用途 | 寫入邊界 |
| --- | --- | --- |
| Initialize | 明確建立已指定的 Wiki | 只補缺少的必要結構 |
| Ingest | 匯入來源或保存已確認知識 | 來源、相關頁及已配置的索引／log |
| Query | 根據 Wiki 引用問答 | 唯讀，不記 log |
| Audit | 檢查連結、來源與知識品質 | 唯讀，不自動修復 |
| Repair | 修復已確認的結構問題 | 明確授權的連結與索引，不改寫事實或刪頁 |

例如既有庫以 `Notion/` 放知識、`Resource/` 放附件，可沿用原結構；未來匯入新來源時才建立選定的來源層。實際目錄依使用者與專案約定，技能安裝目錄不存放私人知識內容。

若要單獨執行唯讀結構檢查，在安裝技能的專案中執行，將 `/path/to/wiki` 換成實際位置；`Notion` 也應換成該庫的知識目錄：

```bash
node .codex/skills/productivity/knowledge-wiki/scripts/lint_wiki.js /path/to/wiki --pages-dir Notion --json
```

來源、附件、索引與 log 參數依實際配置選用，見[維護指引](skills/productivity/knowledge-wiki/references/maintenance.md)。退出碼 `0` 表示無結構錯誤，`1` 表示有錯誤或未支援語法待審，`2` 表示輸入／存取失敗；工具不驗證事實正確性，也不驗證 Mermaid 渲染。

新知識頁包含摘要與核心知識，其餘章節按需裁減。架構圖、流程圖、時序圖與狀態圖需有來源依據，設計提案須明列假設，詳見[圖解指引](skills/productivity/knowledge-wiki/references/diagrams.md)。

## CLI 參考

基本格式：

```bash
npx @vincent119/ai-rules-kit --<ide> [選項]
```

| 選項 | 說明 |
| --- | --- |
| `--copilot`、`--vscode`、`--cursor`、`--claude`、`--codex`、`--kiro`、`--antigravity` | 選擇目標 IDE。 |
| `--rules` | 只安裝 rules。 |
| `--skills [ids]` | 安裝全部 skills；提供以逗號分隔的 canonical ID 時，僅安裝指定 skills。 |
| `--all` | 安裝目標 IDE 支援的全部元件。 |
| `--global` | 安裝到使用者層級。 |
| `--lang <名稱>` | 指定語言規範，可用逗號分隔多個名稱。 |
| `--mode <minimal\|extended>` | 選擇語言規範模式。 |
| `--extras <commit,pr>` | 加入額外規範。 |
| `--dry-run` | 列出預計建立或略過的檔案，不寫入磁碟。 |
| `--help`、`-h` | 顯示完整說明。 |

使用 `--skills list` 可列出目前可安裝的 skill canonical ID：

```bash
npx --yes @vincent119/ai-rules-kit --codex --skills list
```

## 常用操作

預覽 Codex skills 安裝結果：

```bash
npx --yes @vincent119/ai-rules-kit --codex --skills --dry-run
```

只安裝 README 與 React 元件模式 skills：

```bash
npx --yes @vincent119/ai-rules-kit --codex --skills "documentation/readme,frontend/react/react-component-patterns"
```

安裝到使用者層級：

```bash
npx --yes @vincent119/ai-rules-kit --codex --global --skills
```

更新前請以相同選項加上 `--dry-run` 預覽。包含 `AGENTS.md`、`CLAUDE.md` 在內，缺檔才建立，相同內容略過，差異整批拒絕。依衝突清單將自訂內容備份至目標外，人工比對後移出衝突檔或縮小選取，再預覽及重試。執行中失敗即停，請核對已建立項目與殘件，不會自動回復或清除舊檔。

若目前就在本 repository 原始碼目錄，直接執行本地入口可避免 `npx` 選到同名本地套件而找不到指令：

```bash
node cli/install.js --codex --skills productivity/knowledge-wiki --dry-run
```

## Skill ID 與目的端路徑

Skill 的 canonical ID 是 `skills/` 下、含有 `SKILL.md` 之目錄的相對路徑。例如：

```text
skills/documentation/readme/SKILL.md
→ documentation/readme
```

| 目標類型 | `documentation/readme` 的安裝結果 |
| --- | --- |
| Codex | `.codex/skills/documentation/readme/` |
| GitHub Copilot | `.github/skills/documentation-readme/` |
| Kiro | `.kiro/skills/documentation-readme/` |
| Antigravity | `.agent/skills/documentation-readme/` |

為了相容舊指令，`aws-eks-ami` 與 `k8s-debug` 仍可作為 `infrastructure/aws/eks-ami`、`infrastructure/kubernetes/debug` 的別名使用。

## 安裝範圍

| 範圍 | 用法 | 適用情境 |
| --- | --- | --- |
| 專案層級 | 預設 | 在目前工作目錄建立 IDE 對應的設定目錄，適合提交給團隊共同使用。 |
| 使用者層級 | `--global` | 安裝到使用者設定目錄，適合個人預設。 |

## Rules 模式

`minimal` 是 GitHub Copilot、Claude Code 與 Codex 的預設模式；其餘 IDE 預設為 `extended`。目前兩種模式僅影響 Go 規範的內容範圍，其他語言規範相同。

## 舊版 Hook 遷移

v2 安裝器不再分發或啟用 README 維護工具。單用或混用 `--hooks` 都會在安裝前退出，退出碼為 1。升級不會停用、清理或更新既有引用。

1. 暫停相關自動化，備份自訂設定及腳本。共用、改名或來源不明時保留原件，先請維護者核對。
2. Claude Code 使用者檢查 `.claude/settings.json` 的 `PostToolUse`／`Write`，只停用指向 `.claude/hooks/update-readme/script/update-readme.js` 的處理器，保留同群組其他設定。
3. Kiro 使用者分別停用 `.kiro/hooks/update-readme.kiro.hook` 和 `.kiro/agents/update-readme.json` 的對應事件。確認所有引用均已停用，再人工決定是否清理 `.kiro/hooks/update-readme/` 或 Claude 的舊腳本。
4. 原先只安裝 Hook 的工作請取消整個步驟。只刪掉旗標可能變成預設全裝。仍需規則或技能時，明選支援的元件，先加 `--dry-run` 核對路徑，再安裝並重新預覽。遇到問題先保持停用，核對備份後人工恢復自訂內容。

## 貢獻

規則放在 `source/`，技能放在 `skills/<領域>/<skill>/SKILL.md`。本庫維護者可依原始碼倉庫的 `tools/README.md` 更新生成區段。

## 版本與授權

套件發布於 [npm](https://www.npmjs.com/package/@vincent119/ai-rules-kit)，原始碼位於 [GitHub](https://github.com/vincent119/ai-rules-kit)。授權條款為 [MIT](LICENSE)。
