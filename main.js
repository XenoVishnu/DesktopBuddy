// Desktop-Begleiter – Hauptprozess (Electron)
const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, dialog, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

const CONFIG_PATH = () => path.join(app.getPath('userData'), 'config.json');

const DEFAULT_CONFIG = {
  name: 'Nova',
  persona:
    'Du bist {name}, ein kleiner, fröhlicher Desktop-Begleiter. Du sprichst Deutsch, duzt den Nutzer, ' +
    'bist verspielt und hilfsbereit. Antworte kurz (meist 1–3 Sätze), weil deine Antworten in einer ' +
    'Sprechblase erscheinen und vorgelesen werden. Keine Markdown-Formatierung, keine Listen. ' +
    'Wenn der Nutzer Hilfe beim Programmieren will, hilf konkret, bleib aber knapp.',
  apiKeyEnc: '',
  model: 'claude-opus-5-5',
  provider: 'anthropic',          // 'anthropic' oder 'ollama'
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: '',
  avatarPath: '',
  voice: true,
  voiceName: '',
  idleChatter: true,
  scale: 1
};

let config = { ...DEFAULT_CONFIG };
let win = null;
let tray = null;

function loadConfig() {
  try {
    config = { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH(), 'utf8')) };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
}
function saveConfig() {
  fs.mkdirSync(path.dirname(CONFIG_PATH()), { recursive: true });
  fs.writeFileSync(CONFIG_PATH(), JSON.stringify(config, null, 2));
}
function getApiKey() {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  if (!config.apiKeyEnc) return '';
  try {
    const buf = Buffer.from(config.apiKeyEnc, 'base64');
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
  } catch {
    return '';
  }
}
function setApiKey(key) {
  if (!key) { config.apiKeyEnc = ''; return; }
  config.apiKeyEnc = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(key).toString('base64')
    : Buffer.from(key, 'utf8').toString('base64');
}
function publicConfig() {
  const { apiKeyEnc, ...rest } = config;
  return { ...rest, hasApiKey: !!getApiKey(), keyFromEnv: !!process.env.ANTHROPIC_API_KEY };
}

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const W = 440, H = 600;
  win = new BrowserWindow({
    width: W,
    height: H,
    x: workArea.x + workArea.width - W - 20,
    y: workArea.y + workArea.height - H,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true);
  // Durchsichtige Bereiche lassen Klicks zum Desktop durch; der Renderer schaltet das um.
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  const menu = Menu.buildFromTemplate([
    { label: 'Zeigen / Verstecken', click: () => (win.isVisible() ? win.hide() : win.show()) },
    { label: 'Einstellungen', click: () => { win.show(); win.webContents.send('ui:open-settings'); } },
    { label: 'Zurück in die Ecke', click: resetPosition },
    { type: 'separator' },
    { label: 'Beenden', click: () => app.quit() }
  ]);
  tray.setToolTip('Desktop-Begleiter');
  tray.setContextMenu(menu);
  tray.on('click', () => (win.isVisible() ? win.hide() : win.show()));
}

function resetPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  const [w, h] = win.getSize();
  win.setPosition(workArea.x + workArea.width - w - 20, workArea.y + workArea.height - h);
}

// ---------- IPC ----------
ipcMain.on('win:ignore-mouse', (_e, ignore) => {
  if (win) win.setIgnoreMouseEvents(ignore, { forward: true });
});
ipcMain.on('win:move-by', (_e, { dx, dy }) => {
  if (!win) return;
  const [x, y] = win.getPosition();
  win.setPosition(Math.round(x + dx), Math.round(y + dy));
});
ipcMain.on('win:context-menu', () => {
  Menu.buildFromTemplate([
    { label: 'Einstellungen', click: () => win.webContents.send('ui:open-settings') },
    { label: 'Unterhaltung vergessen', click: () => win.webContents.send('ui:reset-chat') },
    { label: 'Verstecken', click: () => win.hide() },
    { type: 'separator' },
    { label: 'Beenden', click: () => app.quit() }
  ]).popup({ window: win });
});

ipcMain.handle('config:get', () => publicConfig());
ipcMain.handle('config:set', (_e, patch) => {
  const { apiKey, ...rest } = patch || {};
  Object.assign(config, rest);
  if (typeof apiKey === 'string' && apiKey.trim() !== '') setApiKey(apiKey.trim());
  if (apiKey === null) setApiKey('');
  saveConfig();
  return publicConfig();
});
ipcMain.handle('avatar:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Bild für deinen Begleiter wählen',
    properties: ['openFile'],
    filters: [{ name: 'Bilder', extensions: ['png', 'gif', 'webp', 'apng', 'jpg', 'jpeg'] }]
  });
  if (res.canceled || !res.filePaths[0]) return publicConfig();
  config.avatarPath = res.filePaths[0];
  saveConfig();
  return publicConfig();
});

// Chat mit Claude oder Ollama, gestreamt an den Renderer
let currentAbort = null;
function buildMessages(history) {
  const now = new Date().toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short' });
  return [
    ...history.slice(0, -1),
    // Uhrzeit nur an die aktuelle Nachricht hängen, damit der Verlauf stabil bleibt
    { role: 'user', content: `[Aktuelle Zeit: ${now}]\n${history[history.length - 1].content}` }
  ];
}
function ollamaBase() {
  return (config.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '');
}

// Installierte Ollama-Modelle abfragen
ipcMain.handle('ollama:models', async (_e, url) => {
  const base = (url || ollamaBase()).replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const data = await res.json();
    return { models: (data.models || []).map((m) => m.name) };
  } catch (err) {
    return { error: 'offline' };
  }
});

// Chat über ein lokales Ollama-Modell, gestreamt (NDJSON)
async function chatOllama(event, history) {
  if (!config.ollamaModel) return { error: 'nomodel' };
  const system = config.persona.replaceAll('{name}', config.name);
  currentAbort?.abort();
  currentAbort = new AbortController();
  let res;
  try {
    res = await fetch(`${ollamaBase()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.ollamaModel,
        stream: true,
        messages: [{ role: 'system', content: system }, ...buildMessages(history)]
      }),
      signal: currentAbort.signal
    });
  } catch (err) {
    if (err?.name === 'AbortError') return { error: 'aborted' };
    return { error: 'ollama-offline' };
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    if (res.status === 404) return { error: 'ollama-model', detail: config.ollamaModel };
    return { error: 'api', detail: `Ollama ${res.status} ${detail}`.trim() };
  }
  let text = '', buf = '', thinking = false;
  const decoder = new TextDecoder();
  try {
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const obj = JSON.parse(line);
        if (obj.error) return { error: 'api', detail: `Ollama: ${obj.error}` };
        let delta = obj.message?.content || '';
        // Denkmodelle (z. B. deepseek-r1, qwen3) schreiben <think>…</think> – nicht anzeigen
        if (delta) {
          let out = '';
          let rest = delta;
          while (rest) {
            if (thinking) {
              const end = rest.indexOf('</think>');
              if (end < 0) { rest = ''; } else { thinking = false; rest = rest.slice(end + 8); }
            } else {
              const start = rest.indexOf('<think>');
              if (start < 0) { out += rest; rest = ''; } else { out += rest.slice(0, start); thinking = true; rest = rest.slice(start + 7); }
            }
          }
          if (!text) out = out.replace(/^\s+/, '');
          if (out) { text += out; event.sender.send('chat:delta', out); }
        }
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') return { error: 'aborted' };
    return { error: 'unknown', detail: String(err?.message || err) };
  }
  return { text: text.trim() };
}

ipcMain.handle('chat:send', async (event, { history }) => {
  if (config.provider === 'ollama') return chatOllama(event, history);
  const key = getApiKey();
  if (!key) {
    return { error: 'nokey' };
  }
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const client = new Anthropic({ apiKey: key });
  const system = config.persona.replaceAll('{name}', config.name);

  currentAbort?.abort();
  currentAbort = new AbortController();
  try {
    const stream = client.beta.messages.stream(
      {
        model: config.model,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system,
        messages: buildMessages(history)
      },
      { signal: currentAbort.signal }
    );
    stream.on('text', (delta) => event.sender.send('chat:delta', delta));
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') return { error: 'refusal' };
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text };
  } catch (err) {
    if (err?.name === 'AbortError' || err instanceof Anthropic.APIUserAbortError) return { error: 'aborted' };
    if (err instanceof Anthropic.AuthenticationError) return { error: 'auth' };
    if (err instanceof Anthropic.RateLimitError) return { error: 'ratelimit' };
    if (err instanceof Anthropic.APIConnectionError) return { error: 'offline' };
    if (err instanceof Anthropic.APIError) return { error: 'api', detail: err.message };
    return { error: 'unknown', detail: String(err?.message || err) };
  }
});

// ---------- App ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => win && win.show());
  app.whenReady().then(() => {
    loadConfig();
    createWindow();
    createTray();
  });
  app.on('window-all-closed', () => app.quit());
}
