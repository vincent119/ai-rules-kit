#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const os = require('os');

// ─── IDE 設定對照表 ───
const IDE_CONFIG = {
  copilot: {
    name: 'GitHub Copilot (VS Code)',
    supportsSkills: true,
    skillLayout: 'flatten',
    project: {
      global: '.github/copilot-instructions.md',
      rules: '.github/instructions',
      skills: '.github/skills',
      ext: '.instructions.md',
    },
    user: {
      rules: path.join(os.homedir(), '.copilot', 'instructions'),
      skills: path.join(os.homedir(), '.copilot', 'skills'),
      ext: '.instructions.md',
    },
  },
  cursor: {
    name: 'Cursor',
    supportsSkills: false,
    project: {
      rules: '.cursor/rules',
      ext: '.mdc',
    },
    user: {
      rules: path.join(os.homedir(), '.cursor', 'rules'),
      ext: '.mdc',
    },
  },
  claude: {
    name: 'Claude Code',
    supportsSkills: false,
    project: {
      global: 'CLAUDE.md',
      rules: '.claude/rules',
      ext: '.md',
    },
    user: {
      global: path.join(os.homedir(), '.claude', 'CLAUDE.md'),
      rules: path.join(os.homedir(), '.claude', 'rules'),
      ext: '.md',
    },
  },
  codex: {
    name: 'Codex',
    supportsSkills: true,
    skillLayout: 'preserve',
    project: {
      global: 'AGENTS.md',
      rules: '.codex/rules',
      skills: '.codex/skills',
      ext: '.md',
    },
    user: {
      global: path.join(os.homedir(), '.codex', 'AGENTS.md'),
      rules: path.join(os.homedir(), '.codex', 'rules'),
      skills: path.join(os.homedir(), '.codex', 'skills'),
      ext: '.md',
    },
  },
  kiro: {
    name: 'Kiro',
    supportsSkills: true,
    skillLayout: 'flatten',
    project: {
      rules: '.kiro/steering',
      skills: '.kiro/skills',
      ext: '.md',
    },
    user: {
      rules: path.join(os.homedir(), '.kiro', 'steering'),
      skills: path.join(os.homedir(), '.kiro', 'skills'),
      ext: '.md',
    },
  },
  antigravity: {
    name: 'Antigravity',
    supportsSkills: true,
    skillLayout: 'flatten',
    project: {
      global: '.gemini/GEMINI.md',
      rules: '.agent/rules',
      skills: '.agent/skills',
      ext: '.md',
    },
    user: {
      global: path.join(os.homedir(), '.gemini', 'GEMINI.md'),
      rules: path.join(os.homedir(), '.agent', 'rules'),
      skills: path.join(os.homedir(), '.agent', 'skills'),
      ext: '.md',
    },
  },
};

// ─── 顏色 ───
const C = {
  r: '\x1b[0m', red: '\x1b[31m', grn: '\x1b[32m',
  ylw: '\x1b[33m', blu: '\x1b[34m', cyn: '\x1b[36m',
};
function log(msg, c) { console.log(`${C[c] || ''}${msg}${C.r}`); }

// ─── 語言設定對照表 ───
const LANG_CONFIG = {
  go: {
    minimal: 'go-core-minimal.md',
    extended: 'go-core-extended.md',
    glob: '**/*.go,**/go.mod,**/go.sum',
  },
  bash: {
    minimal: 'bash.md',
    extended: 'bash.md',
    glob: '**/*.sh,**/*.bash',
  },
  rust: {
    minimal: 'rust.md',
    extended: 'rust.md',
    glob: '**/*.rs,**/Cargo.toml',
  },
  python: {
    minimal: 'python.md',
    extended: 'python.md',
    glob: '**/*.py',
  },
  typescript: {
    minimal: 'typescript.md',
    extended: 'typescript.md',
    glob: '**/*.ts,**/*.tsx,**/*.js,**/*.jsx',
  },
  yaml: {
    minimal: 'yaml.md',
    extended: 'yaml.md',
    glob: '**/*.yaml,**/*.yml',
  },
  helm: {
    minimal: 'helm.md',
    extended: 'helm.md',
    glob: '**/Chart.yaml,**/values.yaml,**/templates/**/*.yaml',
  },
  pulumi: {
    minimal: 'pulumi.md',
    extended: 'pulumi.md',
    glob: '**/Pulumi.yaml,**/Pulumi.*.yaml',
  },
  react: {
    minimal: 'react.md',
    extended: 'react.md',
    glob: '**/*.tsx,**/*.jsx',
  },
};

// 只有已去敏的計畫診斷可送往 CLI。
class PlanError extends Error {}

// ─── 參數解析 ───
function parseInstallArgs(argv) {
  const tokens = [];
  let dryRun = false;
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === '--dry-run') dryRun = true;
    const token = { index, flag };
    if (['--lang', '--mode', '--extras', '--skills'].includes(flag) &&
        index + 1 < argv.length && !argv[index + 1].startsWith('-')) {
      token.value = argv[++index];
    }
    tokens.push(Object.freeze(token));
  }
  return Object.freeze({ dryRun, tokens: Object.freeze(tokens) });
}

function validSkillId(id) {
  return !id.includes('\\') && !/^[a-z]:/i.test(id) &&
    id.split('/').every(part => part.trim() && part !== '.' && part !== '..');
}

function validateArguments(parsed) {
  const errors = [];
  const tools = [];
  const explicit = new Set();
  const queries = new Set();
  const skillLists = [];
  const values = {};
  let global = false;
  let all = false;
  for (const token of parsed.tokens) {
    const { index, flag, value } = token;
    const key = flag.slice(2);
    const reject = reason => errors.push({ index, reason, channel: 'stderr' });
    if (flag === '--hooks') {
      reject('--hooks 已移除。請取消舊 Hook 安裝步驟，先停用既有引用，參閱 README 的「舊版 Hook 遷移」。');
      break;
    }
    if (flag === '--help' || flag === '-h') queries.add('help');
    else if (flag === '--global') global = true;
    else if (flag === '--all') all = true;
    else if (flag === '--dry-run') continue;
    else if (flag === '--rules') explicit.add(key);
    else if (flag === '--vscode' || (flag.startsWith('--') && Object.prototype.hasOwnProperty.call(IDE_CONFIG, key))) {
      tools.push({ index, ide: flag === '--vscode' ? 'copilot' : key });
    } else if (['--lang', '--mode', '--extras', '--skills'].includes(flag)) {
      if (key === 'skills') explicit.add(key);
      if (value === undefined) {
        if (key !== 'skills') reject(flag + ' 缺值');
        continue;
      }
      // 避免換行或定位字元被 trim 消去後成為合法查詢。
      if (/\p{Cc}/u.test(value)) {
        reject(flag + ' 值無效');
        continue;
      }
      const list = value.split(',').map(item => item.trim());
      if ((key === 'lang' || key === 'skills') && list.length === 1 && list[0] === 'list') {
        queries.add(key);
        continue;
      }
      if (list.some(item => !item || item === 'list') ||
          (key === 'lang' && list.some(item => !Object.prototype.hasOwnProperty.call(LANG_CONFIG, item))) ||
          (key === 'mode' && (list.length !== 1 || !['minimal', 'extended'].includes(list[0]))) ||
          (key === 'extras' && list.some(item => !['commit', 'pr'].includes(item))) ||
          (key === 'skills' && !list.every(validSkillId))) {
        reject(flag + ' 值無效');
        continue;
      }
      values[key] = [...new Set(list)];
      if (key === 'skills') skillLists.push({ index, ids: values.skills });
    } else reject('未知參數');
  }
  return Object.freeze({ ...parsed, errors, tools, explicit, queries, skillLists, values, global, all });
}

function resolveCapabilities(input, ide) {
  const { explicit, all, values } = input;
  const tool = IDE_CONFIG[ide];
  const supported = { rules: true, skills: tool.supportsSkills };
  const components = Object.keys(supported).filter(key =>
    supported[key] && (all || !explicit.size || explicit.has(key)));
  const skipped = [...explicit].filter(key => !supported[key]);
  const mode = values.mode ? values.mode[0] :
    (['copilot', 'claude', 'codex'].includes(ide) ? 'minimal' : 'extended');
  const sources = {};
  if (components.includes('rules')) {
    const langs = values.lang || Object.keys(LANG_CONFIG);
    sources.rules = ['global.md', ...langs.map(lang => LANG_CONFIG[lang][mode])];
    for (const extra of values.extras || []) {
      sources.rules.push(extra === 'commit' ? 'commit-message.md' : 'pull-request.md');
    }
    if (ide === 'kiro' || ide === 'codex') sources.rules.push('kiro-specs.md');
  }
  if (components.includes('skills')) sources.skills = { ids: values.skills || null, resources: true };
  return { ide, mode, components, skipped, sources };
}

// 清單由呼叫者提供。未核對的子集不得取得寫入資格。
function resolveInstallIntent(input, catalog) {
  const { tools, queries, errors, dryRun, skillLists } = input;
  const warnings = [];
  const finish = (kind, detail = {}) => Object.freeze({
    input, kind, dryRun, warnings, ...detail,
    code: kind === 'error' ? 1 : 0,
    writeBlocked: dryRun || kind !== 'install',
  });
  if (errors.length) return finish('error', { error: errors.find(e => e.reason.startsWith('--hooks')) || errors[0] });
  const ide = tools.length && tools[tools.length - 1].ide;
  if (tools.some(tool => tool.ide !== ide)) warnings.push({ channel: 'stderr', reason: '多個 IDE，採最後指定' });
  const query = ['help', 'lang', 'skills'].find(key => queries.has(key));
  if (query) return finish('query', { query, sources: query === 'skills' ? { skills: { markersOnly: true } } : {} });
  if (!tools.length) return finish('error', { error: { reason: '請指定 IDE', channel: 'stdout' } });
  const selection = resolveCapabilities(input, ide);
  for (const key of selection.skipped) {
    warnings.push({ channel: 'stderr', reason: '略過不支援項目 ' + key });
  }
  if (!selection.components.length) return finish('empty', selection);
  if (selection.sources.skills && skillLists.length) {
    if (!catalog) return finish('pending', selection);
    for (const { index, ids } of skillLists) {
      try {
        selection.sources.skills.ids = resolveSelectedSkills(catalog, ids.join(',')).map(skill => skill.id);
      } catch (err) {
        // 只沿用既有的公開技能診斷，不轉送未預期的例外內容。
        if (/^(找不到 Skill "|Skill 名稱 ")/.test(err.message)) {
          return finish('error', { error: { index, reason: err.message, channel: 'stdout' } });
        }
        return finish('error', { error: { index, reason: '技能清單無法驗證', channel: 'stderr' } });
      }
    }
  }
  return finish('install', selection);
}

function showHelp() {
  console.log(`
${C.blu}ai-rules-kit - AI 開發規範安裝工具${C.r}

${C.ylw}用法：${C.r}
  npx @vincent119/ai-rules-kit --<ide> [選項]

${C.ylw}IDE 選項：${C.r}
  --copilot, --vscode   GitHub Copilot (VS Code / JetBrains)
  --cursor              Cursor
  --claude              Claude Code
  --codex               Codex
  --kiro                Kiro
  --antigravity         Antigravity (Google)

${C.ylw}安裝項目（預設全部）：${C.r}
  --rules               只安裝語言規範
  --skills              只安裝 Skills
  --all                 安裝全部（rules + skills）

${C.ylw}範圍：${C.r}
  (預設)                安裝到目前專案 (project level)
  --global              安裝到使用者目錄

${C.ylw}其他選項：${C.r}
  --mode <minimal|extended>   規範版本（預設：copilot/claude/codex=minimal, 其他=extended）
  --lang <go|bash|rust|...>   語言規範（預設：全部，逗號分隔）
  --skills <names>            只安裝指定 Skills（逗號分隔）
  --extras "commit,pr"        額外規範（commit-message, pull-request）
  --dry-run                   預覽安裝路徑，不實際寫入
  --help, -h                  顯示說明

${C.ylw}範例：${C.r}
  npx @vincent119/ai-rules-kit --kiro
  npx @vincent119/ai-rules-kit --kiro --rules --lang "go,rust"
  npx @vincent119/ai-rules-kit --codex --skills
  npx @vincent119/ai-rules-kit --kiro --global --rules
`);
}

// ─── 檔案操作 ───
// 保留分類搬遷前的公開選取名稱，避免既有安裝指令失效。
const LEGACY_SKILL_IDS = {
  'aws-eks-ami': 'infrastructure/aws/eks-ami',
  'k8s-debug': 'infrastructure/kubernetes/debug',
};

function resolveSelectedSkills(skills, requested) {
  if (!requested) return skills;

  const selected = [];
  for (const value of requested.split(',').map(item => item.trim()).filter(Boolean)) {
    const byId = skills.find(skill => skill.id === value);
    if (byId) {
      selected.push(byId);
      continue;
    }

    const legacyId = Object.prototype.hasOwnProperty.call(LEGACY_SKILL_IDS, value) && LEGACY_SKILL_IDS[value];
    if (legacyId) {
      const legacySkill = skills.find(skill => skill.id === legacyId);
      if (legacySkill) {
        selected.push(legacySkill);
        continue;
      }
    }

    const byName = skills.filter(skill => skill.name === value);
    if (byName.length === 1) {
      selected.push(byName[0]);
      continue;
    }

    if (byName.length > 1) {
      throw new PlanError(`Skill 名稱 "${value}" 不明確，請改用完整 ID：${byName.map(skill => skill.id).join(', ')}`);
    }

    throw new PlanError(`找不到 Skill "${value}"。可使用 --skills list 查看完整 ID。`);
  }

  return [...new Map(selected.map(skill => [skill.id, skill])).values()];
}

function skillDestination(skillsDest, skill, layout) {
  if (layout === 'preserve') return path.join(skillsDest, ...skill.id.split('/'));
  if (layout === 'flatten') return path.join(skillsDest, skill.id.split('/').join('-'));
  throw new PlanError(`不支援的 Skill 目錄策略：${layout}`);
}

function ensureUniqueSkillDestinations(skills, skillsDest, layout) {
  const destinations = new Map();
  for (const skill of skills) {
    const dest = skillDestination(skillsDest, skill, layout);
    const existing = destinations.get(dest);
    if (existing && existing.id !== skill.id) {
      throw new PlanError(`Skill 輸出目錄衝突：${existing.id} 與 ${skill.id} 都會寫入 ${dest}`);
    }
    destinations.set(dest, skill);
  }
  return destinations;
}

function wrapFrontmatter(ide, content, type, glob) {
  switch (ide) {
    case 'copilot':
      if (type === 'global') return `---\napplyTo: "**"\n---\n\n${content}`;
      return `---\napplyTo: "${glob}"\n---\n\n${content}`;
    case 'cursor':
      if (type === 'global') return `---\nglobs: "**/*"\nalwaysApply: true\n---\n\n${content}`;
      return `---\nglobs: "${glob}"\nalwaysApply: true\n---\n\n${content}`;
    case 'claude':
    case 'codex':
      return content;
    case 'kiro':
      if (type === 'global') return `---\ninclusion: always\n---\n\n${content}`;
      const patterns = glob.split(',').map(g => `  - '${g.trim()}'`).join('\n');
      return `---\ninclusion: always\nfilePatterns:\n${patterns}\n---\n\n${content}`;
    case 'antigravity':
      return content;
    default:
      return content;
  }
}

function ruleFilename(ide, name, config) {
  return `${name}${config.ext || '.md'}`;
}

function showLangList() {
  log('支援的語言規範：', 'blu');
  for (const [name, conf] of Object.entries(LANG_CONFIG)) {
    log(`  ${name.padEnd(14)} ${conf.glob}`, 'r');
  }
}

// POSIX 擁有者即使當下沒有寫入位元，仍能自行改權並置換子項。
function checkDestinationDirectory(st) {
  if (process.platform === 'win32') return;
  if (st.mode & 0o022n) throw new PlanError('目的目錄可由其他身分寫入');
  if (st.uid !== 0n && st.uid !== BigInt(process.geteuid())) {
    throw new PlanError('無法信任目的目錄擁有者');
  }
}

// anchor 是呼叫者已固定的實體根。scope 為精確入口或元件根，不能由待驗的子項推導。
function inspectBoundary(anchor, scope, relative, type, role = 'source') {
  const reject = reason => { throw new PlanError(reason); };
  const valid = name => name && name !== '.' && name !== '..' && !/[\\/:\p{Cc}\uFFFD]/u.test(name) &&
    (process.platform !== 'win32' || (!/[. ]$|[<>"|?*]/.test(name) &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)));
  const scopeParts = scope.split('/');
  const parts = relative.split('/');
  const resource = role === 'source' && type === 'resource';
  if (!['source', 'destination', 'entry'].includes(role) ||
      (role === 'entry' && (relative !== scope || type !== 'file')) ||
      !path.isAbsolute(anchor) || path.resolve(anchor) !== anchor ||
      (!resource && !['file', 'directory'].includes(type)) || !scopeParts.every(valid) || !parts.every(valid) ||
      !scopeParts.every((name, i) => parts[i] === name)) reject('路徑超出允許範圍');

  function metadata(file, optional) {
    let st;
    try {
      st = fs.lstatSync(file, { bigint: true });
    } catch (err) {
      if (optional && err.code === 'ENOENT') return null;
      reject(err.code === 'ENOENT' ? '缺少必要節點或連結失效' : '無法取得節點身分');
    }
    if (typeof st.ino !== 'bigint' || !st.ino || !st.nlink || typeof st.dev !== 'bigint') {
      reject('無法確認卷或檔案身分');
    }
    const kind = st.isDirectory() ? 'directory' : st.isFile() ? 'file' : st.isSymbolicLink() ? 'link' : null;
    if (!kind) reject('拒絕特殊檔案');
    if (kind !== 'directory' && st.nlink !== 1n) reject('無法確認多重連結歸屬');
    if (role !== 'source' && kind === 'directory') checkDestinationDirectory(st);
    return { file, kind, uid: st.uid, device: st.dev, id: st.dev + ':' + st.ino, mode: st.mode,
      size: st.size, mtime: st.mtimeNs, ctime: st.ctimeNs };
  }

  const root = metadata(anchor, false);
  if (root.kind !== 'directory') reject('實體根必須是目錄');
  const nodes = [root];
  const stack = [root];
  const links = new Set();
  const ancestors = new Set();
  const base = path.join(anchor, ...scopeParts).split(path.sep);

  // 不先正規化連結內容，否則會抹掉越界後再返回的跳段。
  function walk(segments, throughLink) {
    for (let i = 0; i < segments.length; i++) {
      const name = segments[i];
      const parent = stack[stack.length - 1];
      if (!throughLink) ancestors.add(parent.id);
      if (parent.kind !== 'directory') reject('祖先不是目錄');
      if (throughLink && (name === '.' || !name)) continue;
      if (throughLink && name === '..') {
        if (stack.length <= scopeParts.length + 1) reject('連結越界');
        stack.pop();
        continue;
      }
      if (!valid(name)) reject('連結路徑無法判定');
      const file = path.join(parent.file, name);
      const node = metadata(file, role !== 'source' && !throughLink);
      if (!node) return path.join(parent.file, ...segments.slice(i));
      if (node.device !== root.device) reject('拒絕跨卷');
      nodes.push(node);
      if (node.kind !== 'link') {
        stack.push(node);
        continue;
      }
      if (stack.length <= scopeParts.length) reject('連結範圍衝突，允許根或祖先不可重新導向');
      if (links.has(node.id) || links.size >= 40) reject('連結循環或超過上限');
      links.add(node.id);
      try {
        node.target = fs.readlinkSync(file);
      } catch {
        reject('無法確認連結目標');
      }
      const target = node.target;
      if (!target || (process.platform === 'win32' && !path.isAbsolute(target) && target.includes(':'))) {
        reject('無法確認連結目標');
      }
      let steps = target.split(path.sep);
      if (path.isAbsolute(target)) {
        if (!base.every((part, index) => steps[index] === part)) reject('連結越界或無法確認 junction');
        stack.length = scopeParts.length + 1;
        steps = steps.slice(base.length);
      }
      walk(steps, true);
      if (!throughLink && ancestors.has(stack[stack.length - 1].id)) {
        reject('目錄連結循環');
      }
    }
    return null;
  }

  const missing = walk(parts, false);
  const last = stack[stack.length - 1];
  if (resource) type = last.kind;
  if (!missing && last.kind !== type) reject('節點類型不符');
  // nodes 留存所有途經節點供重核，chain 只保留解析後的實體祖先與末端。
  return { file: missing || last.file, type, exists: !missing, nodes, chain: stack, device: root.device,
    id: missing ? null : last.id, parent: missing ? last : stack[stack.length - 2] };
}

// 只比較已核對的節點。卷語意須由可信證據提供，未知時只拒絕可能重疊的名稱。
function pathsOverlap(a, b, volume = {}) {
  if (a.device !== b.device) return false;
  if ((a.id && b.chain.some(n => n.id === a.id)) || (b.id && a.chain.some(n => n.id === b.id))) return true;
  const left = a.file.split(path.sep);
  const right = b.file.split(path.sep);
  // 較短路徑若高於另一錨點，其身分不在對方鏈內，仍須逐段比較完整路徑。
  const deeper = left.length > right.length ? a : b;
  if (a.exists && b.exists && Math.abs(left.length - right.length) < deeper.chain.length) return false;
  const key = name => {
    const value = volume.normalizationSensitive === true ? name : name.normalize('NFD');
    return volume.caseSensitive === true ? value : value.toUpperCase().toLowerCase();
  };
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    if (key(left[i]) !== key(right[i])) return false;
  }
  return true;
}

function planSourceRoot(packageRoot, scope) {
  try {
    const root = inspectBoundary(packageRoot, scope, scope, 'directory');
    return { scope, root };
  } catch (err) {
    throw new PlanError(scope + '：' + err.message);
  }
}

function buildInstallPlan(input, packageRoot, cwd) {
  let intent = resolveInstallIntent(input);
  const actions = [];
  const scope = input.global ? 'user' : 'project';
  const roots = {};
  const sources = new Map();
  const finish = (ids = []) => Object.freeze({
    intent, ide: intent.ide, scope, dryRun: input.dryRun, packageRoot,
    targetRoot: input.global ? os.homedir() : cwd, roots, actions, ids, sources,
  });
  if (intent.kind === 'error' || intent.kind === 'empty' ||
      (intent.kind === 'query' && intent.query !== 'skills')) return finish();

  // 實體目錄僅列舉一次。相對布局與核界結果仍由每個邏輯路徑分別產生。
  const listed = new Map();
  const active = new Set();
  function list(dir) {
    if (dir.type !== 'directory') throw new PlanError('來源目錄類型不符');
    if (active.has(dir.id)) throw new PlanError('目錄連結循環');
    if (listed.has(dir.id)) return listed.get(dir.id);
    try {
      const entries = fs.readdirSync(dir.file, { withFileTypes: true });
      listed.set(dir.id, entries);
      return entries;
    } catch {
      throw new PlanError('來源目錄無法列舉');
    }
  }

  function child(tree, relative, type) {
    const key = tree.scope + '/' + relative;
    try {
      const node = inspectBoundary(packageRoot, tree.scope, key, type);
      remember(sources, node);
      return node;
    } catch (err) {
      throw new PlanError(key.replace(/\p{Cc}/gu, '?') + '：' + err.message);
    }
  }

  // 索引只保存相對路徑、型別與身分，目錄本身也入列以保留空目錄。
  function copyTree(component, tree, relative, dest, dir) {
    const entries = [];
    function visit(node, prefix) {
      const children = list(node);
      active.add(node.id);
      for (const entry of children) {
        const name = prefix ? prefix + '/' + entry.name : entry.name;
        const item = child(tree, relative + '/' + name, 'resource');
        entries.push({ relative: name, type: item.type, id: item.id });
        if (item.type === 'directory') visit(item, name);
      }
      active.delete(node.id);
    }
    visit(dir, '');
    actions.push({ type: 'copy', component, sourceKey: relative, src: dir.file, id: dir.id, dest, entries });
    return entries;
  }

  let destinations;
  if (intent.sources.skills) {
    const tree = roots.skills = planSourceRoot(packageRoot, 'skills');
    remember(sources, tree.root);
    const catalog = [];
    function discover(dir, prefix) {
      // 不敏感卷的 lstat 也會命中 skill.md，須核對實際目錄項拼法。
      const children = list(dir);
      if (prefix && children.some(entry => entry.name === 'SKILL.md')) {
        const marker = child(tree, prefix + '/SKILL.md', 'file');
        catalog.push({ id: prefix, name: path.basename(prefix), marker: marker.id, dir: dir.id });
        return;
      }
      active.add(dir.id);
      for (const entry of children) {
        if (entry.isFile()) continue;
        const id = prefix ? prefix + '/' + entry.name : entry.name;
        const item = child(tree, id, 'resource');
        if (item.type === 'directory') discover(item, id);
      }
      active.delete(dir.id);
    }
    discover(tree.root, '');
    if (!catalog.length) throw new PlanError('找不到必要的技能標記');
    catalog.sort((a, b) => a.id.localeCompare(b.id));
    if (intent.kind === 'query') return finish(catalog.map(skill => skill.id));
    if (intent.kind === 'pending') intent = resolveInstallIntent(input, catalog);
    if (intent.kind === 'error') return finish();
    const ids = intent.sources.skills.ids;
    const byId = ids && new Map(catalog.map(skill => [skill.id, skill]));
    const selected = ids ? ids.map(id => byId.get(id)) : catalog;
    const tool = IDE_CONFIG[intent.ide];
    // 碰撞診斷只需相對布局，不帶入私人根路徑。
    destinations = ensureUniqueSkillDestinations(selected, '', tool.skillLayout);
  }

  const paths = IDE_CONFIG[intent.ide][scope];
  if (intent.sources.rules) {
    const tree = roots.rules = planSourceRoot(packageRoot, 'source');
    remember(sources, tree.root);
    const langs = input.values.lang || Object.keys(LANG_CONFIG);
    for (const file of intent.sources.rules) {
      const node = child(tree, file, 'file');
      const lang = langs.find(key => LANG_CONFIG[key][intent.mode] === file);
      const name = lang || (file === 'kiro-specs.md' && intent.ide === 'codex' ? 'specs' : file.slice(0, -3));
      const dest = file === 'global.md' && paths.global ? path.resolve(cwd, paths.global) :
        path.resolve(cwd, paths.rules, ruleFilename(intent.ide, name, paths));
      actions.push({ type: 'write', component: 'rules', sourceKey: file, src: node.file, id: node.id, dest,
        mode: intent.mode, format: lang ? 'lang' : 'global', glob: lang ? LANG_CONFIG[lang].glob : '**' });
    }
  }

  if (destinations) {
    for (const [layout, skill] of destinations) {
      const dest = path.resolve(cwd, paths.skills, layout);
      const dir = child(roots.skills, skill.id, 'directory');
      if (dir.id !== skill.dir) throw new PlanError('技能目錄身分已變更');
      const entries = copyTree('skills', roots.skills, skill.id, dest, dir);
      if (!entries.some(entry => entry.relative === 'SKILL.md' && entry.id === skill.marker)) {
        throw new PlanError('技能標記缺失或已變更');
      }
    }
  }

  return finish(destinations ? Array.from(destinations.values(), skill => skill.id) : []);
}

// 預檢只產生局部結果，整批核對完才交付。
function validateInstallPlan(plan, volume = {}) {
  const { intent, roots, packageRoot, targetRoot, scope, ide } = plan;
  if (intent.kind === 'error' || intent.kind === 'pending') throw new PlanError('輸入尚未通過驗證');
  if (intent.kind === 'query' || intent.kind === 'empty') {
    if (plan.actions.length) throw new PlanError('唯讀分支含安裝動作');
    return { plan, actions: [], writeBlocked: true };
  }
  const config = IDE_CONFIG[ide][scope];
  const relative = file => path.relative(targetRoot, file).split(path.sep).join('/');
  const targets = new Map();
  const known = new Map();
  const actions = [];
  const conflicts = new Map();
  const required = new Set();
  for (const file of intent.sources.rules || []) required.add('rules/' + file);
  for (const id of plan.ids) required.add('skills/' + id + '/SKILL.md');
  if (intent.sources.skills && !plan.ids.length) throw new PlanError('技能選取缺失');

  function allowed(action) {
    const { component, type, dest } = action;
    if (!intent.components.includes(component)) throw new PlanError('未選取的元件');
    const exact = file => ({ root: relative(file), role: 'entry' });
    // 元件目錄只是外界線。規則限所選檔案，整樹複製的連結也只能留在該動作根內。
    const within = file => {
      const child = path.relative(path.resolve(targetRoot, file), dest);
      if (!child || path.isAbsolute(child) || child === '..' || child.startsWith('..' + path.sep)) {
        throw new PlanError('目的超出元件範圍');
      }
      return type === 'copy' ? { root: relative(dest), role: 'destination' } : exact(dest);
    };
    if (component === 'rules' && type === 'write') {
      if (config.global && dest === path.resolve(targetRoot, config.global)) return exact(dest);
      return within(config.rules);
    }
    if (component === 'skills' && type === 'copy') return within(config.skills);
    throw new PlanError('元件與動作不相符');
  }

  function access(file, flags, label) {
    try {
      fs.accessSync(file, flags);
    } catch {
      throw new PlanError('權限不足：' + label);
    }
  }

  // 既有節點按身分，缺失段按卷語意。每個前綴都登記，避免檔案覆蓋目錄。
  function reserve(node, label, owner) {
    let children = targets;
    const existing = node.chain.slice(1);
    const parts = relative(node.file).split('/');
    for (let i = 0; i < parts.length; i++) {
      const leaf = i === parts.length - 1;
      const kind = leaf ? node.type : 'directory';
      const name = parts[i];
      const normalized = volume.normalizationSensitive === true ? name : name.normalize('NFD');
      const key = existing[i] ? existing[i].id :
        'missing/' + (volume.caseSensitive === true ? normalized : normalized.toUpperCase().toLowerCase());
      let claim = children.get(key);
      if (!claim) {
        claim = { name, kind, children: new Map() };
        children.set(key, claim);
      }
      if (claim.name !== name || claim.kind !== kind || (claim.owner && claim.owner !== owner)) {
        throw new PlanError('目的路徑衝突：' + label);
      }
      if (leaf) {
        if (claim.owner || claim.children.size) throw new PlanError('目的路徑重疊：' + label);
        claim.owner = owner;
      }
      children = claim.children;
    }
  }

  const seen = new Map();
  for (const action of plan.actions) {
    const { type, component, dest, id, sourceKey } = action;
    const tree = roots[component];
    const boundary = allowed(action);
    const previous = seen.get(dest);
    if (previous && previous.type === type && previous.component === component &&
        previous.id === id && previous.sourceKey === sourceKey &&
        previous.mode === action.mode && previous.format === action.format && previous.glob === action.glob) continue;
    seen.set(dest, action);
    const checked = [];
    function inspect(suffix, kind, identity) {
      const key = suffix ? sourceKey + '/' + suffix : sourceKey;
      const label = relative(suffix ? path.join(dest, suffix) : dest);
      let src, target;
      try {
        src = inspectBoundary(packageRoot, tree.scope, tree.scope + '/' + key, kind);
        target = inspectBoundary(targetRoot, boundary.root, label, kind, boundary.role);
      } catch (err) {
        throw new PlanError(label + '：' + err.message);
      }
      const sourceRoot = src.chain[tree.scope.split('/').length];
      if (!sourceRoot || sourceRoot.id !== tree.root.id || src.id !== identity) {
        throw new PlanError('來源身分改變：' + key);
      }
      const root = src.chain[0];
      const pkg = { file: packageRoot, device: root.device, id: root.id, chain: [root], exists: true };
      if (pathsOverlap(pkg, target, volume)) throw new PlanError('目的與套件重疊：' + label);
      const { R_OK, W_OK, X_OK } = fs.constants;
      access(src.file, kind === 'directory' ? R_OK | X_OK : R_OK, key);
      remember(plan.sources, src);
      remember(known, target);
      reserve(target, label, action);
      if (kind === 'file') required.delete(component + '/' + key);
      if (!target.exists) access(target.parent.file, W_OK | X_OK, label);
      else access(target.file, kind === 'file' ? R_OK : X_OK, label);

      const item = { src, target, label, boundary, action, source: tree.scope + '/' + key,
        effect: !target.exists ? 'create' : kind === 'directory' ? 'reuse' : 'skip' };
      if (type === 'write') {
        const fd = openRead(src);
        let text;
        try { text = fs.readFileSync(fd, 'utf8'); } finally { fs.closeSync(fd); }
        if (!text.trim()) throw new PlanError('規則來源為空');
        item.content = Buffer.from(wrapFrontmatter(ide, text, action.format, action.glob));
      }
      if (item.effect === 'skip' && !sameContent(item)) throw new PlanError('內容不同');
      checked.push(item);
    }
    function check(suffix, kind, identity) {
      const label = relative(suffix ? path.join(dest, suffix) : dest);
      try {
        inspect(suffix, kind, identity);
      } catch (err) {
        const key = scope + '｜' + label + '｜' + component;
        const reason = err instanceof PlanError ? err.message : '無法安全比對';
        conflicts.set(key, reason);
      }
    }
    check('', type === 'copy' ? 'directory' : 'file', id);
    for (const item of action.entries || []) check(item.relative, item.type, item.id);
    actions.push({ action, checked });
  }
  if (conflicts.size) {
    const lines = [...conflicts.keys()].sort().map(key =>
      key + '｜' + conflicts.get(key) + '｜未執行，請核對來源及目的');
    throw new PlanError('預檢拒絕，整批未寫入；受阻範圍未核：\n' + lines.join('\n') +
      '\n請先備份至目標外，人工比對並移出衝突檔或縮小選取，再以 --dry-run 確認。');
  }
  if (required.size) throw new PlanError('缺少必要來源：' + required.values().next().value);
  return { plan, actions, known, writeBlocked: intent.writeBlocked };
}

function remember(known, node, recheck = false) {
  for (const part of node.nodes) {
    const old = known.get(part.file);
    if (!old && !recheck) known.set(part.file, part);
    else if (!old || old.id !== part.id || old.kind !== part.kind || old.uid !== part.uid || old.mode !== part.mode ||
        old.size !== part.size || old.mtime !== part.mtime || old.ctime !== part.ctime ||
        old.target !== part.target) throw new PlanError('路徑或身分已變更');
  }
}

function openRead(node) {
  const fd = fs.openSync(node.file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    if (!st.isFile() || node.nodes[node.nodes.length - 1].ctime !== st.ctimeNs ||
        node.id !== st.dev + ':' + st.ino || st.nlink !== 1n) {
      throw new PlanError('檔案身分已變更');
    }
    return fd;
  } catch (err) {
    fs.closeSync(fd);
    throw err;
  }
}

// 規則需轉換，技能資源則以固定大小的區塊比對與複製。
function visitBytes(item, visit) {
  if (item.content) return visit(item.content);
  const fd = openRead(item.src);
  try {
    const buf = Buffer.allocUnsafe(65536);
    let size = 0;
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      size += n;
      if (!visit(buf.subarray(0, n))) return false;
    }
    if (BigInt(size) !== item.src.nodes[item.src.nodes.length - 1].size) {
      throw new PlanError('來源長度變更');
    }
    return true;
  } finally {
    fs.closeSync(fd);
  }
}

function sameContent(item) {
  const fd = openRead(item.target);
  try {
    const buf = Buffer.allocUnsafe(65536);
    const same = visitBytes(item, chunk => {
      let offset = 0;
      while (offset < chunk.length) {
        const n = fs.readSync(fd, buf, 0, Math.min(buf.length, chunk.length - offset), null);
        if (!n || !chunk.subarray(offset, offset + n).equals(buf.subarray(0, n))) return false;
        offset += n;
      }
      return true;
    });
    return same && fs.readSync(fd, buf, 0, 1, null) === 0;
  } finally {
    fs.closeSync(fd);
  }
}

// 僅此處可建立目錄或檔案。先核整批，再依序檢查每個動作。
function executePlan(batch) {
  const { plan, known } = batch;
  if (batch.writeBlocked || plan.intent.writeBlocked || plan.dryRun) throw new PlanError('禁止寫入');
  const items = batch.actions.flatMap(group => group.checked);
  function recheck(item) {
    const { src, source, boundary, label, target, action } = item;
    const from = inspectBoundary(plan.packageRoot, plan.roots[action.component].scope, source, src.type);
    const to = inspectBoundary(plan.targetRoot, boundary.root, label, target.type, boundary.role);
    remember(plan.sources, from, true);
    remember(known, to, true);
    if (to.nodes.length < target.nodes.length || from.file !== src.file || to.file !== target.file || target.exists !== to.exists) {
      throw new PlanError('寫入前身分漂移');
    }
    return to;
  }

  // 只接受本輪剛建的節點及其直接父目錄的時間、大小變化。
  function created(file, kind, fd) {
    const parent = path.dirname(file);
    const old = known.get(parent);
    const st = fs.lstatSync(file, { bigint: true });
    const pst = fs.lstatSync(parent, { bigint: true });
    if (!old || old.id !== pst.dev + ':' + pst.ino || old.mode !== pst.mode || old.uid !== pst.uid ||
        (process.platform !== 'win32' && (st.mode & 0o022n))) throw new PlanError('目錄或權限異常');
    checkDestinationDirectory(pst);
    if (kind === 'file') {
      const actual = fs.fstatSync(fd, { bigint: true });
      if (!st.isFile() || st.nlink !== 1n || actual.ino !== st.ino || actual.dev !== st.dev) {
        throw new PlanError('新檔身分異常');
      }
    } else {
      if (!st.isDirectory()) throw new PlanError('新目錄身分異常');
      checkDestinationDirectory(st);
    }
    known.set(parent, { ...old, size: pst.size, mtime: pst.mtimeNs, ctime: pst.ctimeNs });
    known.set(file, { file, kind, uid: st.uid, id: st.dev + ':' + st.ino, mode: st.mode,
      size: st.size, mtime: st.mtimeNs, ctime: st.ctimeNs });
  }

  function create(item) {
    let to = recheck(item);
    if (item.effect !== 'create') return;
    const end = to.type === 'directory' ? to.file : path.dirname(to.file);
    while (to.parent.file !== end) {
      const dir = path.join(to.parent.file, path.relative(to.parent.file, end).split(path.sep)[0]);
      fs.mkdirSync(dir, { mode: 0o755 });
      created(dir, 'directory');
      if (dir === to.file) return;
      to = recheck(item);
    }
    const executable = item.source === 'skills/engineering/agent-development/sdd-skill/scripts/create_spec.js' ||
      item.source === 'skills/productivity/meeting-transcriber/scripts/transcribe.sh';
    const mode = 0o644 | (executable ? Number(item.src.nodes[item.src.nodes.length - 1].mode & 0o111n) : 0);
    const fd = fs.openSync(to.file, 'wx', mode);
    // 排他開啟成功後才可能留下本輪殘檔。關閉錯誤不得遮蔽首個失敗。
    let failure;
    let written = 0;
    let complete = false;
    try {
      created(to.file, 'file', fd);
      visitBytes(item, chunk => {
        for (let offset = 0; offset < chunk.length;) {
          const n = fs.writeSync(fd, chunk, offset, chunk.length - offset);
          if (!n) throw new PlanError('短寫');
          offset += n;
          written += n;
        }
        return true;
      });
      complete = true;
    } catch (err) {
      failure = err;
    } finally {
      try {
        fs.closeSync(fd);
      } catch (err) {
        if (!failure) failure = new PlanError('關閉失敗，' + describe(err));
      }
    }
    if (failure) {
      const progress = written ? (complete ? '，已寫入 ' : '，部分寫入 ') + written + ' 位元組' : '，未確認寫入資料';
      throw new PlanError(describe(failure) + progress + '\n可疑殘檔：' + item.label);
    }
  }

  function describe(err) {
    if (err instanceof PlanError) return err.message;
    if (err.code === 'ENOSPC') return '磁碟空間不足，請先釋放空間';
    if (err.code === 'EACCES' || err.code === 'EPERM') return '權限不足';
    return '檔案操作失敗';
  }

  let current;
  let done = 0;
  try {
    for (current of items) recheck(current);
    for (current of items) {
      create(current);
      done++;
    }
  } catch (err) {
    const reason = err.code === 'EEXIST' ? '競爭建立，請保留先建項目並核對歸屬' : describe(err);
    const rest = items.slice(done).filter(row => row !== current);
    throw new PlanError('執行停止：' + reason + '\n已完成：' + items.slice(0, done).map(i => i.label).join('、') +
      '\n失敗：' + current.label + '\n未執行：' + rest.map(i => i.label).join('、') +
      '\n請核對已建立項目，先備份，再人工比對並移出確認屬於本輪的殘檔，以 --dry-run 重查。');
  }
}

function main() {
  try {
    const input = validateArguments(parseInstallArgs(process.argv.slice(2)));
    const plan = buildInstallPlan(input, path.resolve(__dirname, '..'), process.cwd());
    const { intent } = plan;
    for (const warning of intent.warnings) console.error('警告：' + warning.reason);
    if (intent.error) {
      const { index, channel, reason } = intent.error;
      const prefix = index === undefined || reason.startsWith('--hooks') ? '' : '參數 ' + (index + 1) + '：';
      (channel === 'stdout' ? console.log : console.error)(prefix + reason);
      process.exitCode = 1;
      return;
    }
    if (intent.query === 'help') return showHelp();
    if (intent.query === 'lang') return showLangList();
    if (intent.query === 'skills') {
      log('支援的 Skills（共 ' + plan.ids.length + ' 個）：', 'blu');
      for (const id of plan.ids) log('  ' + id, 'r');
      return;
    }
    if (intent.kind === 'empty') return log('無支援的安裝項目');
    const batch = validateInstallPlan(plan);
    log('安裝:   ' + intent.components.join(', '));
    log('模式:   ' + intent.mode);
    if (plan.dryRun) log('[DRY RUN] 不會實際寫入檔案', 'ylw');
    for (const group of batch.actions) {
      for (const item of group.checked) {
        const verb = item.effect === 'create' ? '建立' : '略過';
        log('  ' + verb + ' ' + plan.scope + ' ' + item.label);
      }
    }
    if (!batch.writeBlocked) executePlan(batch);
    log(plan.dryRun ? 'DRY RUN 完成，未寫入任何檔案' : '安裝完成', 'grn');
  } catch (err) {
    const message = err instanceof PlanError ? err.message : '無法核對安裝環境';
    (message.startsWith('Skill 輸出目錄衝突') ? console.log : console.error)(message);
    process.exitCode = 1;
  }
}

main();
