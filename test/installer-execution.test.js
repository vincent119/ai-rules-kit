const test = require('node:test');
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const cwd = path.join(base, 'project');
  fs.mkdirSync(cwd);
  const file = name => path.join(cwd, name);
  function run(status, ...args) {
    const r = spawnSync(process.execPath, [path.resolve(__dirname, '../cli/install.js'), ...args],
      { cwd, encoding: 'utf8', env: { HOME: base, USERPROFILE: base } });
    assert.equal(r.status, status, r.stderr);
    return r;
  }
  return { file, run };
}

test('衝突整批列出，人工移出後只補缺檔，保留唯讀同檔及孤檔', t => {
  const { file, run } = fixture(t);
  const args = ['--codex', '--rules', '--lang', 'go'];
  run(0, ...args);
  const files = fs.readdirSync(file('.codex/rules')).map(name => file('.codex/rules/' + name));
  assert(files.length >= 2);
  const same = files[0];
  fs.chmodSync(same, 0o444);
  const before = fs.statSync(same);
  const conflicts = [file('AGENTS.md'), files[1]];
  for (const name of conflicts) fs.writeFileSync(name, 'private-marker');
  fs.writeFileSync(file('old'), 'old');
  for (const extra of [[], ['--dry-run']]) {
    const r = run(1, ...args, '--extras', 'commit', ...extra);
    for (const name of conflicts) {
      assert(r.stderr.includes(path.basename(name)));
      assert.equal(fs.readFileSync(name, 'utf8'), 'private-marker');
    }
    assert.doesNotMatch(r.stderr + r.stdout, /private-marker/);
    assert.match(r.stderr, /備份/);
    assert.equal(fs.readdirSync(file('.codex/rules')).length, files.length);
  }
  for (const name of conflicts) fs.renameSync(name, name + '.bak');
  run(0, ...args);
  assert.equal(fs.readFileSync(file('old'), 'utf8'), 'old');
  assert.equal(fs.statSync(same).ctimeMs, before.ctimeMs);
  assert.doesNotMatch(run(0, ...args).stdout, /建立/);
});

test('選取技能不得經祖先連結改寫其他位置，預覽同判', t => {
  const { file, run } = fixture(t);
  fs.mkdirSync(file('other'));
  fs.symlinkSync('other', file('.codex'), 'dir');
  for (const extra of [[], ['--dry-run']]) {
    run(1, '--codex', '--skills', 'sdd-skill', ...extra);
    assert.deepEqual(fs.readdirSync(file('other')), []);
  }
});

for (const [fault, reason, bytes] of [
  ['space', /磁碟空間不足/, null],
  ['partial', /磁碟空間不足.*部分寫入/, 'x'],
  ['race', /競爭建立/, 'reserved'],
  ['zero', /短寫/, ''],
  ['close', /關閉失敗/, 'xyz'],
]) {
  test('寫入失敗只列相對位置並保留現場：' + fault, t => {
    const { file } = fixture(t);
    const cwd = file('.');
    const preloader = file('fault.cjs');
    // 子程序只對第二次排他建立注入，避免測試框架本身的檔案操作干擾。
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      const { openSync, writeSync, closeSync } = fs;
      const fail = code => { throw Object.assign(Error('PRIVATE ' + process.cwd()), { code }); };
      let count = 0, target, started = false;
      fs.openSync = (name, flags, mode) => {
        if (flags !== 'wx' || ++count !== 2) return openSync(name, flags, mode);
        if (process.env.FAULT === 'space') fail('ENOSPC');
        if (process.env.FAULT === 'race') fs.writeFileSync(name, 'reserved');
        target = openSync(name, flags, mode);
        return target;
      };
      fs.writeSync = (fd, ...args) => {
        if (fd !== target) return writeSync(fd, ...args);
        if (process.env.FAULT === 'zero') return 0;
        if (process.env.FAULT === 'partial') {
          if (started) fail('ENOSPC');
          started = true;
          return writeSync(fd, args[0], 0, 1);
        }
        return writeSync(fd, ...args);
      };
      fs.closeSync = fd => {
        closeSync(fd);
        if (fd === target && process.env.FAULT === 'close') fail('EIO');
      };
    `);
    const pkg = path.join(cwd, '..', 'pkg');
    fs.mkdirSync(path.join(pkg, 'cli'), { recursive: true });
    fs.copyFileSync(path.resolve(__dirname, '../cli/install.js'), path.join(pkg, 'cli/install.js'));
    fs.mkdirSync(path.join(pkg, 'skills/solo'), { recursive: true });
    for (const name of ['SKILL.md', 'b', 'c']) fs.writeFileSync(path.join(pkg, 'skills/solo', name), 'xyz');
    const result = spawnSync(process.execPath, ['-r', preloader, path.join(pkg, 'cli/install.js'),
      '--codex', '--skills', 'solo'], { cwd, encoding: 'utf8', env: { HOME: cwd, FAULT: fault } });
    const dest = '.codex/skills/solo/';
    assert.equal(result.status, 1);
    assert.equal(fs.readFileSync(file(dest + 'SKILL.md'), 'utf8'), 'xyz');
    assert.equal(fs.existsSync(file(dest + 'c')), false);
    if (bytes === null) assert(!fs.existsSync(file(dest + 'b')));
    else assert.equal(fs.readFileSync(file(dest + 'b'), 'utf8'), bytes);
    assert.match(result.stderr, reason);
    assert(result.stderr.includes('失敗：' + dest + 'b'));
    assert(result.stderr.includes('未執行：' + dest + 'c'));
    assert.equal(result.stderr.includes('可疑殘檔：' + dest + 'b'), !['space', 'race'].includes(fault));
    assert.match(result.stderr, /人工.*--dry-run/);
    assert(!result.stderr.includes(cwd));
    assert.doesNotMatch(result.stderr, /PRIVATE|reserved/);
  });
}

for (const scenario of ['self', 'system', 'foreign', 'readonlyOwner', 'unknown', 'ownerDrift', 'trustedDrift', 'modeDrift']) {
  test('目的祖先權限與身分：' + scenario, { skip: process.platform === 'win32' }, t => {
    const { file } = fixture(t);
    const cwd = file('.');
    const skills = file('.codex/skills');
    fs.mkdirSync(skills, { recursive: true });
    const preload = file('owner.cjs');
    // 僅替換中間層的 stat，固定時間戳以確認重核不只依賴 ctime。
    fs.writeFileSync(preload, `
      const fs = require('fs');
      const { lstatSync } = fs;
      const scenario = process.env.SCENARIO;
      const self = process.geteuid();
      const foreign = BigInt(self + 1);
      const log = console.log;
      let executing = false;
      console.log = (...args) => { executing = true; log(...args); };
      fs.lstatSync = (name, ...args) => {
        const st = lstatSync(name, ...args);
        if (name === process.cwd() + '/.codex' && typeof st.mode === 'bigint') {
          if (scenario === 'system') st.uid = 0n;
          if (scenario === 'unknown') st.uid = undefined;
          if (scenario === 'foreign' || scenario === 'readonlyOwner' ||
              (executing && scenario === 'ownerDrift')) st.uid = foreign;
          if (scenario === 'readonlyOwner') st.mode &= ~0o222n;
          if (executing && scenario === 'trustedDrift') st.uid = 0n;
          if (executing && scenario === 'modeDrift') st.mode |= 0o002n;
        }
        return st;
      };
    `);
    for (const preview of [true, false]) {
      const drift = scenario.endsWith('Drift');
      const ok = ['self', 'system'].includes(scenario) || (drift && preview) ||
        (scenario === 'trustedDrift' && process.geteuid() === 0);
      const r = spawnSync(process.execPath, ['-r', preload, path.resolve(__dirname, '../cli/install.js'),
        '--codex', '--skills', 'engineering-mode', ...(preview ? ['--dry-run'] : [])],
      { cwd, encoding: 'utf8', env: { HOME: cwd, SCENARIO: scenario } });
      assert.equal(r.status, ok ? 0 : 1, r.stderr + r.stdout);
      assert.equal(fs.readdirSync(skills).length, ok && !preview ? 1 : 0);
    }
  });
}
