const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const README = path.join(ROOT, 'README.md');

// ─── 語言規範設定（與 install.js LANG_CONFIG 同步）───
const LANG_CONFIG = {
  go:         { files: '`go-core-minimal.md` / `go-core-extended.md`', glob: '`*.go`, `go.mod`, `go.sum`' },
  bash:       { files: '`bash.md`',        glob: '`*.sh`, `*.bash`' },
  rust:       { files: '`rust.md`',        glob: '`*.rs`, `Cargo.toml`' },
  python:     { files: '`python.md`',      glob: '`*.py`' },
  typescript: { files: '`typescript.md`',  glob: '`*.ts`, `*.tsx`, `*.js`, `*.jsx`' },
  react:      { files: '`react.md`',       glob: '`*.tsx`, `*.jsx`' },
  yaml:       { files: '`yaml.md`',        glob: '`*.yaml`, `*.yml`' },
  helm:       { files: '`helm.md`',        glob: '`Chart.yaml`, `values.yaml`, `templates/**/*.yaml`' },
  pulumi:     { files: '`pulumi.md`',      glob: '`Pulumi.yaml`, `Pulumi.*.yaml`' },
};

// 來源目錄第一層 → README 分類群組
const SKILL_GROUPS = {
  documentation: 'Documentation',
  programming: 'Programming',
  frontend: 'Frontend',
  infrastructure: 'Infrastructure',
  engineering: 'Engineering',
  design: 'Design',
  business: 'Business',
  productivity: 'Productivity',
  language: 'Language',
};
const GROUP_ORDER = ['Documentation', 'Programming', 'Frontend', 'Infrastructure', 'Engineering', 'Design', 'Business', 'Productivity', 'Language', '通用'];

// ─── 讀取 SKILL.md 的 name 與 description ───
function parseSkillMd(skillDir, id) {
  const fp = path.join(skillDir, 'SKILL.md');
  checkFile(fp);
  const content = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) return null;
  const fm = fmMatch[1];

  const nameMatch = fm.match(/^name:\s*(.+)$/m);
  if (!nameMatch) return null;
  const name = nameMatch[1].trim();

  let desc = '';
  const lines = fm.split('\n');
  let i = lines.findIndex(l => l.startsWith('description:'));
  if (i === -1) return { id, name, desc };

  const inline = lines[i].replace(/^description:\s*/, '').replace(/^["']|["']$/g, '').trim();
  if (inline && inline !== '|') {
    // 單行
    desc = inline;
  } else {
    // 多行（| 格式）：收集縮排行直到空行或非縮排行
    const descLines = [];
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].startsWith('  ')) {
        descLines.push(lines[j].trim());
      } else if (lines[j] === '') {
        break;
      } else {
        break;
      }
    }
    desc = descLines.join(' ');
  }

  // 移除 **適用場景** 等補充說明
  desc = desc.replace(/\s*\*\*[^*]+\*\*[\s\S]*$/, '').trim();
  // 截取第一句
  const firstSentence = desc.match(/^([^。.！!？?\n]+[。.！!？?]?)/);
  if (firstSentence) desc = firstSentence[1].trim();

  return { id, name, desc };
}

function discoverSkills(skillsDir) {
  const skills = [];

  function visit(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    if (entries.some(entry => entry.isSymbolicLink())) throw new Error('技能來源不可含連結');
    if (entries.some(entry => entry.isFile() && entry.name === 'SKILL.md')) {
      const id = path.relative(skillsDir, dir).split(path.sep).join('/');
      const skill = parseSkillMd(dir, id);
      if (!skill) throw new Error('技能缺少有效的標頭');
      skills.push(skill);
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) visit(path.join(dir, entry.name));
    }
  }

  if (!fs.lstatSync(skillsDir).isDirectory()) throw new Error('無效的技能根目錄');
  visit(skillsDir);
  if (!skills.length) throw new Error('找不到技能');
  return skills.sort((a, b) => a.id.localeCompare(b.id));
}

// ─── 產生語言規範表格 ───
function buildLangTable() {
  const rows = Object.entries(LANG_CONFIG).map(([lang, cfg]) =>
    `| \`${lang}\` | ${cfg.files} | ${cfg.glob} |`
  );
  return [
    '| 語言 | 規範檔案 | 適用檔案類型 |',
    '|------|---------|-------------|',
    ...rows,
  ].join('\n');
}

// ─── 產生 Skills 清單 ───
function buildSkillsSection() {
  const skillsDir = path.join(ROOT, 'skills');
  // 分組
  const groups = {};
  for (const skill of discoverSkills(skillsDir)) {
    const group = SKILL_GROUPS[skill.id.split('/')[0]] || '通用';
    if (!groups[group]) groups[group] = [];
    groups[group].push(skill);
  }

  const lines = [];
  for (const g of GROUP_ORDER) {
    if (!groups[g]?.length) continue;
    lines.push(`### ${g}`, '');
    lines.push('| Skill ID | 說明 |', '|----------|------|');
    for (const { id, desc } of groups[g]) {
      lines.push(`| \`${id}\` | ${desc} |`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

function checkFile(file) {
  const stat = fs.lstatSync(file, { bigint: true });
  if (!stat.isFile() || stat.nlink !== 1n) throw new Error('來源或目標必須是獨立的一般檔案');
  return stat;
}

// 只認獨立標記行，不能以相似標題推斷手寫內容的邊界。
function render(text) {
  const tags = ['languages:start', 'languages:end', 'skills:start', 'skills:end'];
  const markers = Array.from(text.matchAll(/^<!-- generated:([^\r\n]+) -->(\r?\n|$)/gm));
  if (markers.length !== tags.length || markers.some((m, i) => m[1] !== tags[i])) {
    throw new Error('生成標記缺漏、重複或順序錯誤');
  }
  const [a, b, c, d] = markers;
  function block(start, body) {
    if (body.includes('<!-- generated:')) throw new Error('生成內容含保留標記');
    return (body + '\n').replace(/\n/g, start[2]);
  }
  return text.slice(0, a.index + a[0].length) + block(a, buildLangTable())
    + text.slice(b.index, c.index + c[0].length) + block(c, buildSkillsSection())
    + text.slice(d.index);
}

function main() {
  if (process.cwd() !== ROOT || !fs.lstatSync(path.join(ROOT, 'source')).isDirectory()) {
    throw new Error('請從可信的 ai-rules-kit 根目錄執行');
  }
  const manifest = path.join(ROOT, 'package.json');
  checkFile(manifest);
  if (JSON.parse(fs.readFileSync(manifest, 'utf8')).name !== '@vincent119/ai-rules-kit') {
    throw new Error('套件識別不符');
  }
  for (const { files } of Object.values(LANG_CONFIG)) {
    for (const name of files.matchAll(/`([^`]+)`/g)) checkFile(path.join(ROOT, 'source', name[1]));
  }
  const original = checkFile(README);
  const bytes = fs.readFileSync(README);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes)) throw new Error('README 必須是有效的 UTF-8');
  const next = render(text);
  if (next === text) return;

  // 先完成兩區，再於同一目錄發布，避免短寫破壞原件。
  const temp = path.join(ROOT, '.README-' + require('crypto').randomBytes(12).toString('hex'));
  const fd = fs.openSync(temp, 'wx', Number(original.mode & 0o777n));
  try {
    try {
      fs.writeFileSync(fd, next);
    } finally {
      fs.closeSync(fd);
    }
    const current = checkFile(README);
    if (['dev', 'ino', 'ctimeNs', 'mtimeNs'].some(k => original[k] !== current[k])
        || !bytes.equals(fs.readFileSync(README))) throw new Error('README 已變更，請重新確認');
    fs.renameSync(temp, README);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

try {
  main();
} catch (err) {
  console.error('README 更新失敗：' + err.message);
  process.exitCode = 1;
}
