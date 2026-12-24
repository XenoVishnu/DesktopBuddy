// Desktop-Begleiter – Oberfläche
const api = window.companion;
const $ = (id) => document.getElementById(id);

const character = $('character');
const bubble = $('bubble');
const bubbleText = $('bubble-text');
const voicePanel = $('voice');
const inputBar = $('input-bar');
const input = $('input');
const settings = $('settings');

let cfg = {};
let history = [];          // [{role, content}]
let busy = false;
let hideBubbleTimer = null;
let lastInteraction = Date.now();

// ---------- Klicks durch durchsichtige Bereiche durchlassen ----------
let mouseOverUi = false;
document.addEventListener('mousemove', (e) => {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const over = !!(el && el.closest('.interactive'));
  if (over !== mouseOverUi) {
    mouseOverUi = over;
    api.ignoreMouse(!over && !dragging);
  }
});
document.addEventListener('mouseleave', () => { if (!dragging) { mouseOverUi = false; api.ignoreMouse(true); } });

// ---------- Ziehen vs. Klicken ----------
let dragging = false, moved = 0, lastX = 0, lastY = 0;
character.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  dragging = true; moved = 0; lastX = e.screenX; lastY = e.screenY;
  api.ignoreMouse(false);
});
window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  const dx = e.screenX - lastX, dy = e.screenY - lastY;
  lastX = e.screenX; lastY = e.screenY;
  moved += Math.abs(dx) + Math.abs(dy);
  if (moved > 4) api.moveBy(dx, dy);
});
window.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  if (moved <= 4) onCharacterClick();
});
character.addEventListener('contextmenu', (e) => { e.preventDefault(); api.contextMenu(); });

function onCharacterClick() {
  lastInteraction = Date.now();
  playOnce('hop', 500);
  if (inputBar.classList.contains('hidden')) {
    inputBar.classList.remove('hidden');
    input.focus();
  } else if (!input.value) {
    inputBar.classList.add('hidden');
  } else {
    input.focus();
  }
}

// ---------- Animationen ----------
function setState(state) {
  character.classList.remove('idle', 'thinking', 'talking');
  character.classList.add(state);
}
function playOnce(cls, ms) {
  character.classList.add(cls);
  setTimeout(() => character.classList.remove(cls), ms);
}
(function blinkLoop() {
  setTimeout(() => {
    if (Math.random() < 0.12) playOnce('wink', 700);
    else playOnce('blink', 140);
    blinkLoop();
  }, 2500 + Math.random() * 3500);
})();

// ---------- Sprechblase ----------
function showBubble(text, { autoHide = true } = {}) {
  clearTimeout(hideBubbleTimer);
  bubble.classList.remove('hidden');
  bubbleText.textContent = text;
  bubble.scrollTop = bubble.scrollHeight;
  if (autoHide) scheduleHide(text);
}
function scheduleHide(text) {
  clearTimeout(hideBubbleTimer);
  const ms = Math.min(25000, 4000 + text.length * 70);
  hideBubbleTimer = setTimeout(() => {
    if (!busy && !speaking) bubble.classList.add('hidden');
  }, ms);
}
// Schreibmaschinen-Effekt für fertige Texte
async function typeOut(text) {
  bubble.classList.remove('hidden');
  bubbleText.textContent = '';
  for (let i = 0; i < text.length; i++) {
    bubbleText.textContent += text[i];
    if (i % 2 === 0) await new Promise((r) => setTimeout(r, 18));
  }
  scheduleHide(text);
}

// ---------- Stimme (Windows-Sprachausgabe über Chromium) ----------
let voices = [];
let speaking = false;
function loadVoices() {
  voices = speechSynthesis.getVoices();
  fillVoiceSelect();
}
speechSynthesis.onvoiceschanged = loadVoices;
loadVoices();

function pickVoice() {
  if (cfg.voiceName) {
    const v = voices.find((v) => v.name === cfg.voiceName);
    if (v) return v;
  }
  return voices.find((v) => v.lang?.startsWith('de') && /natural|online/i.test(v.name))
      || voices.find((v) => v.lang?.startsWith('de'))
      || null;
}
function cleanForSpeech(text) {
  return text.replace(/```[\s\S]*?```/g, ' (Code siehe Sprechblase) ')
             .replace(/[*_#`>]/g, '')
             .replace(/https?:\/\/\S+/g, 'Link');
}
function speak(text) {
  return new Promise((resolve) => {
    if (!cfg.voice || !text.trim()) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(cleanForSpeech(text));
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'de-DE'; }
    u.rate = 1.05; u.pitch = 1.25;
    u.onstart = () => { speaking = true; setState('talking'); voicePanel.classList.remove('hidden'); };
    u.onboundary = () => { energy = 1; };
    const done = () => {
      speaking = false; setState('idle'); voicePanel.classList.add('hidden');
      scheduleHide(bubbleText.textContent);
      resolve();
    };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  });
}

// Wellenform (simuliert, folgt den Wortgrenzen)
const wave = $('wave'), wctx = wave.getContext('2d');
let energy = 0, t = 0;
(function drawWave() {
  requestAnimationFrame(drawWave);
  if (voicePanel.classList.contains('hidden')) return;
  t += 0.15; energy = Math.max(0.25, energy * 0.94);
  const W = wave.width, H = wave.height, n = 42, bw = W / n;
  wctx.clearRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const env = Math.sin((i / n) * Math.PI);
    const h = Math.max(2, H * 0.9 * env * energy * (0.35 + 0.65 * Math.abs(Math.sin(t + i * 0.55) * Math.cos(t * 0.7 + i * 0.3))));
    const g = wctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#7cf3d0'); g.addColorStop(1, '#b38cff');
    wctx.fillStyle = g;
    wctx.fillRect(i * bw + 1, (H - h) / 2, bw - 2, h);
  }
})();

// ---------- Chat ----------
let streamBuffer = '';
api.onDelta((d) => {
  if (streamBuffer === '') setState('talking');
  streamBuffer += d;
  showBubble(streamBuffer, { autoHide: false });
});

const ERRORS = {
  nokey: 'Ich brauche noch einen API-Schlüssel, damit ich denken kann. Rechtsklick auf mich → Einstellungen.',
  auth: 'Hmm, der API-Schlüssel scheint nicht zu stimmen. Schau mal in die Einstellungen.',
  ratelimit: 'Puh, zu viele Anfragen gerade. Gib mir einen Moment!',
  offline: 'Ich komme gerade nicht ins Internet.',
  refusal: 'Dazu sage ich lieber nichts. Worüber wollen wir sonst reden?',
  nomodel: 'Wähl in den Einstellungen noch ein Ollama-Modell für mich aus.',
  'ollama-offline': 'Ich erreiche Ollama nicht. Läuft Ollama auf deinem PC?',
  aborted: '',
};

async function send(text) {
  if (!text.trim() || busy) return;
  busy = true;
  lastInteraction = Date.now();
  speechSynthesis.cancel();
  history.push({ role: 'user', content: text });
  history = history.slice(-30);
  if (history[0]?.role !== 'user') history.shift();

  streamBuffer = '';
  setState('thinking');
  showBubble('…', { autoHide: false });

  const res = await api.chat(history);
  busy = false;
  if (res.error) {
    history.pop();
    setState('idle');
    let msg = ERRORS[res.error] ?? `Da ist etwas schiefgelaufen: ${res.detail || res.error}`;
    if (res.error === 'ollama-model') msg = `Das Modell „${res.detail}“ kenne ich in Ollama nicht. Lade es mit: ollama pull ${res.detail}`;
    if (msg) { showBubble(msg); if (res.error === 'nokey' || res.error === 'nomodel') openSettings(); }
    return;
  }
  history.push({ role: 'assistant', content: res.text });
  showBubble(res.text, { autoHide: false });
  setState('idle');
  await speak(res.text);
  if (!cfg.voice) scheduleHide(res.text);
}

inputBar.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = '';
  send(text);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { input.value = ''; inputBar.classList.add('hidden'); }
});

// ---------- Von selbst reden ----------
const IDLE_LINES = [
  'Brauchst du Hilfe beim Coden? Klick mich einfach an!',
  'Vergiss nicht, ab und zu etwas zu trinken.',
  'Ich bin noch da! Falls du reden willst.',
  'Kleine Pause? Deine Augen werden es dir danken.',
  'Worauf hast du heute Lust?',
  'Bip bup. Alles im grünen Bereich.',
];
setInterval(() => {
  if (!cfg.idleChatter || busy || speaking) return;
  if (!inputBar.classList.contains('hidden') || !settings.classList.contains('hidden')) return;
  if (Date.now() - lastInteraction < 8 * 60 * 1000) return;
  if (Math.random() > 0.35) return;
  lastInteraction = Date.now();
  const line = IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)];
  playOnce('wave', 1500);
  typeOut(line).then(() => speak(line));
}, 60 * 1000);

// ---------- Einstellungen ----------
function fillVoiceSelect() {
  const sel = $('s-voicename');
  if (!sel) return;
  const cur = cfg.voiceName || '';
  sel.innerHTML = '';
  const auto = document.createElement('option');
  auto.value = ''; auto.textContent = 'Automatisch (Deutsch)';
  sel.appendChild(auto);
  for (const v of voices) {
    const o = document.createElement('option');
    o.value = v.name; o.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(o);
  }
  sel.value = cur;
}
function openSettings() {
  $('s-name').value = cfg.name;
  $('s-persona').value = cfg.persona;
  $('s-key').value = '';
  $('s-key-hint').textContent = cfg.keyFromEnv
    ? 'Wird aus der Umgebungsvariable ANTHROPIC_API_KEY gelesen.'
    : cfg.hasApiKey ? 'Ein Schlüssel ist gespeichert (verschlüsselt). Leer lassen, um ihn zu behalten.'
    : 'Noch kein Schlüssel. Bekommst du unter console.anthropic.com.';
  $('s-avatar-path').textContent = cfg.avatarPath || 'Standardfigur';
  $('s-provider').value = cfg.provider || 'anthropic';
  $('s-ollama-url').value = cfg.ollamaUrl || 'http://localhost:11434';
  updateProviderSections();
  if ($('s-provider').value === 'ollama') loadOllamaModels();
  $('s-voice').checked = cfg.voice;
  $('s-idle').checked = cfg.idleChatter;
  $('s-scale').value = cfg.scale;
  fillVoiceSelect();
  settings.classList.remove('hidden');
}
function updateProviderSections() {
  const ollama = $('s-provider').value === 'ollama';
  $('sec-ollama').classList.toggle('hidden', !ollama);
  $('sec-anthropic').classList.toggle('hidden', ollama);
}
async function loadOllamaModels() {
  const sel = $('s-ollama-model'), hint = $('s-ollama-hint');
  hint.textContent = 'Suche Modelle…';
  const res = await api.ollamaModels($('s-ollama-url').value.trim());
  const wanted = sel.value || cfg.ollamaModel || '';
  sel.innerHTML = '';
  const models = res.models || [];
  if (wanted && !models.includes(wanted)) models.unshift(wanted);
  for (const m of models) {
    const o = document.createElement('option'); o.value = m; o.textContent = m; sel.appendChild(o);
  }
  sel.value = wanted || models[0] || '';
  if (res.error) hint.textContent = 'Ollama nicht erreichbar. Läuft es? (ollama serve)';
  else if (!res.models.length) hint.textContent = 'Keine Modelle installiert. Z. B.: ollama pull llama3.2';
  else hint.textContent = `${res.models.length} Modell(e) gefunden`;
}
$('s-provider').onchange = () => { updateProviderSections(); if ($('s-provider').value === 'ollama') loadOllamaModels(); };
$('s-ollama-refresh').onclick = loadOllamaModels;
$('s-ollama-url').onchange = loadOllamaModels;

$('s-cancel').onclick = () => settings.classList.add('hidden');
$('s-save').onclick = async () => {
  cfg = await api.setConfig({
    name: $('s-name').value.trim() || 'Nova',
    persona: $('s-persona').value,
    apiKey: $('s-key').value,
    provider: $('s-provider').value,
    ollamaUrl: $('s-ollama-url').value.trim() || 'http://localhost:11434',
    ollamaModel: $('s-ollama-model').value,
    voice: $('s-voice').checked,
    voiceName: $('s-voicename').value,
    idleChatter: $('s-idle').checked,
    scale: Number($('s-scale').value),
  });
  applyConfig();
  settings.classList.add('hidden');
  showBubble('Gespeichert!');
};
$('s-avatar').onclick = async () => { cfg = await api.chooseAvatar(); applyConfig(); $('s-avatar-path').textContent = cfg.avatarPath || 'Standardfigur'; };
$('s-avatar-reset').onclick = async () => { cfg = await api.setConfig({ avatarPath: '' }); applyConfig(); $('s-avatar-path').textContent = 'Standardfigur'; };

api.onOpenSettings(openSettings);
api.onResetChat(() => { history = []; showBubble('Okay, frischer Start!'); });

function applyConfig() {
  $('stage').style.transform = `scale(${cfg.scale || 1})`;
  const img = $('custom-avatar');
  if (cfg.avatarPath) {
    img.src = 'file:///' + cfg.avatarPath.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
    img.classList.remove('hidden');
    $('nova').classList.add('hidden');
  } else {
    img.classList.add('hidden');
    $('nova').classList.remove('hidden');
  }
}

// ---------- Start ----------
(async () => {
  cfg = await api.getConfig();
  applyConfig();
  setTimeout(() => {
    playOnce('wave', 1500);
    const hello = `Hey! Ich bin ${cfg.name}, dein Desktop-Begleiter. Klick mich an, wenn du reden willst!`;
    typeOut(hello).then(() => speak(hello));
    if (cfg.provider === 'ollama' ? !cfg.ollamaModel : !cfg.hasApiKey) {
      setTimeout(() => showBubble(cfg.provider === 'ollama' ? ERRORS.nomodel : ERRORS.nokey), 9000);
    }
  }, 600);
})();
