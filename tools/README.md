# 更新本庫 README

僅限維護者在可信、無其他寫入者的原始碼倉庫使用。先確認 README 與來源的差異，保留手寫修改的備份。在根目錄執行 `node tools/update-readme.js`，再用 `git diff -- README.md` 檢查語言表及 Skills 清單。此命令不隨 npm 分發，不需要設定自動事件。

語言表對照工具內的語言設定，技能摘要來自各技能的 SKILL.md。兩對 generated 標記需各自獨占一行。標記異常請人工核對版本紀錄，切勿依標題猜測邊界。確認沒有未預期差異後執行回歸測試及 `git diff --check`。
