const assert = require('assert').strict;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const crypto = require('crypto');

const intercepted = ['mkdirSync', 'copyFileSync', 'writeFileSync', 'unlinkSync', 'openSync', 'writeSync'];

// 僅接受目前的直接呼叫形式，遇到新入口或別名時先停下重新校準。
function checkCoverage(source, calibrated) {
  const reads = new Set(['fstatSync', 'readSync', 'closeSync', 'existsSync', 'readFileSync', 'readdirSync', 'statSync', 'lstatSync', 'readlinkSync', 'accessSync']);
  const declaration = "const fs = require('fs');";
  assert(source.includes(declaration));
  const body = source.replace(declaration, '').replace(/\bfs\.constants\b/g, '');
  assert(!/['"](?:node:)?(?:fs(?:\/promises)?|child_process|worker_threads)['"]/.test(body));
  for (const match of body.matchAll(/\bfs\b(?:\.(\w+)\s*\()?/g)) {
    const op = match[1];
    assert(reads.has(op) || (intercepted.includes(op) && calibrated.has(op)),
      '檔案入口須同步更新攔截及校準：' + match[0]);
  }
}

function snapshot(root, dir = root, entries = {}) {
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const st = fs.lstatSync(file, { bigint: true });
    const data = st.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
      : st.isSymbolicLink() ? fs.readlinkSync(file) : null;
    entries[path.relative(root, file)] = [Number(st.mode), String(st.mtimeNs), data];
    if (st.isDirectory()) snapshot(root, file, entries);
  }
  return entries;
}

function probe() {
  const { HOME, USERPROFILE, CODEX_HOME, TMPDIR, TARGET, PROTECTED, MODE } = process.env;
  assert.match(__dirname, /^\/private\/tmp\/installer-control-[A-Za-z0-9]+$/);
  assert.equal(TARGET, path.join(__dirname, 'target'));
  assert.equal(PROTECTED, path.join(__dirname, 'record'));
  assert.equal(os.homedir(), path.join(TARGET, 'home'));
  assert.equal(USERPROFILE, HOME);
  assert.equal(CODEX_HOME, path.join(HOME, 'codex'));
  assert.equal(os.tmpdir(), TMPDIR);
  assert.equal(process.cwd(), path.join(TARGET, 'project'));
  const denied = e => ['EPERM', 'EACCES'].includes(e.code);
  // 直接測試作業系統的拒絕結果，避免攔截器遮蔽隔離失效。
  assert.throws(() => fs.openSync(PROTECTED, 'r+'), denied);
  assert.throws(() => fs.readFileSync(PROTECTED), denied);
  assert.throws(() => fs.openSync(__filename, 'r+'), denied);
  const raw = fs.writeSync;
  const files = new Map();
  let nested = false;
  const emit = row => raw(3, JSON.stringify([process.pid, ...row]) + '\n');
  emit(['ready', process.ppid]);
  // 僅包裝受測來源使用的寫入入口及瞬刪探針，避免重複計算底層開檔。
  for (const op of intercepted) {
    const original = fs[op];
    fs[op] = (...args) => {
      if (nested || (op === 'openSync' && (args[1] === 'r' ||
          (typeof args[1] === 'number' && !(args[1] & (fs.constants.O_WRONLY | fs.constants.O_RDWR |
            fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND)))))) return original(...args);
      const dest = op === 'writeSync' ? files.get(args[0]) : path.relative(TARGET, path.resolve(args[op === 'copyFileSync' ? 1 : 0]));
      emit(['attempt', op, dest]);
      try {
        assert(dest && !dest.startsWith('..') && !path.isAbsolute(dest));
        nested = true;
        const value = original(...args);
        if (op === 'openSync') files.set(value, dest);
        emit(['ok', op, dest]);
        return value;
      } catch (err) {
        emit([err.code || 'error', op, dest]);
        throw err;
      } finally { nested = false; }
    };
  }
  const file = path.join(HOME, 'same');
  if (MODE === 'baseline') {
    const cli = path.join(__dirname, 'source', 'cli', 'install.js');
    process.argv[1] = cli;
    require(cli);
  } else if (MODE === 'read') assert.equal(fs.readFileSync(file, 'utf8'), 'fixture');
  else if (MODE === 'persist') {
    fs.mkdirSync('nested');
    fs.copyFileSync(file, 'nested/copy');
    fs.writeFileSync('nested/new', 'new');
    const fd = fs.openSync('nested/exclusive', 'wx');
    fs.writeSync(fd, Buffer.from('x'));
    fs.closeSync(fd);
  } else if (MODE === 'same') fs.writeFileSync(file, 'fixture');
  else if (MODE === 'transient') {
    fs.writeFileSync('short', 'x');
    fs.unlinkSync('short');
  } else if (MODE === 'denied') assert.throws(() => fs.writeFileSync(file, 'x'), denied);
  else if (MODE === 'child') {
    if (process.argv[2] === 'nested') fs.writeFileSync('child', 'x');
    else {
      const child = spawnSync(process.execPath, [__filename, 'nested'], {
        stdio: ['ignore', 'inherit', 'inherit', 3], timeout: 5000
      });
      assert.equal(child.status, 0);
    }
  } else assert.fail('未知探針');
}

function run(mode, args = [], setup, inspect) {
  const root = fs.mkdtempSync('/private/tmp/installer-control-');
  const target = path.join(root, 'target');
  const source = path.join(root, 'source');
  const home = path.join(target, 'home');
  const cwd = path.join(target, 'project');
  const program = path.join(root, 'probe.js');
  const protectedFile = path.join(root, 'record');
  const node = path.join(root, 'node');
  const env = {
    HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, 'codex'),
    TMPDIR: path.join(target, 'tmp'), TARGET: target, PROTECTED: protectedFile, MODE: mode
  };
  try {
    for (const dir of [source, cwd, env.CODEX_HOME, env.TMPDIR]) fs.mkdirSync(dir, { recursive: true });
    if (setup) setup(source, cwd);
    else fs.writeFileSync(path.join(home, 'same'), 'fixture');
    fs.writeFileSync(protectedFile, 'sentinel');
    fs.copyFileSync(__filename, program);
    fs.copyFileSync(process.execPath, node);
    fs.chmodSync(node, 0o500);
    const policy = [
      '(version 1)', '(allow default)', '(deny network*)', '(deny process-exec)',
      '(allow process-exec (literal "' + node + '"))',
      '(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private") (subpath "/opt"))',
      '(deny file-write*)',
      '(allow file-read* (subpath "/System") (subpath "/usr/lib") (subpath "/dev")',
      ' (literal "' + node + '") (literal "' + program + '") (subpath "' + source + '") (subpath "' + target + '"))',
      '(allow file-read-metadata (literal "/") (literal "/private") (literal "/private/tmp") (literal "' + root + '"))',
      mode !== 'denied' ? '(allow file-write* (subpath "' + target + '"))' : ''
    ].join('\n');
    const before = snapshot(target);
    const result = spawnSync('/usr/bin/sandbox-exec', ['-p', policy, node, program, ...args],
      { env, cwd, timeout: 15000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    const { stdout, stderr, status } = result;
    assert([0, 1].includes(status) && (mode === 'baseline' || status === 0),
      stderr || result.signal || String(result.error));
    const events = result.output[3].trim().split('\n').map(line => JSON.parse(line));
    const ready = events.filter(e => e[1] === 'ready');
    assert.equal(ready.length, mode === 'child' ? 2 : 1);
    assert.equal(ready[0][0], result.pid);
    if (mode === 'child') assert.equal(ready[1][2], result.pid);
    const writes = events.filter(e => e[1] !== 'ready');
    for (let i = 0; i < writes.length; i += 2) {
      const [pid, kind, op, dest] = writes[i];
      assert.equal(pid, ready[ready.length - 1][0]);
      assert.equal(kind, 'attempt');
      const end = writes[i + 1];
      assert.deepEqual(end, [pid, end[1], op, dest]);
      assert.match(end[1], /^(ok|E[A-Z_]+)$/);
    }
    assert.equal(fs.readFileSync(protectedFile, 'utf8'), 'sentinel');
    const after = snapshot(target);
    const diff = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    return { mode, args, status, stdout, stderr, events, attempts: writes.length / 2,
      before, after, diff, observed: inspect && inspect(cwd) };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const cases = {
  read: [[], []],
  persist: [['mkdirSync', 'copyFileSync', 'writeFileSync', 'openSync', 'writeSync'], ['project/nested', 'project/nested/copy', 'project/nested/exclusive', 'project/nested/new']],
  same: [['writeFileSync'], []],
  transient: [['writeFileSync', 'unlinkSync'], []],
  denied: [['writeFileSync'], []],
  child: [['writeFileSync'], ['project/child']]
};

function calibrationCoverage() {
  return new Set(Object.values(cases).flatMap(([ops]) => ops));
}

function calibrate() {
  assert.equal(process.platform, 'darwin');
  const source = fs.readFileSync(path.join(__dirname, '../../cli/install.js'), 'utf8');
  checkCoverage(source, calibrationCoverage());
  for (const [mode, [ops, files]] of Object.entries(cases)) {
    const r = run(mode);
    console.log(JSON.stringify(r));
    assert.equal(r.attempts, ops.length);
    assert.deepEqual(r.events.filter(e => e[1] === 'attempt').map(e => e[2]), ops);
    for (const [, kind] of r.events.filter(e => !['ready', 'attempt'].includes(e[1]))) {
      assert.match(kind, mode === 'denied' ? /^(EPERM|EACCES)$/ : /^ok$/);
    }
    // 同值覆寫與瞬建刪可只留下時間差異，仍須核對事件及內容。
    assert.deepEqual(r.diff.filter(k => !(mode === 'same' && k === 'home/same') &&
      !(['persist', 'transient', 'child'].includes(mode) && k === 'project')), files);
    for (const key of Object.keys(r.before)) {
      assert.equal(r.before[key][0], r.after[key][0]);
      assert.equal(r.before[key][2], r.after[key][2]);
    }
    if (mode === 'persist') assert.equal(r.after['project/nested/copy'][2], r.before['home/same'][2]);
  }
}

if (require.main === module) {
  if (path.basename(__filename) === 'probe.js') probe();
  else calibrate();
}

module.exports = { calibrate, run, checkCoverage, calibrationCoverage };
