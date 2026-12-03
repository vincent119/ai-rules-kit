# 稽核與授權修復

## Audit

唯讀檢查，不寫檔或 log。先交代根目錄、知識／來源／附件及已配置索引，列舉範圍後按需讀取。沒有 raw、索引或 metadata 的舊庫仍可檢查；不要為了工具方便先初始化。

結構工具以已解析配置執行，參數皆為根目錄相對路徑：

```bash
node <skill-dir>/scripts/lint_wiki.js <wiki-root> --pages-dir Notion --sources-dir raw --attachments-dir Resource --attachments-dir assets --json
```

上例只示範配置，不能猜使用者目錄。只傳實際存在且已納入本次檢查的來源／附件目錄；可重複 `--pages-dir` 與 `--attachments-dir`。可選 `--index <file>`、`--log <file>`，未配置不必傳。

工具支援一般行內 Markdown 檔案／圖片連結、角括號包覆的空白路徑、百分比編碼及平衡括號路徑。排除 fenced code、inline code 與 HTML comments。參照式連結、Obsidian wiki-links／嵌入、HTML、片段 anchor、其他未支援格式列待審；不對外部 URL 做連線檢查，也不驗證一般 Markdown 全文語法。

`Wiki-Format: knowledge-wiki/v1` 的新頁檢查 Kind、Identity、Scope、Updated、Sources；只有舊頁缺欄位列資訊。新 article 的來源必須位於已指定 sources 目錄；未指定就列未評估，不猜 raw 路徑。synthesis 可引用庫內來源或知識頁，不保證其事實已被獨立驗證。

JSON 輸出提供 findings（severity、code、file、line、message）、讀取頁數與未評估範圍。未引用來源、孤立頁與舊頁未追溯是候選提示，不是自動錯誤。exit 0 表示本次完成且無結構錯誤（可有資訊）；exit 1 表示錯誤或已遇但未支援語法待審；exit 2 表示輸入／存取失敗。任何退出碼都不能證明語意正確。

再按問題審查語意：來源是否支持主張、適用性、異議、過時內容、真正缺少的交叉關係。機械結果只協助定位，不把可讀連結視為真實性保證，也不把未在原文逐字匹配的推論直接判錯。報告區分已查、未查、結構錯誤、候選與語意待審。

## Repair

只有明確修復要求才寫入，工具本身沒有修復模式。先列出已識別的修改與原定位，保留工作區既有修改。相同檔名唯一匹配只是候選，仍須確認是同一內容／原意才修路徑；多個候選、來源語意不明或跨區域規範衝突則留待決策。

只修授權的連結及既有索引，保留人工註記。新增索引需明確意圖；不能將無全域索引當成需修的錯誤。事實矛盾只報告，不自行改結論、刪頁、移動附件或重寫來源。修改後重查連結及唯讀快照之外的預期差異，回報完成與剩餘項目；有已配置 log 才追加操作紀錄。
