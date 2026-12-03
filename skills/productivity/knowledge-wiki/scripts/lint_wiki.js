#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

function parseArgs(args) {
  const config = { pages: [], attachments: [], json: false };
  const options = { '--pages-dir': 'pages', '--attachments-dir': 'attachments', '--sources-dir': 'sources', '--index': 'index', '--log': 'log' };
  config.root = args.shift();
  if (!config.root || config.root.startsWith('--')) throw new Error('請指定 Wiki 根目錄與 --pages-dir。');
  while (args.length) {
    const option = args.shift();
    if (option === '--json') { config.json = true; continue; }
    const key = options[option];
    const value = args.shift();
    if (!key || !value || value.startsWith('--')) throw new Error('不支援的參數或缺少值：' + option);
    if (Array.isArray(config[key])) config[key].push(value);
    else {
      if (config[key]) throw new Error('不可重複指定：' + option);
      config[key] = value;
    }
  }
  if (!config.pages.length) throw new Error('至少需要一個 --pages-dir，不猜測知識目錄。');
  return config;
}

function inside(root, file) {
  const rel = path.relative(root, file);
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}

// 保留行數，讓忽略範例後的問題位置仍對應原始文件。
function visibleLines(text) {
  let fence = null;
  let comment = false;
  return text.split(/\r?\n/).map((line) => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      return '';
    }
    let cleaned = '';
    let rest = line;
    while (rest.length) {
      if (comment) {
        const end = rest.indexOf('-->');
        if (end < 0) return cleaned;
        rest = rest.slice(end + 3); comment = false;
      } else {
        const start = rest.indexOf('<!--');
        if (start < 0) { cleaned += rest; break; }
        cleaned += rest.slice(0, start); rest = rest.slice(start + 4); comment = true;
      }
    }
    const opener = cleaned.match(/^ {0,3}(`{3,}|~{3,})/);
    if (opener) { fence = opener[1]; return ''; }
    return cleaned.replace(/(`+)[\s\S]*?\1/g, '');
  });
}

function metadata(text) {
  const fields = {};
  const lines = visibleLines(text);
  let start = lines.findIndex((line) => /^#\s+/.test(line));
  if (start < 0) return fields;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const match = line.match(/^>\s*([A-Za-z-]+):\s*(.*?)\s*$/);
    if (!match) break;
    fields[match[1]] = { value: match[2], line: i + 1 };
  }
  return fields;
}

// 僅處理已宣告支援的行內連結；無法確定時留下待審，不猜路徑。
function linksIn(line) {
  const links = [];
  const pattern = /(!?)\[([^\]\n]*)\]\(/g;
  let match;
  let malformed = false;
  while ((match = pattern.exec(line))) {
    let pos = pattern.lastIndex;
    let depth = 1;
    let angle = false;
    const start = pos;
    for (; pos < line.length; pos++) {
      const char = line[pos];
      if (char === '\\') { pos++; continue; }
      if (char === '<') angle = true;
      if (char === '>') angle = false;
      if (!angle && char === '(') depth++;
      if (!angle && char === ')' && --depth === 0) break;
    }
    if (depth) { malformed = true; break; }
    const raw = line.slice(start, pos).trim();
    const destination = raw.startsWith('<') ? raw.match(/^<([^>]+)>\s*$/) : raw.match(/^(\S+)$/);
    if (!destination) malformed = true;
    else links.push({ href: destination[1].replace(/\\([() ])/g, '$1'), image: !!match[1] });
    pattern.lastIndex = pos + 1;
  }
  return { links, malformed };
}

function lint(config) {
  const root = fs.realpathSync(path.resolve(config.root));
  if (!fs.statSync(root).isDirectory()) throw new Error('Wiki 根目錄不是目錄。');
  const findings = [];
  const unevaluated = new Set(['語意與來源真實性', '外部 URL 存活狀態']);
  const add = (severity, code, file, line, message) => findings.push({ severity, code, file: path.relative(root, file) || '.', line, message });

  function safe(file) {
    if (!inside(root, file)) throw new Error('路徑超出 Wiki 根目錄：' + file);
    let cursor = root;
    for (const part of path.relative(root, file).split(path.sep).filter(Boolean)) {
      cursor = path.join(cursor, part);
      if (fs.existsSync(cursor) || isLink(cursor)) {
        if (fs.lstatSync(cursor).isSymbolicLink()) throw new Error('不追蹤符號連結：' + cursor);
      }
    }
    if (fs.existsSync(file) && !inside(root, fs.realpathSync(file))) throw new Error('實體路徑越界：' + file);
    return file;
  }
  function isLink(file) {
    try { return fs.lstatSync(file).isSymbolicLink(); }
    catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
  }
  function configured(value, directory) {
    if (path.isAbsolute(value)) throw new Error('配置必須是根目錄相對路徑：' + value);
    const file = safe(path.resolve(root, value));
    if (fs.statSync(file).isDirectory() !== directory) throw new Error('配置的檔案／目錄類型不符：' + value);
    return file;
  }
  const pageDirs = config.pages.map((p) => configured(p, true));
  const attachments = config.attachments.map((p) => configured(p, true));
  const sources = config.sources ? configured(config.sources, true) : null;
  const index = config.index ? configured(config.index, false) : null;
  const log = config.log ? configured(config.log, false) : null;
  if (sources && pageDirs.some((dir) => inside(dir, sources) || inside(sources, dir))) throw new Error('來源與知識目錄不可重疊。');

  function walk(dir) {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '.git' || entry.name === '.obsidian' || entry.name === 'AGENTS.md') continue;
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) { add('error', 'SYMLINK', file, null, '未追蹤符號連結。'); unevaluated.add(path.relative(root, file)); continue; }
      safe(file);
      if (entry.isDirectory()) files.push(...walk(file));
      else if (entry.isFile() && /\.md$/i.test(entry.name)) files.push(file);
    }
    return files;
  }
  const pages = [...new Set(pageDirs.flatMap(walk))].filter((p) => p !== index && p !== log && p !== path.join(root, 'wiki-guide.md'));
  const pageSet = new Set(pages);
  const sourceFiles = sources ? walk(sources) : [];
  const referencedSources = new Set();
  const inbound = new Set();
  const indexed = new Set();
  const documents = [...pages, ...(index ? [index] : [])];

  for (const file of documents) {
    const text = fs.readFileSync(file, 'utf8');
    const fields = metadata(text);
    const isPage = pageSet.has(file);
    const modern = fields['Wiki-Format'] && fields['Wiki-Format'].value === 'knowledge-wiki/v1';
    const sourceLine = fields.Sources && fields.Sources.line;
    if (isPage && modern) {
      for (const key of ['Kind', 'Identity', 'Scope', 'Updated', 'Sources']) {
        if (!fields[key] || !fields[key].value) add('error', 'MISSING_FIELD', file, 1, '新格式缺少欄位：' + key);
      }
      if (fields.Kind && !['article', 'synthesis'].includes(fields.Kind.value)) add('error', 'INVALID_KIND', file, fields.Kind.line, 'Kind 僅接受 article 或 synthesis。');
      if (fields.Updated) {
        const date = fields.Updated.value;
        const stamp = Date.parse(date + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date) add('error', 'INVALID_DATE', file, fields.Updated.line, 'Updated 需使用有效日期，不推造歷史日期。');
      }
    } else if (isPage) {
      add('info', 'LEGACY_PAGE', file, null, '舊格式未全面追溯，不要求補 metadata。');
      if (fields['Wiki-Format']) { add('unsupported', 'UNKNOWN_FORMAT', file, fields['Wiki-Format'].line, '未支援的頁面格式。'); unevaluated.add(path.relative(root, file)); }
    }
    let sourceLinks = 0;
    visibleLines(text).forEach((line, offset) => {
      const number = offset + 1;
      if (/!?\[\[|\]\s*\[[^\]]*\]|^ {0,3}\[[^\]]+\]:|<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*|\/?)>/.test(line)) {
        add('unsupported', 'UNSUPPORTED_MARKDOWN', file, number, '參照式連結、Wiki 語法或 HTML 需人工檢查。'); unevaluated.add(path.relative(root, file));
      }
      const parsed = linksIn(line);
      if (parsed.malformed) { add('unsupported', 'UNSUPPORTED_LINK', file, number, '無法可靠解析連結，請人工檢查。'); unevaluated.add(path.relative(root, file)); }
      for (const link of parsed.links) {
        const isSource = number === sourceLine && !link.image;
        if (isSource) sourceLinks++;
        if (/^(?:https?:|mailto:)/i.test(link.href)) {
          if (isSource && modern) add('error', 'SOURCE_NOT_LOCAL', file, number, '新頁來源需引用已保存的本地來源／知識頁。');
          continue;
        }
        if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(link.href)) { add('unsupported', 'UNSUPPORTED_SCHEME', file, number, '未驗證此連結協定。'); continue; }
        const hash = link.href.indexOf('#');
        const destination = hash < 0 ? link.href : link.href.slice(0, hash);
        if (hash >= 0) { add('unsupported', 'ANCHOR_UNCHECKED', file, number, '僅檢查檔案，未驗證片段 anchor。'); unevaluated.add(path.relative(root, file)); }
        let target;
        try {
          const decoded = decodeURIComponent(destination);
          if (decoded.includes('\0')) throw new Error('路徑含無效字元。');
          target = safe(destination ? path.resolve(path.dirname(file), decoded) : file);
        } catch (error) { add('error', 'UNSAFE_LINK', file, number, error.message); continue; }
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) { add('error', 'MISSING_TARGET', file, number, '連結目標不是可讀檔案：' + destination); continue; }
        if (isSource) {
          if (sources && inside(sources, target)) referencedSources.add(target);
          if (modern && fields.Kind && fields.Kind.value === 'article') {
            if (!sources) { add('unsupported', 'SOURCE_SCOPE_UNSET', file, number, '未指定來源範圍，無法驗證來源邊界。'); unevaluated.add('來源範圍'); }
            else if (!inside(sources, target)) add('error', 'SOURCE_OUTSIDE_SCOPE', file, number, 'article 來源超出指定來源目錄。');
          } else if (modern && fields.Kind && fields.Kind.value === 'synthesis' && !pageSet.has(target) && !(sources && inside(sources, target))) {
            add('error', 'SYNTHESIS_SOURCE_SCOPE', file, number, '綜合筆記應引用已納入的知識頁或來源。');
          }
        }
        if (pageSet.has(target) && !link.image) {
          if (file === index) {
            if (indexed.has(target)) add('error', 'DUPLICATE_INDEX', file, number, '同一知識頁有重複索引項目。');
            indexed.add(target);
          } else if (target !== file) inbound.add(target);
        }
        if (link.image && attachments.length && !attachments.some((dir) => inside(dir, target))) add('info', 'UNMANAGED_ATTACHMENT', file, number, '圖片存在，但不在已配置附件目錄內。');
      }
    });
    if (modern && !sourceLinks) add('error', 'MISSING_SOURCE_LINK', file, sourceLine || 1, '新格式需要至少一個 Sources Markdown 連結。');
  }
  for (const file of pages) {
    if (index && !indexed.has(file)) add('error', 'INDEX_MISSING_PAGE', file, null, '已配置索引缺少這份知識頁。');
    if (!inbound.has(file)) add('info', 'ORPHAN_CANDIDATE', file, null, '沒有其他知識頁入向連結；這是候選提示。');
  }
  for (const file of sourceFiles) if (!referencedSources.has(file)) add('info', 'UNREFERENCED_SOURCE', file, null, '尚未被 Sources 欄位引用，需人工判斷是否為待整理資料。');
  return { root, pagesRead: pages.length, indexRead: !!index, logConfigured: !!log, findings, unevaluated: [...unevaluated], semanticVerified: false };
}

function main(args) {
  const json = args.includes('--json');
  try {
    const report = lint(parseArgs(args.slice()));
    const exitCode = report.findings.some((f) => f.severity === 'error' || f.severity === 'unsupported') ? 1 : 0;
    if (json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log('已讀知識頁：' + report.pagesRead + '；只檢查結構，不驗證事實。');
      for (const finding of report.findings) console.log(`${finding.severity} ${finding.code} ${finding.file}:${finding.line || '-'} ${finding.message}`);
      console.log('未評估：' + report.unevaluated.join('、'));
    }
    return exitCode;
  } catch (error) {
    const report = { findings: [{ severity: 'fatal', code: 'INPUT_OR_ACCESS', file: null, line: null, message: error.message }], semanticVerified: false, unevaluated: ['輸入或存取失敗，未完成盤點'] };
    if (json) console.log(JSON.stringify(report, null, 2));
    else console.error('檢查未完成：' + error.message);
    return 2;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { lint, parseArgs };
