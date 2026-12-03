const vscode = require('vscode');
const os = require('os');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { exec } = require('child_process');
const { createTranslator } = require('./i18n');

const CFG_SECTION = 'allInOneStatusbar';
const getTodayKey = (prefix) => `${prefix}_${new Date().toLocaleDateString('sv-SE')}`;

const runCmd = (cmd, cwd) => new Promise((resolve) => {
  exec(cmd, { cwd, timeout: 3000, maxBuffer: 1024 * 512 }, (err, stdout) => {
    resolve(err ? '' : stdout.trim());
  });
});

const parseTimeToday = (hhmm) => {
  const [h, m] = (hhmm || '18:00').split(':').map(Number);
  const d = new Date();
  d.setHours(isNaN(h) ? 18 : h, isNaN(m) ? 0 : m, 0, 0);
  return d.getTime();
};

const makeBar = (pct, len = 10) => {
  const filled = Math.max(0, Math.min(len, Math.round((pct / 100) * len)));
  return '█'.repeat(filled) + '░'.repeat(len - filled);
};

function activate(context) {
  let timers = [];
  const clearTimers = () => {
    timers.forEach(clearInterval);
    timers = [];
  };

  let t = createTranslator('auto', vscode.env.language);

  const createItem = (priority, command) => {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, priority);
    if (command) item.command = command;
    context.subscriptions.push(item);
    return item;
  };

  const petItem = createItem(109);
  const codeItem = createItem(108);
  const statsItem = createItem(107);
  const gitItem = createItem(106, 'workbench.view.scm');
  const sysItem = createItem(105, `${CFG_SECTION}.showPorts`);
  const srvItem = createItem(104, `${CFG_SECTION}.checkServers`);
  const countdownItem = createItem(103);
  const waterItem = createItem(102, `${CFG_SECTION}.drinkWater`);
  const bossItem = createItem(101, `${CFG_SECTION}.toggleBossMode`);

  const state = {
    bossMode: false,
    lastActive: Date.now(),
    cpuPct: 0,
    serverDown: 0,
    diskInfo: null,
    dirtySince: null,
    keystrokes: [],
    nextDrinkAt: 0,
    reminded: false
  };

  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection(() => {
      state.lastActive = Date.now();
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.scheme !== 'file' && e.document.uri.scheme !== 'vscode-remote') return;
      if (e.contentChanges.length === 0) return;

      const now = Date.now();
      state.lastActive = now;
      state.keystrokes.push(now);

      const key = getTodayKey('codeStats');
      const cur = context.globalState.get(key, { add: 0, del: 0, chars: 0 });
      for (const ch of e.contentChanges) {
        cur.add += (ch.text.match(/\n/g) || []).length;
        cur.del += ch.range.end.line - ch.range.start.line;
        cur.chars += ch.text.length;
      }
      context.globalState.update(key, cur);
    })
  );

  const readCpu = () => {
    let idle = 0, total = 0;
    for (const c of os.cpus()) {
      for (const k in c.times) total += c.times[k];
      idle += c.times.idle;
    }
    return { idle, total };
  };
  let prevCpu = readCpu();

  const updateDiskInfo = () => {
    try {
      const rootPath = os.platform() === 'win32' ? path.parse(os.homedir()).root : '/';
      if (typeof fs.statfs === 'function') {
        fs.statfs(rootPath, (err, stats) => {
          if (err || !stats) return;
          const totalGB = (stats.blocks * stats.bsize) / 1073741824;
          const freeGB = (stats.bavail * stats.bsize) / 1073741824;
          state.diskInfo = {
            root: rootPath,
            free: freeGB.toFixed(1),
            total: totalGB.toFixed(0),
            used: Math.round((1 - freeGB / totalGB) * 100)
          };
        });
      }
    } catch {
      state.diskInfo = null;
    }
  };

  const probeServer = async (s) => {
    const start = Date.now();
    if (s.url.startsWith('tcp://')) {
      const [host, portStr] = s.url.replace('tcp://', '').split(':');
      return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(4000);
        socket.connect(Number(portStr), host, () => {
          socket.destroy();
          resolve({ ...s, ok: true, ms: Date.now() - start, status: t('tcpOk') });
        });
        socket.on('error', () => {
          socket.destroy();
          resolve({ ...s, ok: false, ms: Date.now() - start, status: t('tcpFail') });
        });
        socket.on('timeout', () => {
          socket.destroy();
          resolve({ ...s, ok: false, ms: Date.now() - start, status: t('tcpTimeout') });
        });
      });
    }
    try {
      const res = await fetch(s.url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      return { ...s, ok: res.ok, ms: Date.now() - start, status: `HTTP ${res.status}` };
    } catch {
      return { ...s, ok: false, ms: Date.now() - start, status: t('httpFail') };
    }
  };

  const showListeningPorts = async () => {
    const cfg = vscode.workspace.getConfiguration(CFG_SECTION);
    if (!cfg.get('enableDiskAndPorts', true)) return;

    const plat = os.platform();
    let out = '';
    if (plat === 'linux') out = await runCmd('ss -tulnp 2>/dev/null || netstat -tulnp 2>/dev/null');
    else if (plat === 'darwin') out = await runCmd('lsof -iTCP -sTCP:LISTEN -nP');
    else if (plat === 'win32') out = await runCmd('netstat -ano | findstr LISTENING');

    const lines = out ? out.split('\n').filter(Boolean).slice(0, 40) : [t('portsEmpty')];
    const env = vscode.env.remoteName ? t('envRemote') : t('envLocal');
    vscode.window.showQuickPick(lines, {
      title: t('portsTitle', { env, host: os.hostname() }),
      placeHolder: t('portsPlaceholder')
    });
  };

  const checkServers = async () => {
    const cfg = vscode.workspace.getConfiguration(CFG_SECTION);
    const servers = cfg.get('servers', []);
    if (!cfg.get('enableServerCheck', true) || servers.length === 0) {
      srvItem.hide();
      state.serverDown = 0;
      return;
    }
    srvItem.show();
    srvItem.text = `$(sync~spin) ${t('srvChecking')}`;
    const results = await Promise.all(servers.map(probeServer));
    const downCount = results.filter(r => !r.ok).length;
    state.serverDown = downCount;

    srvItem.text = downCount === 0
      ? `$(pass-filled) ${t('srvOk', { count: results.length })}`
      : `$(error) ${t('srvDown', { down: downCount, total: results.length })}`;
    srvItem.backgroundColor = downCount > 0
      ? new vscode.ThemeColor('statusBarItem.errorBackground')
      : undefined;
    srvItem.tooltip = results
      .map(r => `${r.ok ? '🟢' : '🔴'} ${r.name}: ${r.status} (${r.ms}ms)`)
      .join('\n') + t('srvTipFooter');
  };

  const resetWater = () => {
    const mins = vscode.workspace.getConfiguration(CFG_SECTION).get('waterIntervalMin', 45);
    state.nextDrinkAt = Date.now() + mins * 60000;
    state.reminded = false;
  };

  const startAll = () => {
    clearTimers();
    const cfg = vscode.workspace.getConfiguration(CFG_SECTION);
    t = createTranslator(cfg.get('language', 'auto'), vscode.env.language);

    // 1. Boss Key
    if (cfg.get('enableBossKey', true)) {
      bossItem.text = state.bossMode ? `$(eye-closed)` : `$(eye)`;
      bossItem.tooltip = state.bossMode ? t('bossOnTip') : t('bossOffTip');
      bossItem.show();
    } else {
      bossItem.hide();
    }

    // 2. Pet
    if (cfg.get('enablePet', true) && !state.bossMode) {
      petItem.show();
      const updatePet = () => {
        const now = Date.now();
        state.keystrokes = state.keystrokes.filter(ts => now - ts < 10000);
        const idleMin = (now - state.lastActive) / 60000;

        if (state.serverDown > 0) {
          petItem.text = t('petFire');
          petItem.tooltip = t('petFireTip');
        } else if (state.cpuPct >= 85) {
          petItem.text = t('petHot');
          petItem.tooltip = t('petHotTip', { cpu: state.cpuPct });
        } else if (state.keystrokes.length >= 25) {
          petItem.text = t('petCombo');
          petItem.tooltip = t('petComboTip', { count: state.keystrokes.length });
        } else if (idleMin >= 5) {
          petItem.text = t('petIdle');
          petItem.tooltip = t('petIdleTip', { min: Math.floor(idleMin) });
        } else {
          petItem.text = t('petCoding');
          petItem.tooltip = t('petCodingTip');
        }
      };
      updatePet();
      timers.push(setInterval(updatePet, 3000));
    } else {
      petItem.hide();
    }

    // 3. Coding Time
    if (cfg.get('enableCodingTime', true)) {
      codeItem.show();
      const updateCodeTime = () => {
        const key = getTodayKey('codeSec');
        let sec = context.globalState.get(key, 0);
        if (Date.now() - state.lastActive < 120000) {
          sec += 10;
          context.globalState.update(key, sec);
        }
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        codeItem.text = `$(code) ${h > 0 ? h + 'h ' : ''}${m}m`;
        codeItem.tooltip = t('codeTimeTip', { h, m });
      };
      updateCodeTime();
      timers.push(setInterval(updateCodeTime, 10000));
    } else {
      codeItem.hide();
    }

    // 4. Code Stats
    if (cfg.get('enableCodeStats', true) && !state.bossMode) {
      statsItem.show();
      const updateStats = () => {
        const now = Date.now();
        state.keystrokes = state.keystrokes.filter(ts => now - ts < 10000);
        const cur = context.globalState.get(getTodayKey('codeStats'), { add: 0, del: 0, chars: 0 });
        statsItem.text = `$(diff) +${cur.add}/-${cur.del}`;
        statsItem.tooltip = t('statsTip', { ...cur, cpm: state.keystrokes.length * 6 });
      };
      updateStats();
      timers.push(setInterval(updateStats, 3000));
    } else {
      statsItem.hide();
    }

    // 5. Git Guard
    if (cfg.get('enableGitGuard', true)) {
      const checkGit = async () => {
        const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!folder) return gitItem.hide();
        const out = await runCmd('git status --porcelain', folder);
        if (!out) {
          state.dirtySince = null;
          return gitItem.hide();
        }
        const count = out.split('\n').filter(Boolean).length;
        if (!state.dirtySince) state.dirtySince = Date.now();
        const dirtyMin = Math.floor((Date.now() - state.dirtySince) / 60000);

        if (count >= cfg.get('gitWarnFiles', 10) || dirtyMin >= cfg.get('gitWarnMinutes', 60)) {
          gitItem.text = `$(git-commit) ${t('gitText', { count })}`;
          gitItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
          gitItem.tooltip = t('gitTip', { count, min: dirtyMin });
          gitItem.show();
        } else {
          gitItem.hide();
        }
      };
      checkGit();
      timers.push(setInterval(checkGit, 120000));
    } else {
      gitItem.hide();
    }

    // 6. Hardware Monitor
    if (cfg.get('enableSysMonitor', true)) {
      sysItem.show();
      const isRemote = Boolean(vscode.env.remoteName);
      const hostIcon = isRemote ? '$(server)' : '$(device-desktop)';
      const env = isRemote ? t('envRemote') : t('envLocal');
      const enableDiskPorts = cfg.get('enableDiskAndPorts', true);

      if (enableDiskPorts) {
        updateDiskInfo();
        timers.push(setInterval(updateDiskInfo, 30000));
      } else {
        state.diskInfo = null;
      }

      const updateSys = () => {
        const curr = readCpu();
        const cpuPct = curr.total === prevCpu.total
          ? 0
          : Math.round((1 - (curr.idle - prevCpu.idle) / (curr.total - prevCpu.total)) * 100);
        prevCpu = curr;
        state.cpuPct = cpuPct;

        const memPct = Math.round((1 - os.freemem() / os.totalmem()) * 100);
        sysItem.text = `${hostIcon} CPU ${cpuPct}% | MEM ${memPct}%`;

        let tip = t('sysTip', {
          env,
          host: os.hostname(),
          cores: os.cpus().length,
          free: (os.freemem() / 1073741824).toFixed(1),
          total: (os.totalmem() / 1073741824).toFixed(1)
        });
        if (os.platform() !== 'win32') {
          tip += t('sysLoad', { load: os.loadavg().map(n => n.toFixed(2)).join(', ') });
        }
        if (enableDiskPorts) {
          if (state.diskInfo) tip += t('sysDisk', state.diskInfo);
          tip += t('sysPortsHint');
        }
        sysItem.tooltip = tip;
      };
      updateSys();
      timers.push(setInterval(updateSys, Math.max(1, cfg.get('sysRefreshSec', 3)) * 1000));
    } else {
      sysItem.hide();
    }

    // 7. Server Check
    if (cfg.get('enableServerCheck', true)) {
      checkServers();
      timers.push(setInterval(checkServers, Math.max(10, cfg.get('serverCheckSec', 60)) * 1000));
    } else {
      srvItem.hide();
      state.serverDown = 0;
    }

    // 8. Countdown
    if (cfg.get('enableCountdown', true) && !state.bossMode) {
      countdownItem.show();
      const updateCountdown = () => {
        const now = Date.now();
        const startMs = parseTimeToday(cfg.get('workStartTime', '09:00'));
        const endMs = parseTimeToday(cfg.get('workEndTime', '18:30'));
        const leftMs = endMs - now;

        const payday = cfg.get('payday', 15);
        const today = new Date();
        let nextPay = new Date(today.getFullYear(), today.getMonth(), payday);
        if (today.getDate() > payday) {
          nextPay = new Date(today.getFullYear(), today.getMonth() + 1, payday);
        }
        const days = Math.ceil((nextPay.setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
        const payText = days === 0 ? t('payToday') : t('payDays', { days });

        if (leftMs <= 0) {
          countdownItem.text = `$(sparkle) ${t('offWork')}`;
          countdownItem.tooltip = t('offWorkTip', { day: payday, payText });
        } else {
          const totalMin = Math.ceil(leftMs / 60000);
          const h = Math.floor(totalMin / 60);
          const m = totalMin % 60;
          const pct = Math.max(0, Math.min(100, Math.round(((now - startMs) / Math.max(1, endMs - startMs)) * 100)));
          countdownItem.text = `$(clock) ${h}h${m}m`;
          countdownItem.tooltip = t('workLeftTip', { h, m, bar: makeBar(pct), pct, day: payday, payText });
        }
      };
      updateCountdown();
      timers.push(setInterval(updateCountdown, 30000));
    } else {
      countdownItem.hide();
    }

    // 9. Water Reminder
    if (cfg.get('enableWaterReminder', true) && !state.bossMode) {
      waterItem.show();
      if (!state.nextDrinkAt) resetWater();
      const updateWater = () => {
        const leftMin = Math.ceil((state.nextDrinkAt - Date.now()) / 60000);
        if (leftMin <= 0) {
          waterItem.text = `$(bell-dot) ${t('waterAlert')}`;
          waterItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
          waterItem.tooltip = t('waterAlertTip');
          if (!state.reminded) {
            state.reminded = true;
            const btn = t('waterBtn');
            vscode.window.showInformationMessage(t('waterPopup'), btn).then(sel => {
              if (sel === btn) vscode.commands.executeCommand(`${CFG_SECTION}.drinkWater`);
            });
          }
        } else {
          waterItem.text = `$(beaker) ${leftMin}m`;
          waterItem.backgroundColor = undefined;
          waterItem.tooltip = t('waterTip', { min: leftMin });
        }
      };
      updateWater();
      timers.push(setInterval(updateWater, 30000));
    } else {
      waterItem.hide();
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand(`${CFG_SECTION}.toggleBossMode`, () => {
      state.bossMode = !state.bossMode;
      startAll();
    }),
    vscode.commands.registerCommand(`${CFG_SECTION}.checkServers`, checkServers),
    vscode.commands.registerCommand(`${CFG_SECTION}.showPorts`, showListeningPorts),
    vscode.commands.registerCommand(`${CFG_SECTION}.drinkWater`, () => {
      resetWater();
      startAll();
    }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration(CFG_SECTION)) {
        if (e.affectsConfiguration(`${CFG_SECTION}.waterIntervalMin`)) resetWater();
        startAll();
      }
    }),
    { dispose: clearTimers }
  );

  startAll();
}

function deactivate() {}

module.exports = { activate, deactivate };
