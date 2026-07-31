const { app, BrowserWindow, ipcMain, globalShortcut, screen, Tray, Menu, nativeImage, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const https = require('https');

let mainWindow;
let pollTimer;
let dotaTimer;
let state;
let tray;
let isQuitting = false;

const STEAM64_BASE = 76561197960265728n;
const DEFAULT_STATE = {
  settings: {
    overlayMode: true,
    clickThrough: false,
    alwaysOnTop: true,
    launchAtStartup: false,
    pollSeconds: 45,
    winLP: 25,
    lossLP: 25,
    sound: true,
    compact: false,
    windowBounds: null
  },
  activeAccountId: null,
  season: { id: 'season-1', name: 'Season 1', startedAt: '2026-07-30T00:00:00.000Z' },
  accounts: []
};

function dataPath() {
  return path.join(app.getPath('userData'), 'turbo-rank-data.json');
}
function loadState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(dataPath(), 'utf8'));
    return { ...structuredClone(DEFAULT_STATE), ...parsed, settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) } };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}
function saveState() {
  fs.mkdirSync(path.dirname(dataPath()), { recursive: true });
  fs.writeFileSync(dataPath(), JSON.stringify(state, null, 2));
}
function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}
function activeAccount() {
  return state.accounts.find(a => a.id === state.activeAccountId) || null;
}
function normalizeAccountInput(raw) {
  const input = String(raw || '').trim();
  if (!input) throw new Error('Enter a Steam profile URL, SteamID64, Dota friend ID, or OpenDota URL.');
  const numbers = input.match(/\d{5,20}/g) || [];
  let value = numbers[numbers.length - 1] || input;
  if (!/^\d+$/.test(value)) throw new Error('Custom Steam profile names cannot be resolved without a Steam Web API key. Use the numeric Steam profile URL, SteamID64, Dota friend ID, or OpenDota URL.');
  const n = BigInt(value);
  let accountId;
  let steamId64;
  if (n > STEAM64_BASE) {
    steamId64 = n;
    accountId = n - STEAM64_BASE;
  } else {
    accountId = n;
    steamId64 = n + STEAM64_BASE;
  }
  if (accountId <= 0n || accountId > 4294967295n) throw new Error('That numeric ID is outside the valid Steam account range.');
  return { accountId: accountId.toString(), steamId64: steamId64.toString() };
}
function rankFromTotal(totalLP) {
  const tiers = ['Iron','Bronze','Silver','Gold','Platinum','Emerald','Diamond'];
  const safe = Math.max(0, Math.floor(totalLP));
  const divisionSpan = 100;
  const tierSpan = 400;
  if (safe < tiers.length * tierSpan) {
    const tierIndex = Math.floor(safe / tierSpan);
    const inside = safe % tierSpan;
    const divIndex = Math.floor(inside / divisionSpan);
    const division = ['IV','III','II','I'][divIndex];
    return { tier: tiers[tierIndex], division, lp: inside % 100, label: `${tiers[tierIndex]} ${division}`, top: false };
  }
  const topLP = safe - tiers.length * tierSpan;
  if (topLP < 400) return { tier:'Master', division:'', lp:topLP, label:'Master', top:true };
  if (topLP < 800) return { tier:'Grandmaster', division:'', lp:topLP - 400, label:'Grandmaster', top:true };
  return { tier:'Challenger', division:'', lp:topLP - 800, label:'Challenger', top:true };
}
function applyResult(account, result, source, match = {}) {
  const before = rankFromTotal(account.totalLP);
  const delta = result === 'win' ? Number(state.settings.winLP) : -Number(state.settings.lossLP);
  account.totalLP = Math.max(0, account.totalLP + delta);
  const after = rankFromTotal(account.totalLP);
  const item = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    timestamp: new Date().toISOString(), seasonId: state.season.id, result, delta: account.totalLP === 0 && delta < 0 ? -Math.min(before.lp, Math.abs(delta)) : delta,
    source, before, after,
    matchId: match.match_id ? String(match.match_id) : null,
    heroId: match.hero_id || null,
    duration: match.duration || null,
    startTime: match.start_time || null
  };
  account.history.unshift(item);
  account.history = account.history.slice(0, 500);
  if (item.matchId) account.lastProcessedMatchId = item.matchId;
  account.highestLP = Math.max(account.highestLP || 0, account.totalLP);
  account.updatedAt = new Date().toISOString();
  saveState();
  send('state', publicState());
  showResultWindow();
  send('result-animation', item);
  return item;
}

function showResultWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.moveTop();
  mainWindow.focus();
}

function undoLast(account) {
  const item = account.history.shift();
  if (!item) throw new Error('There is no result to undo.');
  account.totalLP = item.before ? totalFromRank(item.before) : Math.max(0, account.totalLP - item.delta);
  if (item.matchId && account.lastProcessedMatchId === item.matchId) account.lastProcessedMatchId = null;
  account.updatedAt = new Date().toISOString();
  saveState();
  send('state', publicState());
  return item;
}
function totalFromRank(r) {
  const tiers = ['Iron','Bronze','Silver','Gold','Platinum','Emerald','Diamond'];
  const idx = tiers.indexOf(r.tier);
  if (idx >= 0) return idx * 400 + ['IV','III','II','I'].indexOf(r.division) * 100 + (r.lp || 0);
  if (r.tier === 'Master') return 2800 + (r.lp || 0);
  if (r.tier === 'Grandmaster') return 3200 + (r.lp || 0);
  return 3600 + (r.lp || 0);
}
function accountStats(account) {
  const currentSeason = account.history.filter(h => (h.seasonId || 'season-1') === state.season.id);
  const wins = currentSeason.filter(h => h.result === 'win').length;
  const losses = currentSeason.filter(h => h.result === 'loss').length;
  let currentStreak = 0;
  if (currentSeason.length) {
    const first = currentSeason[0].result;
    for (const item of currentSeason) {
      if (item.result !== first) break;
      currentStreak += first === 'win' ? 1 : -1;
    }
  }
  let longestWinStreak = 0;
  let running = 0;
  for (const item of [...currentSeason].reverse()) {
    running = item.result === 'win' ? running + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, running);
  }
  const heroCounts = {};
  for (const item of currentSeason) if (item.heroId) heroCounts[item.heroId] = (heroCounts[item.heroId] || 0) + 1;
  const favoriteHeroId = Object.entries(heroCounts).sort((a,b) => b[1] - a[1])[0]?.[0] || null;
  return {
    wins, losses, games: wins + losses,
    winRate: wins + losses ? Math.round((wins / (wins + losses)) * 100) : 0,
    currentStreak,
    longestWinStreak,
    favoriteHeroId
  };
}
function publicState() {
  return {
    ...state,
    accounts: state.accounts.map(a => ({ ...a, rank: rankFromTotal(a.totalLP), highestRank: rankFromTotal(a.highestLP || a.totalLP), stats: accountStats(a) })),
    dotaRunning: global.dotaRunning || false,
    appVersion: app.getVersion()
  };
}
function communityProfile(account) {
  const stats = accountStats(account);
  return {
    schemaVersion: 1,
    accountId: account.accountId,
    steamId64: account.steamId64,
    displayName: account.name,
    seasonId: state.season.id,
    seasonName: state.season.name,
    rating: account.totalLP,
    rank: rankFromTotal(account.totalLP),
    peakRating: account.highestLP || account.totalLP,
    peakRank: rankFromTotal(account.highestLP || account.totalLP),
    stats,
    recentMatches: account.history.filter(h => (h.seasonId || 'season-1') === state.season.id).slice(0, 20),
    updatedAt: account.updatedAt || new Date().toISOString()
  };
}
function requestJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Luvvy-Turbo-Rank/1.0' } }, res => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`OpenDota returned HTTP ${res.statusCode}.`));
        try { resolve(JSON.parse(body)); } catch { reject(new Error('OpenDota returned invalid data.')); }
      });
    });
    req.setTimeout(12000, () => req.destroy(new Error('OpenDota request timed out.')));
    req.on('error', reject);
  });
}
async function checkMatches(manual = false) {
  const account = activeAccount();
  if (!account) return { ok:false, message:'Add or select an account first.' };
  send('check-status', { checking:true });
  try {
    const url = `https://api.opendota.com/api/players/${account.accountId}/matches?game_mode=23&significant=0&limit=10`;
    const matches = await requestJson(url);
    if (!Array.isArray(matches)) throw new Error('Unexpected OpenDota response.');
    const turbo = matches.filter(m => Number(m.game_mode) === 23).sort((a,b) => Number(b.start_time)-Number(a.start_time));
    if (!turbo.length) return { ok:false, message:'No public Turbo matches were found. Match data may be private or delayed.' };
    const newest = turbo[0];
    if (account.lastProcessedMatchId === String(newest.match_id) || account.history.some(h => h.matchId === String(newest.match_id))) {
      return { ok:true, message:'No new Turbo match found.', match:newest };
    }
    const slot = Number(newest.player_slot);
    const playerRadiant = slot < 128;
    const won = Boolean(newest.radiant_win) === playerRadiant;
    const item = applyResult(account, won ? 'win' : 'loss', 'automatic', newest);
    return { ok:true, message:`Recorded ${won ? 'win' : 'loss'} from match ${newest.match_id}.`, item };
  } catch (error) {
    return { ok:false, message:error.message };
  } finally {
    send('check-status', { checking:false });
  }
}
function detectDota() {
  execFile('tasklist', ['/FI', 'IMAGENAME eq dota2.exe', '/NH'], { windowsHide:true }, (err, stdout='') => {
    const running = !err && /dota2\.exe/i.test(stdout);
    if (running !== global.dotaRunning) {
      global.dotaRunning = running;
      send('dota-status', running);
      if (!running && activeAccount()) setTimeout(() => checkMatches(false), 5000);
    }
  });
}
function parseSteamAccounts() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || '', 'Steam', 'config', 'loginusers.vdf'),
    path.join(process.env.ProgramFiles || '', 'Steam', 'config', 'loginusers.vdf')
  ].filter(Boolean);
  const file = candidates.find(p => fs.existsSync(p));
  if (!file) return [];
  const text = fs.readFileSync(file, 'utf8');
  const blocks = [...text.matchAll(/"(7656119\d+)"\s*\{([\s\S]*?)\n\s*\}/g)];
  return blocks.map(m => {
    const get = key => (m[2].match(new RegExp(`"${key}"\\s+"([^"]*)"`, 'i')) || [])[1] || '';
    const normalized = normalizeAccountInput(m[1]);
    return { ...normalized, accountName:get('AccountName'), personaName:get('PersonaName'), mostRecent:get('MostRecent') === '1' };
  }).sort((a,b) => Number(b.mostRecent)-Number(a.mostRecent));
}

function restoreWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(Boolean(state.settings.alwaysOnTop), 'screen-saver');
  mainWindow.moveTop();
  mainWindow.focus();
}

function createTray() {
  if (tray) return;
  const trayIconPath = path.join(__dirname, '..', 'assets', 'tray-icon.png');
  const icon = nativeImage.createFromPath(trayIconPath).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Luvvy Turbo Rank');

  const rebuildMenu = () => {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '👁 Show', click: restoreWindow },
      { label: state.settings.compact ? '⛶ Full dashboard' : '◫ Compact overlay', click: () => {
        const compact = !state.settings.compact;
        state.settings.compact = compact;
        saveState();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setSize(compact ? 360 : 420, compact ? 220 : 680, true);
          send('state', publicState());
          restoreWindow();
        }
        rebuildMenu();
      } },
      { label: '🔄 Check for match', click: () => checkMatches(true) },
      { type: 'separator' },
      { label: '🚪 Exit', click: () => { isQuitting = true; app.quit(); } }
    ]));
  };

  tray.on('click', restoreWindow);
  tray.on('double-click', restoreWindow);
  rebuildMenu();
}

function createWindow() {
  const bounds = state.settings.windowBounds || { width: 420, height: 680 };
  mainWindow = new BrowserWindow({
    width: bounds.width || 420, height: bounds.height || 680,
    x: bounds.x, y: bounds.y,
    minWidth: 330, minHeight: 210,
    frame: false, transparent: true, backgroundColor:'#00000000',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    alwaysOnTop: state.settings.alwaysOnTop,
    skipTaskbar: false,
    webPreferences: { preload:path.join(__dirname,'preload.js'), contextIsolation:true, nodeIntegration:false }
  });
  mainWindow.loadFile(path.join(__dirname,'index.html'));
  mainWindow.setAlwaysOnTop(state.settings.alwaysOnTop, 'screen-saver');
  if (state.settings.clickThrough) mainWindow.setIgnoreMouseEvents(true, { forward:true });
  mainWindow.on('moved', persistBounds);
  mainWindow.on('resized', persistBounds);
  mainWindow.on('close', event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => mainWindow = null);
}
function persistBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  state.settings.windowBounds = mainWindow.getBounds();
  saveState();
}
function restartPoll() {
  clearInterval(pollTimer);
  pollTimer = setInterval(() => checkMatches(false), Math.max(20, Number(state.settings.pollSeconds)) * 1000);
}
app.whenReady().then(() => {
  state = loadState();
  createWindow();
  createTray();
  restartPoll();
  detectDota();
  dotaTimer = setInterval(detectDota, 5000);
  globalShortcut.register('CommandOrControl+Shift+L', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) mainWindow.hide(); else mainWindow.show();
  });
  globalShortcut.register('CommandOrControl+Shift+I', () => {
    state.settings.clickThrough = !state.settings.clickThrough;
    mainWindow.setIgnoreMouseEvents(state.settings.clickThrough, { forward:true });
    saveState(); send('state', publicState());
  });
});
app.on('window-all-closed', () => {});
app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); clearInterval(pollTimer); clearInterval(dotaTimer); });

ipcMain.handle('get-state', () => publicState());
ipcMain.handle('get-steam-accounts', () => parseSteamAccounts());
ipcMain.handle('add-account', (_e, payload) => {
  const ids = normalizeAccountInput(payload.input);
  if (state.accounts.some(a => a.accountId === ids.accountId)) throw new Error('That account already exists.');
  const bronzeIV = 400;
  const account = {
    id: `account-${ids.accountId}`, ...ids,
    name: String(payload.name || '').trim() || `Dota ${ids.accountId}`,
    totalLP: bronzeIV, highestLP: bronzeIV,
    history: [], lastProcessedMatchId:null,
    createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
  };
  state.accounts.push(account); state.activeAccountId = account.id; saveState();
  return publicState();
});
ipcMain.handle('remove-account', (_e, id) => {
  state.accounts = state.accounts.filter(a => a.id !== id);
  if (state.activeAccountId === id) state.activeAccountId = state.accounts[0]?.id || null;
  saveState(); return publicState();
});
ipcMain.handle('select-account', (_e,id) => { state.activeAccountId=id; saveState(); return publicState(); });
ipcMain.handle('rename-account', (_e,{id,name}) => { const a=state.accounts.find(x=>x.id===id); if(a) a.name=String(name||'').trim()||a.name; saveState(); return publicState(); });
ipcMain.handle('manual-result', (_e,result) => { const a=activeAccount(); if(!a) throw new Error('Add an account first.'); return applyResult(a,result,'manual'); });
ipcMain.handle('undo', () => { const a=activeAccount(); if(!a) throw new Error('Add an account first.'); return undoLast(a); });
ipcMain.handle('check-matches', () => checkMatches(true));
ipcMain.handle('update-settings', (_e, patch) => {
  state.settings = { ...state.settings, ...patch };
  if ('alwaysOnTop' in patch) mainWindow.setAlwaysOnTop(Boolean(patch.alwaysOnTop), 'screen-saver');
  if ('clickThrough' in patch) mainWindow.setIgnoreMouseEvents(Boolean(patch.clickThrough), { forward:true });
  if ('launchAtStartup' in patch) app.setLoginItemSettings({ openAtLogin:Boolean(patch.launchAtStartup), path:process.execPath });
  if ('pollSeconds' in patch) restartPoll();
  saveState(); return publicState();
});
ipcMain.handle('set-mode', (_e, compact) => {
  state.settings.compact = Boolean(compact); saveState();
  if (compact) mainWindow.setSize(360, 220, true); else mainWindow.setSize(420, 680, true);
  return publicState();
});
ipcMain.handle('reset-season', (_e, payload = {}) => {
  const nextName = String(payload.name || '').trim() || `Season ${Number((state.season.id.match(/\d+/) || ['1'])[0]) + 1}`;
  const nextNumber = Number((state.season.id.match(/\d+/) || ['1'])[0]) + 1;
  for (const account of state.accounts) {
    account.seasons = account.seasons || [];
    account.seasons.unshift({
      id: state.season.id,
      name: state.season.name,
      endedAt: new Date().toISOString(),
      finalRating: account.totalLP,
      finalRank: rankFromTotal(account.totalLP),
      peakRating: account.highestLP || account.totalLP,
      peakRank: rankFromTotal(account.highestLP || account.totalLP),
      stats: accountStats(account)
    });
    account.totalLP = 400;
    account.highestLP = 400;
    account.updatedAt = new Date().toISOString();
  }
  state.season = { id: `season-${nextNumber}`, name: nextName, startedAt: new Date().toISOString() };
  saveState();
  send('state', publicState());
  return publicState();
});
ipcMain.handle('export-community-profile', async () => {
  const account = activeAccount();
  if (!account) throw new Error('Add or select an account first.');
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export community profile',
    defaultPath: `${account.accountId}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok:false, canceled:true };
  fs.writeFileSync(result.filePath, JSON.stringify(communityProfile(account), null, 2));
  return { ok:true, filePath:result.filePath };
});
ipcMain.handle('open-community-site', () => shell.openExternal('https://luvvydev.github.io/Dota2-Turbo-Ranked/'));
ipcMain.handle('window-action', (_e, action) => {
  if (action==='minimize') mainWindow.minimize();
  if (action==='close' || action==='hide') mainWindow.hide();
  if (action==='exit') { isQuitting = true; app.quit(); }
});
