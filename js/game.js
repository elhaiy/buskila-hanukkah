/* גיבורי המכבים — Hanukkah platform adventure */
(() => {
'use strict';

// The world is 540 units tall. The visible view (W x VH) adapts to the screen shape:
// wide phones see more to the sides (W up to 1216), 4:3 tablets see more sky (VH up to 720).
const H = 540;
let W = 960, VH = 540, OY = 0, SCALE = 1;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const baseT = (sx = 0, sy = 0) => ctx.setTransform(SCALE, 0, 0, SCALE, sx * SCALE, sy * SCALE);

// ---------------------------------------------------------------- assets
const FAMILY = window.FAMILY;
const ASSET_FILES = {
  soldier1: 'assets/soldier1.png', soldier2: 'assets/soldier2.png',
  menorahLit: 'assets/menorah_lit.png', menorahUnlit: 'assets/menorah_unlit.png',
  jug: 'assets/jug.png', dreidel: 'assets/dreidel.png', sufgania: 'assets/sufgania.png', shield: 'assets/shield.png',
  bgStreet: 'assets/bg_street.png', bgCamp: 'assets/bg_camp.png', logo: 'assets/logo.png',
};
FAMILY.heroes.forEach((h, i) => { ASSET_FILES['hero' + i] = h.sprite; });
const IMG = {};
function loadAssets() {
  return Promise.all(Object.entries(ASSET_FILES).map(([k, src]) => new Promise(res => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; res(); };
    im.onerror = () => { console.warn('missing', src); res(); };
    im.src = src;
  })));
}

// ---------------------------------------------------------------- data
const ABILITIES = {
  spear:  { label: 'זריקת חנית', desc: 'זורק חנית שמפילה חיילים ושוברת סלעים', cd: 0.55, color: '#7bd88f', light: 175 },
  flash:  { label: 'אור המנורה', desc: 'הבזק אור שמקפיא חיילים ומעלים חיצים', cd: 4, color: '#ffd36b', light: 220 },
  shield: { label: 'מגן האריה', desc: 'הסתערות עם המגן שמעיפה חיילים ושוברת סלעים. הלפיד מאיר בחושך', cd: 1.1, color: '#ff9f43', light: 330 },
  oil:    { label: 'נס פך השמן', desc: 'קפיצה כפולה! וכד השמן מרפא לב', cd: 12, color: '#ffe066', light: 175 },
};
const SIZES = { small: { h: 76, w: 38, hh: 60 }, normal: { h: 106, w: 36, hh: 84 }, tall: { h: 118, w: 36, hh: 92 } };
const CHARS = FAMILY.heroes.map((f, i) => {
  const a = ABILITIES[f.ability], s = SIZES[f.size] || SIZES.normal;
  return { idx: i, name: f.name, img: 'hero' + i, kind: f.ability, small: f.size === 'small',
    h: s.h, w: s.w, hh: s.hh, ability: a.label, desc: a.desc, cd: a.cd, color: a.color, light: a.light,
    pt: f.portrait || [s.h * 1.7, s.h * 1.75] };
});
const NC = CHARS.length;
const heroWith = k => (CHARS.find(c => c.kind === k) || CHARS[0]).name;
const DIFFS = {
  // hazard: how often obstacles appear · jet: fire-jet cycle (s) · rock: boulder interval (s) · arrow: archer interval (s) · crumble: delay before a cracked ledge falls (s)
  easy:   { name: 'easy',   hearts: 5, enemy: 0.30, speed: 55,  pit: 55,  throwers: false, label: 'קל',     hazard: 0.55, jet: 3.6, rock: 4.8, arrow: 3.8, crumble: 0.95, boss: 85 },
  normal: { name: 'normal', hearts: 4, enemy: 0.50, speed: 80,  pit: 95,  throwers: false, label: 'בינוני', hazard: 0.8,  jet: 2.9, rock: 3.6, arrow: 2.8, crumble: 0.65, boss: 115 },
  hard:   { name: 'hard',   hearts: 3, enemy: 0.70, speed: 105, pit: 115, throwers: true,  label: 'קשה',    hazard: 1.0,  jet: 2.4, rock: 2.8, arrow: 2.2, crumble: 0.5,  boss: 145 },
};
const NIGHT_NAMES = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳'];
const STORY = [
  'היוונים כבשו את ירושלים! עזרו לגיבורים לעבור ברחובות ולהדליק את הנר הראשון. קפצו מעל המדורות!',
  'חיילים יווניים מסיירים בסמטאות. זהירות מסילוני האש שפורצים מהאדמה!',
  'בין החומות יש בורות עמוקים — קפצו על הרפסודות הנעות.',
  'כמעט בבית המקדש! המדפים הסדוקים מתמוטטים — אל תתעכבו עליהם.',
  `המכבים יוצאים להרים. הלילה חשוך — הלפיד של ${heroWith('shield')} מאיר רחוק. סלעים מתגלגלים מההר!`,
  'במחנה המכבים: אספו סופגניות לכוחות! קשתים יווניים יורים מהחומות.',
  `הרבה חיילים וחיצים בדרך — הבזק האור של ${heroWith('flash')} יעצור את כולם.`,
  'הלילה האחרון! מפקד יווני ענק שומר על השער. 5 פגיעות והדרך פתוחה!',
];
const G = 2000, JUMP_V = 820, MOVE = 300;

// ---------------------------------------------------------------- save
const SAVE_KEY = FAMILY.saveKey;
let save = { unlocked: { easy: 1, normal: 1, hard: 1 }, best: {}, char: 0, diff: 'easy' };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.unlocked) save = Object.assign(save, s); } catch (e) {}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

// ---------------------------------------------------------------- sound
const Snd = {
  ac: null, muted: false,
  init() { if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (this.ac && this.ac.state === 'suspended') this.ac.resume(); },
  tone(f, d, type = 'square', vol = 0.08, f2 = null, delay = 0) {
    if (this.muted || !this.ac) return;
    const t = this.ac.currentTime + delay;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(this.ac.destination); o.start(t); o.stop(t + d + 0.02);
  },
  noise(d, vol = 0.1) {
    if (this.muted || !this.ac) return;
    const b = this.ac.createBuffer(1, this.ac.sampleRate * d, this.ac.sampleRate);
    const a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length);
    const s = this.ac.createBufferSource(), g = this.ac.createGain(); g.gain.value = vol;
    s.buffer = b; s.connect(g).connect(this.ac.destination); s.start();
  },
  jump()  { this.tone(420, 0.14, 'square', 0.05, 760); },
  coin()  { this.tone(988, 0.07, 'triangle', 0.1); this.tone(1319, 0.14, 'triangle', 0.1, null, 0.06); },
  stomp() { this.tone(300, 0.12, 'square', 0.08, 90); this.noise(0.08, 0.08); },
  hurt()  { this.tone(220, 0.3, 'sawtooth', 0.08, 70); },
  throw() { this.noise(0.12, 0.06); this.tone(700, 0.1, 'triangle', 0.04, 300); },
  bash()  { this.noise(0.2, 0.12); this.tone(160, 0.2, 'square', 0.06, 80); },
  flash() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.08, null, i * 0.05)); },
  heal()  { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.07, null, i * 0.07)); },
  power() { [523, 784, 1047].forEach((f, i) => this.tone(f, 0.15, 'square', 0.05, null, i * 0.06)); },
  win()   { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, i === 6 ? 0.6 : 0.18, 'triangle', 0.1, null, i * 0.14)); },
  lose()  { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.09, null, i * 0.2)); },
};

// ---------------------------------------------------------------- input
const keys = {};
const pressed = {};
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  KeyX: 'ability', KeyK: 'ability', ShiftLeft: 'ability', ShiftRight: 'ability', KeyJ: 'ability',
  KeyQ: 'switch', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
  Digit1: 'c0', Digit2: 'c1', Digit3: 'c2', Digit4: 'c3', Numpad1: 'c0', Numpad2: 'c1', Numpad3: 'c2', Numpad4: 'c3',
  Enter: 'enter', NumpadEnter: 'enter',
};
// keyboard and touch hold keys independently; a key is down if either source holds it
const held = { kb: {}, touch: {} };
function setHeld(src, k, on) {
  held[src][k] = on;
  const now = !!(held.kb[k] || held.touch[k]);
  if (now && !keys[k]) pressed[k] = true;
  keys[k] = now;
}
addEventListener('keydown', e => {
  const k = KEYMAP[e.code]; if (!k) return;
  e.preventDefault(); Snd.init(); if (!e.repeat) setHeld('kb', k, true);
  if (k === 'mute') toggleMute();
  if (k === 'enter' || (k === 'jump' && e.code === 'Space')) {
    const s = currentScreen();
    if (s === 'intro') startPlaying();
    else if (s === 'title') show('select');
  }
});
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) { e.preventDefault(); setHeld('kb', k, false); } });
addEventListener('blur', () => { for (const k in keys) { held.kb[k] = held.touch[k] = false; keys[k] = false; } });

// ---------------------------------------------------------------- touch controls
// One layer tracks every finger and maps its *current* position to a control,
// so a thumb can slide between ◀ and ▶, and move + jump + power work together.
const touchEl = document.getElementById('touch');
const T = {};
['left', 'right', 'jump', 'ability', 'switch', 'pause'].forEach(k => { T[k] = touchEl.querySelector(`[data-key="${k}"]`); });
let isTouch = false;
function enableTouch() { if (!isTouch) { isTouch = true; touchEl.classList.add('on'); document.body.classList.add('touch'); } }
if (matchMedia('(pointer: coarse)').matches) enableTouch();
addEventListener('touchstart', () => { enableTouch(); Snd.init(); }, { passive: true });
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') enableTouch(); Snd.init(); }, { capture: true });

const pointers = new Map();
function inRect(el, x, y, pad = 0) {
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}
function stagePoint(cx, cy) {
  const r = stage.getBoundingClientRect();
  const fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
  return { x: fx * W, y: fy * VH, fx, fy };
}
function classify(x, y) {
  if (inRect(T.pause, x, y, 12)) return 'pause';
  if (inRect(T.ability, x, y, 16)) return 'ability';
  if (inRect(T.switch, x, y, 12)) return 'switch';
  const s = stagePoint(x, y);
  if (s.fx < 0.5) {
    if (s.fy < 0.3) return null; // HUD (hero portraits)
    const lr = T.left.getBoundingClientRect(), rr = T.right.getBoundingClientRect();
    return x < (lr.right + rr.left) / 2 ? 'left' : 'right';
  }
  if (s.fy < 0.22) return null;
  return 'jump'; // anywhere else on the right half jumps
}
function syncTouch() {
  const on = {};
  for (const p of pointers.values()) if (p.zone) on[p.zone] = true;
  for (const k of ['left', 'right', 'jump', 'ability']) { setHeld('touch', k, !!on[k]); T[k].classList.toggle('on', !!on[k]); }
  T.switch.classList.toggle('on', !!on.switch);
}
touchEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { touchEl.setPointerCapture(e.pointerId); } catch (err) {}
  const zone = classify(e.clientX, e.clientY);
  if (zone === 'pause') pauseGame();
  else if (zone === 'switch') pressed.switch = true;
  else if (zone === null) {
    const s = stagePoint(e.clientX, e.clientY), i = portraitAt(s.x, s.y);
    if (i >= 0) pressed['c' + i] = true;
  }
  pointers.set(e.pointerId, { zone: zone === 'pause' ? null : zone });
  syncTouch();
});
touchEl.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  if (p.zone === 'left' || p.zone === 'right') {
    const z = classify(e.clientX, e.clientY);
    if (z === 'left' || z === 'right') { p.zone = z; syncTouch(); }
  }
});
const endPointer = e => { if (pointers.delete(e.pointerId)) syncTouch(); };
touchEl.addEventListener('pointerup', endPointer);
touchEl.addEventListener('pointercancel', endPointer);
touchEl.addEventListener('lostpointercapture', endPointer);
function clearTouch() { pointers.clear(); syncTouch(); }

// HUD hero portraits (also tappable on touch screens)
const BAR_TOUCH_Y = 66;
function portraitAt(x, y) {
  const barY = isTouch ? BAR_TOUCH_Y : VH - 84;
  for (let i = 0; i < NC; i++) { const px = 16 + i * 74; if (x >= px - 4 && x <= px + 70 && y >= barY - 4 && y <= barY + 74) return i; }
  return -1;
}

// ---------------------------------------------------------------- helpers
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function drawSprite(img, cx, bottom, h, flip = false, rot = 0, alpha = 1) {
  if (!img) return;
  const w = img.width * h / img.height;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, bottom);
  ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------- textures
function makePattern(theme) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 64;
  const g = c.getContext('2d');
  const base = theme === 'street' ? ['#c99e62', '#b88b52', '#d6ad70'] : ['#8b6a49', '#7a5b3d', '#9a7a56'];
  g.fillStyle = base[0]; g.fillRect(0, 0, 96, 64);
  const rng = mulberry32(theme === 'street' ? 7 : 11);
  for (let row = 0; row < 2; row++) {
    for (let col = -1; col < 3; col++) {
      const x = col * 48 + (row % 2) * 24, y = row * 32;
      g.fillStyle = base[Math.floor(rng() * 3)];
      g.fillRect(x + 2, y + 2, 44, 28);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 2, y + 2, 44, 4);
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 2, y + 26, 44, 4);
    }
  }
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${rng() * 0.12})`; g.fillRect(rng() * 96, rng() * 64, 2, 2); }
  g.strokeStyle = 'rgba(60,35,15,.55)'; g.lineWidth = 2;
  for (let row = 0; row < 2; row++) {
    g.beginPath(); g.moveTo(0, row * 32 + 1); g.lineTo(96, row * 32 + 1); g.stroke();
    for (let col = -1; col < 3; col++) { const x = col * 48 + (row % 2) * 24 + 1; g.beginPath(); g.moveTo(x, row * 32); g.lineTo(x, row * 32 + 32); g.stroke(); }
  }
  return ctx.createPattern(c, 'repeat');
}
let PATTERNS = {};

// ---------------------------------------------------------------- level generation
function genLevel(night, diff) {
  const rng = mulberry32(night * 7919 + (diff.name === 'easy' ? 1 : diff.name === 'normal' ? 2 : 3) * 104729);
  const L = {
    night, theme: night <= 4 ? 'street' : 'camp', dark: night >= 5,
    solids: [], ledges: [], soldiers: [], items: [], lamps: [], length: 0,
    fires: [], jets: [], rocks: [], cps: [], goal: null, gate: null, arena: null,
  };
  let x = 0, gy = 440;
  const addGround = (x0, w, y) => { const s = { x: x0, y, w, h: H - y + 60 }; L.solids.push(s); return s; };
  const arc = (cx, y, n, type = 'sufgania') => { for (let i = 0; i < n; i++) L.items.push({ type, x: cx + (i - (n - 1) / 2) * 42, y: y - Math.sin((i + 0.5) / n * Math.PI) * 40 }); };
  const addSoldier = (seg, lo = -1e9, hi = 1e9) => {
    const minX = Math.max(seg.x + 10, lo), maxX = Math.min(seg.x + seg.w - 54, hi);
    if (maxX - minX < 80) return;
    const tough = night >= 3 && rng() < 0.25 + night * 0.05;
    const s = {
      type: tough ? 2 : 1, x: minX + (maxX - minX) * (0.2 + rng() * 0.6), w: 44, h: 96,
      minX, maxX, dir: rng() < 0.5 ? -1 : 1,
      speed: diff.speed + night * 6 + (tough ? 15 : 0), hp: tough ? 2 : 1,
      state: 'walk', stun: 0, vy: 0, rot: 0, throwT: 1.5 + rng() * 2, hurtT: 0,
      thrower: tough && (diff.throwers || (diff.name === 'normal' && night >= 6)),
    };
    s.y = seg.y - s.h; L.soldiers.push(s);
  };
  // the obstacle each night introduces shows up at least once that night
  const fresh = { 2: 'jet', 5: 'rock', 6: 'archer' }[night];
  let freshPlaced = !fresh, crumblePlaced = night < 4, moverPlaced = night < 3;

  addGround(0, 760, gy); arc(420, gy - 90, 4);
  x = 760;
  const target = Math.round((2700 + night * 420) * 1.2);
  let jugPlaced = false, lastPit = false;
  while (x < target) {
    const r = rng();
    if (r < 0.24 && !lastPit) {
      if (night >= 3 && (!moverPlaced || rng() < 0.35 * diff.hazard + 0.1)) {
        // wide pit with a moving raft
        const gap = 270 + rng() * (40 + diff.pit * 0.6), mw = 110, my = gy - 14;
        const x0 = x + 18, x1 = x + gap - 18 - mw;
        L.ledges.push({ x: x0, y: my, w: mw, h: 16, mover: { x0, x1, sp: 0.75 + rng() * 0.3 + night * 0.03, t: rng() * 6.28 } });
        L.items.push({ type: 'sufgania', x: x + gap / 2, y: my - 70 });
        x += gap; moverPlaced = true;
      } else {
        const gap = 80 + rng() * diff.pit;
        if (gap > 125 || diff.name === 'easy') {
          L.ledges.push({ x: x + gap / 2 - 45, y: gy - 70, w: 90, h: 16 });
          L.items.push({ type: 'sufgania', x: x + gap / 2, y: gy - 115 });
        }
        x += gap;
      }
      lastPit = true;
      gy = clamp(gy + (rng() < 0.6 ? 0 : 40), 330, 460);
      continue;
    }
    if (r < 0.40 && !lastPit && x > 1200) {
      // floating ledges over a big gap (from night 4 some are cracked and fall)
      const n = 2 + Math.floor(rng() * 2);
      let lx = x + 40;
      for (let i = 0; i < n; i++) {
        const ly = gy - 40 - rng() * 70;
        const led = { x: lx, y: ly, w: 130, h: 16 };
        if (night >= 4 && (!crumblePlaced || rng() < 0.45 * diff.hazard + 0.1)) { led.crumble = { st: 'ok', t: 0, y0: ly }; crumblePlaced = true; }
        L.ledges.push(led);
        arc(lx + 65, ly - 45, 2);
        if (!jugPlaced && i === n - 1 && night >= 1 && rng() < 0.7) {
          const hy = ly - 130; L.ledges.push({ x: lx + 150, y: hy, w: 90, h: 16 });
          L.items.push({ type: 'jug', x: lx + 195, y: hy - 30 }); jugPlaced = true;
          led.crumble = null; // the jump to the jug needs a steady ledge
        }
        lx += 130 + 60 + rng() * 25;
      }
      x = lx + 10; lastPit = true;
      continue;
    }
    const afterPit = lastPit; lastPit = false;
    if (r < 0.58) gy = clamp(gy + (afterPit || rng() < 0.5 ? 1 : -1) * (45 + rng() * 40), 330, 460);
    const w = 320 + rng() * 420;
    const seg = addGround(x, w, gy);
    // obstacles: start 170px in so a landing after a jump is always safe
    let lo = -1e9, hi = 1e9;
    const hazChance = (night === 1 ? 0.35 : 0.42 + night * 0.05) * diff.hazard + 0.12;
    if (w >= 380 && (!freshPlaced || rng() < hazChance)) {
      const types = ['fire', 'fire'];
      if (night >= 2) types.push('jet', 'jet');
      if (night >= 5 && w >= 480) types.push('rock');
      if (night >= 6 && w >= 480) types.push('archer');
      let t = types[Math.floor(rng() * types.length)];
      if (!freshPlaced && types.includes(fresh)) { t = fresh; freshPlaced = true; }
      const hx = x + 170 + rng() * Math.max(0, w - 440);
      if (t === 'fire') {
        L.fires.push({ x: hx, y: gy, w: 46 }); lo = hx + 80;
        if (w > 620 && night >= 3 && rng() < 0.45 && hx + 280 < x + w - 80) { L.fires.push({ x: hx + 230, y: gy, w: 46 }); lo = hx + 310; }
      } else if (t === 'jet') {
        L.jets.push({ x: hx, y: gy, w: 40, off: rng() * diff.jet }); lo = hx + 80;
      } else if (t === 'rock') {
        L.rocks.push({ x: x + w - 46, y: gy, segX: x, t: 0.5 + rng() }); lo = 1e9;
      } else if (t === 'archer') {
        const tw = { x: x + w - 160, y: gy - 105, w: 72, h: 105 + H - gy + 60, tower: true };
        L.solids.push(tw); hi = tw.x - 70;
        L.soldiers.push({ type: 1, archer: true, x: tw.x + 14, w: 44, h: 96, y: tw.y - 96, minX: tw.x + 14, maxX: tw.x + 14,
          dir: -1, speed: 0, hp: 1, state: 'walk', stun: 0, vy: 0, rot: 0, throwT: 1 + rng() * 2, hurtT: 0 });
      }
    }
    if (w > 360 && rng() < diff.enemy + night * 0.04) addSoldier(seg, lo, hi);
    if (w > 620 && night >= 4 && rng() < diff.enemy) addSoldier(seg, lo, hi);
    const ir = rng();
    if (ir < 0.55) arc(x + w / 2, gy - 90, 3 + Math.floor(rng() * 3));
    else if (ir < 0.7) L.items.push({ type: 'dreidel', x: x + w * 0.5, y: gy - 120 });
    else if (ir < 0.75) L.items.push({ type: 'shield', x: x + w * 0.5, y: gy - 110 });
    if (rng() < 0.6) L.lamps.push({ x: x + 30 + rng() * (w - 60), y: gy });
    if (!L.cps.length && x > target * 0.5) L.cps.push({ x: x + 40, y: gy, reached: false });
    x += w;
  }
  if (!jugPlaced) {
    const s = L.solids[Math.floor(L.solids.length / 2)];
    L.ledges.push({ x: s.x + 40, y: s.y - 150, w: 100, h: 16 });
    L.items.push({ type: 'jug', x: s.x + 90, y: s.y - 180 });
  }
  if (night === 8) {
    // the commander guards the gate to the Temple
    addGround(x, 1500, gy);
    L.cps.push({ x: x + 60, y: gy, reached: false });
    arc(x + 180, gy - 90, 3);
    L.items.push({ type: 'shield', x: x + 300, y: gy - 110 });
    const gate = { x: x + 1000, y: gy - 320, w: 44, h: 320 + H - gy + 60, gate: true, base: gy, lift: 0 };
    L.solids.push(gate); L.gate = gate;
    L.arena = { x0: x + 380, x1: gate.x };
    const hp = diff.name === 'easy' ? 4 : 5;
    L.soldiers.push({ boss: true, type: 2, x: x + 820, w: 64, h: 140, y: gy - 140, minX: x + 390, maxX: gate.x - 70,
      dir: -1, speed: diff.boss, hp, maxHp: hp, state: 'walk', stun: 0, vy: 0, rot: 0, throwT: 2.5, hurtT: 0, chargeT: 3.5, charge: 0, warn: 0 });
    L.goal = { x: x + 1250, y: gy, lit: false };
    L.length = x + 1500;
    return L;
  }
  addGround(x, 900, gy);
  arc(x + 250, gy - 90, 5);
  L.goal = { x: x + 620, y: gy, lit: false };
  L.length = x + 900;
  return L;
}

// ---------------------------------------------------------------- game state
let state = 'menu'; // menu | play | paused | won | dead
let level = null, player = null, diff = DIFFS.easy, night = 1;
let soldiers = [], projectiles = [], particles = [], texts = [], embers = [], boulders = [];
let boss = null, gateT = 0;
let camX = 0, time = 0, score = 0, sufCount = 0, jugFound = false, shake = 0, winT = 0, flashT = 0, hintT = 0;
let charIdx = 0;

function makePlayer(x, y) {
  const c = CHARS[charIdx];
  return {
    x, y: y - c.hh, w: c.w, h: c.hh, vx: 0, vy: 0, face: 1, onGround: false, coyote: 0, jumpBuf: 0,
    jumpsLeft: 1, inv: 0, kb: 0, cds: new Array(NC).fill(0), bash: 0, gold: 0, walkT: 0,
    hearts: diff.hearts, maxHearts: diff.hearts, safe: { x, y: y - c.hh },
  };
}

// cpIdx: restart from that checkpoint (after a game over)
function startLevel(n, cpIdx = -1) {
  night = n;
  diff = DIFFS[save.diff] || DIFFS.easy;
  if (cpIdx < 0) charIdx = save.char || 0;
  level = genLevel(n, diff);
  PATTERNS[level.theme] = PATTERNS[level.theme] || makePattern(level.theme);
  soldiers = level.soldiers.map(s => Object.assign({}, s));
  boss = soldiers.find(s => s.boss) || null; gateT = 0;
  level.items.forEach(i => { i.taken = false; i.baseY = i.y; });
  projectiles = []; particles = []; texts = []; boulders = [];
  const cp = level.cps[cpIdx];
  if (cp) { for (let i = 0; i <= cpIdx; i++) level.cps[i].reached = true; }
  player = cp ? makePlayer(cp.x + 30, cp.y) : makePlayer(120, level.solids[0].y);
  camX = cp ? clamp(cp.x - W * 0.4, 0, level.length - W) : 0; score = 0; sufCount = 0; jugFound = false; winT = 0; flashT = 0; hintT = 4;
  embers = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * VH, s: 1 + Math.random() * 2, v: 10 + Math.random() * 30, p: Math.random() * 6 }));
  state = 'intro';
  document.getElementById('introTitle').textContent = `הלילה ה-${n} · לילה ${NIGHT_NAMES[n - 1]}`;
  document.getElementById('introText').textContent = cp ? 'ממשיכים מהדגל! הפעם זה יצליח.' : STORY[n - 1];
  show('intro');
}
function startPlaying() { hide(); state = 'play'; Snd.init(); }

function switchChar(i) {
  if (i === charIdx || state !== 'play') return;
  const old = CHARS[charIdx], c = CHARS[i];
  const bottom = player.y + player.h, cx = player.x + player.w / 2;
  charIdx = i;
  player.w = c.w; player.h = c.hh; player.x = cx - c.w / 2; player.y = bottom - c.hh;
  player.safe.y += old.hh - c.hh;
  burst(cx, bottom - 40, 18, c.color, 160);
  Snd.power();
  floatText(cx, bottom - c.hh - 20, c.name + '!', c.color);
}

// ---------------------------------------------------------------- effects
function burst(x, y, n, color, sp = 200, life = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random() * 0.7);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life, max: life, color, r: 2 + Math.random() * 3 });
  }
}
function floatText(x, y, t, color = '#ffd34d', size = 26) { texts.push({ x, y, t, color, size, life: 1.2 }); }

function hurtPlayer(fromX) {
  const p = player;
  if (p.inv > 0 || p.gold > 0 || p.bash > 0 || state !== 'play') return;
  p.hearts--; p.inv = 1.6; p.kb = 0.25;
  try { if (isTouch && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(90); } catch (e) {}
  p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 320; p.vy = -420;
  shake = 0.3; Snd.hurt();
  burst(p.x + p.w / 2, p.y + p.h / 2, 14, '#ff5d5d', 180);
  if (p.hearts <= 0) die();
}
function die() {
  state = 'dead'; Snd.lose();
  setTimeout(() => show('gameover'), 900);
}
function killSoldier(s, dir, pts = 50) {
  if (s.state === 'dead') return;
  s.state = 'dead'; s.vy = -450; s.vx = dir * 220;
  score += pts; floatText(s.x + s.w / 2, s.y, '+' + pts);
  burst(s.x + s.w / 2, s.y + 30, 14, '#ffd34d', 200);
  if (s.boss) {
    score += 1000; gateT = 0.001; shake = 0.6; Snd.win();
    floatText(s.x + s.w / 2, s.y - 40, 'ניצחתם את המפקד! השער נפתח', '#fff3a0', 28);
    burst(s.x + s.w / 2, s.y + 40, 60, '#ff5050', 320, 1.2);
    level.solids = level.solids.filter(q => q !== level.gate);
  }
}
function damageSoldier(s, dir, pts = 50) {
  if (s.state === 'dead' || s.hurtT > 0) return false;
  s.hp--; s.hurtT = s.boss ? 0.8 : 0.4;
  if (s.hp <= 0) killSoldier(s, dir, s.boss ? 500 : pts);
  else {
    s.x += dir * (s.boss ? 50 : 30);
    if (s.boss) { s.x = clamp(s.x, s.minX, s.maxX); s.charge = 0; s.warn = 0; Snd.bash(); shake = 0.2; floatText(s.x + s.w / 2, s.y - 20, '❤'.repeat(s.hp), '#ff6060', 22); }
    burst(s.x + s.w / 2, s.y + 30, 8, '#fff', 120);
  }
  return true;
}

function useAbility() {
  const p = player, i = charIdx, c = CHARS[i];
  if (p.cds[i] > 0) return;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  if (c.kind === 'spear') {
    projectiles.push({ kind: 'spear', x: cx + p.face * 20, y: p.y + 30, vx: p.face * 760, vy: -40, life: 1.2, friendly: true });
    Snd.throw();
  } else if (c.kind === 'flash') {
    flashT = 0.6; Snd.flash();
    for (const s of soldiers) {
      if (s.state === 'dead') continue;
      const d = Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy);
      if (d < 360) { s.state = 'stun'; s.stun = s.boss ? 1.6 : 3.5; s.charge = 0; s.warn = 0; }
    }
    projectiles = projectiles.filter(pr => pr.friendly || Math.hypot(pr.x - cx, pr.y - cy) > 360);
    burst(cx, cy - 20, 40, '#ffe680', 380, 0.9);
  } else if (c.kind === 'shield') {
    p.bash = 0.32; p.vx = p.face * 640; Snd.bash();
  } else if (c.kind === 'oil') {
    if (p.hearts >= p.maxHearts) { floatText(cx, p.y - 20, 'הלבבות מלאים', '#fff', 20); return; }
    p.hearts++; Snd.heal();
    burst(cx, cy, 30, '#ffe066', 160, 1);
    floatText(cx, p.y - 20, 'נס! ❤', '#ffe066');
  }
  p.cds[i] = c.cd;
}

const DREIDEL = [
  { l: 'נ', t: 'נ — נס! +100', f: () => { score += 100; } },
  { l: 'ג', t: 'ג — גדול! +250', f: () => { score += 250; } },
  { l: 'ה', t: 'ה — היה! כוחות מלאים', f: () => { player.cds.fill(0); } },
  { l: 'ש', t: 'ש — שם! אור זהב', f: () => { player.gold = 6; } },
];

// ---------------------------------------------------------------- update
function update(dt) {
  time += dt;
  if (pressed.pause && state === 'play') { pauseGame(); return; }
  if (state === 'won') { winT += dt; updateParticles(dt); return; }
  if (state !== 'play' && state !== 'dead') return;

  const p = player, c = CHARS[charIdx];
  if (state === 'play') {
    for (let i = 0; i < NC; i++) if (pressed['c' + i]) switchChar(i);
    if (pressed.switch) switchChar((charIdx + 1) % NC);
    if (pressed.ability) useAbility();
  }
  for (let i = 0; i < NC; i++) p.cds[i] = Math.max(0, p.cds[i] - dt);
  p.inv = Math.max(0, p.inv - dt); p.gold = Math.max(0, p.gold - dt);
  hintT = Math.max(0, hintT - dt); flashT = Math.max(0, flashT - dt);

  // horizontal
  const dir = state === 'play' ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
  if (p.bash > 0) { p.bash -= dt; p.vx = p.face * 640; }
  else if (p.kb > 0) { p.kb -= dt; }
  else {
    const target = dir * MOVE;
    p.vx += (target - p.vx) * Math.min(1, dt * (p.onGround ? 18 : 9));
    if (dir) p.face = dir;
  }
  // jump
  if (pressed.jump && state === 'play') p.jumpBuf = 0.13;
  p.jumpBuf -= dt; p.coyote -= dt;
  if (p.jumpBuf > 0) {
    if (p.onGround || p.coyote > 0) {
      p.vy = -JUMP_V; p.jumpBuf = 0; p.coyote = 0; p.onGround = false; Snd.jump();
      p.jumpsLeft = c.kind === 'oil' ? 1 : 0;
    } else if (p.jumpsLeft > 0 && c.kind === 'oil') {
      p.vy = -JUMP_V * 0.9; p.jumpBuf = 0; p.jumpsLeft = 0; Snd.jump();
      burst(p.x + p.w / 2, p.y + p.h, 12, '#ffe066', 120, 0.5);
    }
  }
  if (!keys.jump && p.vy < -260) p.vy *= Math.pow(0.0001, dt); // variable jump height
  p.vy = Math.min(p.vy + G * dt, 1100);

  // moving rafts carry whoever stands on them; cracked ledges shake, fall, then grow back
  for (const l of level.ledges) {
    if (l.mover) {
      const m = l.mover; m.t += dt * m.sp;
      const nx = m.x0 + (m.x1 - m.x0) * (0.5 - 0.5 * Math.cos(m.t));
      if (p.onGround && p.ground === l) p.x += nx - l.x;
      l.x = nx;
    } else if (l.crumble) {
      const k = l.crumble;
      if (k.st === 'shake') {
        k.t += dt;
        if (k.t >= diff.crumble) { k.st = 'fall'; k.t = 0; k.vy = 0; burst(l.x + l.w / 2, l.y + 8, 12, '#a8977a', 130, 0.5); Snd.noise(0.2, 0.07); }
      } else if (k.st === 'fall') {
        k.t += dt; k.vy += G * 0.7 * dt; l.y += k.vy * dt;
        if (k.t > 2.3) { k.st = 'ok'; k.t = 0; l.y = k.y0; burst(l.x + l.w / 2, l.y, 10, '#ffe9a8', 80, 0.5); }
      }
    }
  }
  if (gateT > 0 && level.gate) { gateT += dt; level.gate.lift = Math.min(1, gateT / 1.6); }

  // move X
  p.x += p.vx * dt;
  if (p.x < 0) { p.x = 0; }
  if (p.x + p.w > level.length) p.x = level.length - p.w;
  for (const s of level.solids) {
    if (overlap(p, s)) {
      if (p.vx > 0) p.x = s.x - p.w; else if (p.vx < 0) p.x = s.x + s.w;
      else p.x = (p.x + p.w / 2 < s.x + s.w / 2) ? s.x - p.w : s.x + s.w;
      p.vx = 0;
    }
  }
  // move Y
  const prevBottom = p.y + p.h;
  p.y += p.vy * dt;
  const wasGround = p.onGround; p.onGround = false;
  for (const s of level.solids) {
    if (overlap(p, s)) {
      if (p.vy > 0) { p.y = s.y - p.h; p.vy = 0; p.onGround = true; p.ground = s; }
      else if (p.vy < 0) { p.y = s.y + s.h; p.vy = 0; }
    }
  }
  if (p.vy >= 0) for (const l of level.ledges) {
    if (l.crumble && l.crumble.st === 'fall') continue;
    if (prevBottom <= l.y + 2 && p.y + p.h >= l.y && p.x + p.w > l.x + 4 && p.x < l.x + l.w - 4) {
      p.y = l.y - p.h; p.vy = 0; p.onGround = true; p.ground = l;
      if (l.crumble && l.crumble.st === 'ok') { l.crumble.st = 'shake'; l.crumble.t = 0; }
    }
  }
  if (p.onGround) {
    p.coyote = 0.1; p.jumpsLeft = c.kind === 'oil' ? 1 : 0;
    if (!wasGround) burst(p.x + p.w / 2, p.y + p.h, 5, 'rgba(230,200,150,.8)', 60, 0.35);
    if (level.solids.includes(p.ground)) {
      const g = p.ground;
      p.safe = { x: clamp(p.x, g.x + 10, g.x + g.w - p.w - 10), y: g.y - p.h };
    }
  }
  if (Math.abs(p.vx) > 20 && p.onGround) p.walkT += dt * Math.abs(p.vx) / 300; else p.walkT = 0;

  // fell into a pit
  if (p.y > H + 80 && state === 'play') {
    p.hearts--; Snd.hurt(); shake = 0.3;
    if (p.hearts <= 0) { die(); }
    else {
      p.x = p.safe.x; p.y = p.safe.y - 40; p.vx = 0; p.vy = 0; p.inv = 1.6;
      floatText(p.x + p.w / 2, p.y - 20, 'אופס!', '#ff8080');
    }
  }

  // checkpoints (a game over restarts from the last one)
  level.cps.forEach((cp, i) => {
    if (cp.reached || p.x <= cp.x) return;
    cp.reached = true; Snd.power(); floatText(cp.x, cp.y - 120, i === 0 ? 'חצי הדרך!' : 'דגל!', '#ffe680');
    burst(cp.x + 10, cp.y - 50, 25, '#ffb43a', 200);
  });

  // soldiers
  for (const s of soldiers) {
    if (s.state === 'dead') { s.vy += G * dt; s.y += s.vy * dt; s.x += s.vx * dt; s.rot += dt * 6 * Math.sign(s.vx || 1); continue; }
    if (Math.abs(s.x - p.x) > W * 1.3) continue;
    s.hurtT = Math.max(0, s.hurtT - dt);
    if (s.state === 'stun') { s.stun -= dt; if (s.stun <= 0) s.state = 'walk'; }
    else if (s.boss) bossAI(s, dt);
    else if (s.archer) {
      const dx = p.x + p.w / 2 - (s.x + s.w / 2);
      s.dir = Math.sign(dx) || -1;
      s.throwT -= dt;
      if (s.throwT <= 0 && Math.abs(dx) < 720 && state === 'play') {
        s.throwT = diff.arrow + Math.random() * 0.6;
        const ox = s.x + s.w / 2 + s.dir * 18, oy = s.y + 34;
        const tx = p.x + p.w / 2, ty = p.y + p.h / 2, ag = 700;
        const T = clamp(Math.abs(tx - ox) / 420, 0.7, 1.5);
        projectiles.push({ kind: 'arrow', x: ox, y: oy, vx: (tx - ox) / T, vy: (ty - oy) / T - 0.5 * ag * T, g: ag, life: 3, friendly: false });
        Snd.tone(900, 0.08, 'triangle', 0.05, 500);
      }
    } else {
      s.x += s.dir * s.speed * dt;
      if (s.x < s.minX) { s.x = s.minX; s.dir = 1; }
      if (s.x > s.maxX) { s.x = s.maxX; s.dir = -1; }
      if (s.thrower) {
        const dx = p.x - s.x;
        s.throwT -= dt;
        if (s.throwT <= 0 && Math.abs(dx) < 520 && Math.abs(p.y - s.y) < 160) {
          s.throwT = 2.6 + Math.random();
          s.dir = Math.sign(dx) || 1;
          projectiles.push({ kind: 'espear', x: s.x + s.w / 2, y: s.y + 34, vx: s.dir * 330, vy: 0, life: 2.2, friendly: false });
          Snd.throw();
        }
      }
    }
    // contact with player
    if (state === 'play' && overlap(p, s)) {
      const fromAbove = p.vy > 0 && prevBottom <= s.y + 22;
      if (s.boss) {
        const away = p.x + p.w / 2 < s.x + s.w / 2 ? -1 : 1;
        if (fromAbove) {
          if (damageSoldier(s, -away)) Snd.stomp();
          p.vy = -JUMP_V * 0.85; p.vx = away * 280; p.kb = 0.3;
        } else if (p.bash > 0 || p.gold > 0) {
          damageSoldier(s, -away);
          p.bash = 0; p.vx = away * 380; p.vy = -380; p.kb = 0.3; p.inv = Math.max(p.inv, 0.6);
        } else if (s.state !== 'stun' && s.hurtT <= 0) hurtPlayer(s.x + s.w / 2);
      }
      else if (p.bash > 0 || p.gold > 0) { killSoldier(s, p.face, 75); Snd.stomp(); }
      else if (fromAbove) {
        killSoldier(s, p.face); p.vy = -JUMP_V * 0.65; Snd.stomp(); shake = 0.12;
      } else if (s.state !== 'stun') hurtPlayer(s.x + s.w / 2);
    }
  }
  soldiers = soldiers.filter(s => s.y < H + 400);

  // fire: braziers to jump over, and jets that flicker, then erupt
  const pb = { x: p.x + 4, y: p.y + 8, w: p.w - 8, h: p.h - 8 };
  for (const f of level.fires) {
    if (Math.abs(f.x - p.x) < 200 && state === 'play' && overlap(pb, { x: f.x + 6, y: f.y - 34, w: f.w - 12, h: 34 })) hurtPlayer(f.x + f.w / 2);
  }
  for (const j of level.jets) {
    const ph = (time + j.off) % diff.jet;
    const st = ph > diff.jet - 1 ? 'fire' : ph > diff.jet - 1.7 ? 'warn' : 'idle';
    if (st === 'fire' && j.state !== 'fire' && Math.abs(j.x - p.x) < W) Snd.noise(0.25, 0.05);
    j.state = st;
    if (st === 'fire' && state === 'play' && overlap(pb, { x: j.x + 6, y: j.y - 150, w: j.w - 12, h: 150 })) hurtPlayer(j.x + j.w / 2);
  }
  // boulders roll down from the rock piles toward the player
  for (const r of level.rocks) {
    r.t -= dt;
    const px = p.x + p.w / 2;
    if (r.t <= 0 && px > r.segX - 450 && px < r.x - 200 && state === 'play') {
      r.t = diff.rock + Math.random() * 0.8;
      boulders.push({ x: r.x, y: r.y - 26, r: 26, vx: -(150 + Math.random() * 50 + night * 8), vy: 0, rot: 0 });
    }
  }
  for (const b of boulders) {
    b.vy += G * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.rot += b.vx * dt / b.r;
    const box = { x: b.x - b.r + 5, y: b.y - b.r + 5, w: b.r * 2 - 10, h: b.r * 2 - 10 };
    for (const s of level.solids) {
      if (b.x > s.x && b.x < s.x + s.w && b.y + b.r > s.y && b.y + b.r - b.vy * dt <= s.y + 6) { b.y = s.y - b.r; b.vy = 0; }
      else if (overlap(box, s)) { breakBoulder(b, 0); break; }
    }
    if (b.dead) continue;
    if (state === 'play' && overlap(p, box)) {
      if (p.bash > 0 || p.gold > 0) breakBoulder(b, 40);
      else if (p.vy > 0 && prevBottom <= b.y - b.r + 14) { breakBoulder(b, 40); p.vy = -JUMP_V * 0.6; }
      else hurtPlayer(b.x);
    }
    for (const pr of projectiles) if (pr.friendly && pr.life > 0 && overlap({ x: pr.x - 22, y: pr.y - 4, w: 44, h: 8 }, box)) { breakBoulder(b, 40); pr.life = 0; break; }
  }
  boulders = boulders.filter(b => !b.dead && b.y < H + 200 && b.x > camX - 300);

  // projectiles
  for (const pr of projectiles) {
    pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.vy += (pr.g != null ? pr.g : pr.friendly ? 300 : 0) * dt; pr.life -= dt;
    const box = { x: pr.x - 22, y: pr.y - 4, w: 44, h: 8 };
    if (pr.friendly) {
      for (const s of soldiers) if (s.state !== 'dead' && overlap(box, s)) { damageSoldier(s, Math.sign(pr.vx)); pr.life = 0; Snd.stomp(); break; }
    } else if (state === 'play' && overlap(box, p)) {
      if (p.bash > 0 || (c.kind === 'shield' && Math.sign(pr.vx) === -p.face)) { // the lion shield blocks spears from the front
        pr.vx *= -1; pr.friendly = true; Snd.bash(); floatText(p.x + p.w / 2, p.y - 10, 'נחסם!', '#ffcf7a', 20);
      } else { hurtPlayer(pr.x - pr.vx); pr.life = 0; }
    }
    for (const s of level.solids) if (pr.life > 0 && overlap(box, s)) { pr.life = 0; burst(pr.x, pr.y, 6, '#ccc', 80, 0.3); }
  }
  projectiles = projectiles.filter(pr => pr.life > 0);

  // items
  for (const it of level.items) {
    if (it.taken) continue;
    it.y = it.baseY + Math.sin(time * 3 + it.x * 0.01) * 5;
    const box = { x: it.x - 18, y: it.y - 18, w: 36, h: 36 };
    if (overlap(p, box) && state === 'play') {
      it.taken = true;
      if (it.type === 'sufgania') { sufCount++; score += 10; Snd.coin(); burst(it.x, it.y, 8, '#ffcf7a', 120, 0.4); }
      else if (it.type === 'shield') {
        if (p.hearts < p.maxHearts + 2) { p.hearts++; p.maxHearts = Math.max(p.maxHearts, p.hearts); }
        Snd.heal(); floatText(it.x, it.y - 20, 'מגן! ❤ +1', '#9fd3ff'); burst(it.x, it.y, 16, '#9fd3ff');
      } else if (it.type === 'dreidel') {
        const d = DREIDEL[Math.floor(Math.random() * 4)]; d.f(); Snd.power();
        floatText(it.x, it.y - 20, d.t, '#ffe680', 24); burst(it.x, it.y, 20, '#ffe680');
      } else if (it.type === 'jug') {
        jugFound = true; score += 500; Snd.win();
        floatText(it.x, it.y - 30, 'מצאתם את כד השמן הטהור! +500', '#fff3a0', 26); burst(it.x, it.y, 40, '#ffe066', 260, 1.2);
      }
    }
  }

  // goal
  const g = level.goal;
  if (state === 'play' && p.x + p.w > g.x - 30) {
    g.lit = true; state = 'won'; winT = 0; Snd.win();
    p.vx = 0;
    burst(g.x, g.y - 150, 70, '#ffd34d', 320, 1.5);
    setTimeout(levelComplete, 2200);
  }

  updateParticles(dt);

  // camera
  const tx = clamp(p.x + p.w / 2 - W * 0.4 + p.face * 40, 0, level.length - W);
  camX += (tx - camX) * Math.min(1, dt * 6);
  shake = Math.max(0, shake - dt);
}

function breakBoulder(b, pts) {
  if (b.dead) return;
  b.dead = true; Snd.bash();
  burst(b.x, b.y, 16, '#9c8f7e', 180, 0.6);
  if (pts) { score += pts; floatText(b.x, b.y - 30, '+' + pts); }
}

// the night-8 commander: walks at you, throws low spears, and charges after a red warning
function bossAI(s, dt) {
  const p = player, dx = p.x + p.w / 2 - (s.x + s.w / 2);
  const engaged = state === 'play' && p.x > level.arena.x0 - 160;
  if (s.charge > 0) {
    s.charge -= dt; s.x += s.dir * s.speed * 3.2 * dt;
    if (Math.random() < 0.5) particles.push({ x: s.x + s.w / 2 - s.dir * 30, y: s.y + s.h, vx: -s.dir * 60, vy: -40, life: 0.4, max: 0.4, color: 'rgba(220,190,140,.8)', r: 4 });
  } else if (s.warn > 0) {
    s.warn -= dt; if (s.warn <= 0) { s.charge = 0.85; Snd.bash(); }
  } else if (engaged) {
    s.dir = Math.sign(dx) || s.dir;
    if (Math.abs(dx) > 90) s.x += s.dir * s.speed * dt;
    s.chargeT -= dt; s.throwT -= dt;
    if (s.chargeT <= 0 && Math.abs(dx) > 170) { s.warn = 0.75; s.chargeT = 3.4 + Math.random() * 1.6; Snd.tone(180, 0.4, 'sawtooth', 0.06, 120); }
    else if (s.throwT <= 0 && Math.abs(dx) > 220) {
      s.throwT = diff.arrow + 0.9;
      projectiles.push({ kind: 'espear', x: s.x + s.w / 2, y: s.y + s.h - 46, vx: s.dir * 360, vy: 0, life: 2.4, friendly: false });
      Snd.throw();
    }
  }
  if (s.x < s.minX) { s.x = s.minX; s.charge = 0; }
  if (s.x > s.maxX) { s.x = s.maxX; s.charge = 0; }
}

function updateParticles(dt) {
  for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt; q.vx *= 0.98; q.life -= dt; }
  particles = particles.filter(q => q.life > 0);
  for (const t of texts) { t.y -= 40 * dt; t.life -= dt; }
  texts = texts.filter(t => t.life > 0);
  for (const e of embers) { e.y -= e.v * dt; e.x += Math.sin(time + e.p) * 10 * dt; if (e.y < -10) { e.y = VH + 10; e.x = Math.random() * W; } }
}

function levelComplete() {
  const bonus = player.hearts * 100;
  score += bonus;
  if (save.unlocked[diff.name] < night + 1) save.unlocked[diff.name] = Math.min(9, night + 1);
  const key = diff.name + night;
  if (!save.best[key] || save.best[key] < score) save.best[key] = score;
  persist();
  if (night === 8) {
    let total = 0; for (let n = 1; n <= 8; n++) total += save.best[diff.name + n] || 0;
    document.getElementById('victoryScore').textContent = `ניקוד כולל: ${total}`;
    show('victory');
    return;
  }
  document.getElementById('completeTitle').textContent = `הנר ה-${night} דולק!`;
  document.getElementById('completeText').innerHTML =
    `🍩 ${sufCount} סופגניות · ❤ בונוס לבבות ${bonus}` + (jugFound ? ' · 🏺 כד השמן נמצא!' : '') + `<br><b>ניקוד: ${score}</b>`;
  show('complete');
  animateHanukkiah(night);
}

// ---------------------------------------------------------------- render
function render() {
  baseT();
  if (!level) { ctx.fillStyle = '#0b1230'; ctx.fillRect(0, 0, W, VH); return; }
  const sx = shake > 0 ? (Math.random() - 0.5) * 10 : 0, sy = shake > 0 ? (Math.random() - 0.5) * 10 : 0;
  baseT(sx, sy);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, VH);
  if (level.theme === 'street') { sky.addColorStop(0, '#2b2d6b'); sky.addColorStop(0.6, '#8a5a7a'); sky.addColorStop(1, '#e0a06a'); }
  else { sky.addColorStop(0, '#0a1030'); sky.addColorStop(1, '#2a3060'); }
  ctx.fillStyle = sky; ctx.fillRect(-10, -10, W + 20, VH + 20);

  // parallax background (mirrored tiles so the seams match)
  const bg = level.theme === 'street' ? IMG.bgStreet : IMG.bgCamp;
  if (bg) {
    const bh = VH * 0.95, bw = bg.width * bh / bg.height, off = camX * 0.3;
    const first = Math.floor(off / bw);
    for (let i = first; i < first + Math.ceil(W / bw) + 2; i++) {
      const x = i * bw - off;
      ctx.save();
      ctx.globalAlpha = level.dark ? 0.55 : 0.85;
      if (i % 2) { ctx.translate(x + bw, 0); ctx.scale(-1, 1); ctx.drawImage(bg, 0, 0, bw, bh); }
      else ctx.drawImage(bg, x, 0, bw, bh);
      ctx.restore();
    }
    const fade = ctx.createLinearGradient(0, 0, 0, VH);
    fade.addColorStop(0, 'rgba(20,15,50,.25)'); fade.addColorStop(1, 'rgba(20,10,30,.55)');
    ctx.fillStyle = fade; ctx.fillRect(-10, -10, W + 20, VH + 20);
  }
  // embers
  for (const e of embers) {
    ctx.fillStyle = `rgba(255,${180 + Math.sin(time * 4 + e.p) * 50 | 0},80,${0.5 + Math.sin(time * 3 + e.p) * 0.3})`;
    ctx.fillRect(e.x, e.y, e.s, e.s);
  }

  ctx.save();
  ctx.translate(-Math.round(camX), OY);
  const view = { x: camX - 100, y: -1000, w: W + 200, h: 3000 };

  // lamps (decor)
  for (const l of level.lamps) if (overlap({ x: l.x - 20, y: 0, w: 40, h: H }, view)) drawLamp(l.x, l.y);

  // ground
  for (const s of level.solids) {
    if (!overlap(s, view) || s.gate) continue;
    if (s.tower) { drawTower(s); continue; }
    ctx.fillStyle = PATTERNS[level.theme]; ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = level.theme === 'street' ? '#e8c890' : '#a88a62'; ctx.fillRect(s.x, s.y, s.w, 8);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(s.x, s.y + 8, s.w, 4);
    ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 3; ctx.strokeRect(s.x + 1.5, s.y + 1.5, s.w - 3, s.h);
  }
  // ledges
  for (const l of level.ledges) {
    if (!overlap(l, view)) continue;
    if (l.mover) { drawRaft(l); continue; }
    if (l.crumble) { drawCracked(l); continue; }
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(l.x, l.y, l.w, l.h);
    ctx.fillStyle = '#b07a40'; ctx.fillRect(l.x, l.y, l.w, 5);
    ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 3; ctx.strokeRect(l.x, l.y, l.w, l.h);
    ctx.fillStyle = '#3a2210';
    for (let x = l.x + 20; x < l.x + l.w - 10; x += 34) ctx.fillRect(x, l.y + 4, 3, l.h - 6);
  }
  // checkpoints
  for (const cp of level.cps) {
    ctx.fillStyle = '#5a3a1a'; ctx.fillRect(cp.x + 6, cp.y - 90, 8, 90);
    ctx.fillStyle = cp.reached ? '#2f6bd8' : '#777';
    ctx.beginPath(); ctx.moveTo(cp.x + 14, cp.y - 90); ctx.lineTo(cp.x + 64, cp.y - 76); ctx.lineTo(cp.x + 14, cp.y - 60); ctx.fill();
    if (cp.reached) { ctx.fillStyle = '#fff'; ctx.font = '20px Rubik'; ctx.textAlign = 'left'; ctx.fillText('✡', cp.x + 24, cp.y - 68); }
  }
  // fire hazards, rock piles, the gate
  for (const f of level.fires) if (f.x > camX - 120 && f.x < camX + W + 120) drawBrazier(f);
  for (const j of level.jets) if (j.x > camX - 120 && j.x < camX + W + 120) drawJet(j);
  for (const r of level.rocks) if (r.x > camX - 120 && r.x < camX + W + 120) drawRockPile(r);
  if (level.gate) drawGate(level.gate);
  // goal: the Temple menorah
  const g = level.goal;
  ctx.fillStyle = '#6b4a2a'; ctx.fillRect(g.x - 50, g.y - 40, 100, 40);
  ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 3; ctx.strokeRect(g.x - 50, g.y - 40, 100, 40);
  const glow = ctx.createRadialGradient(g.x, g.y - 120, 10, g.x, g.y - 120, g.lit ? 260 : 120);
  glow.addColorStop(0, g.lit ? 'rgba(255,220,120,.7)' : 'rgba(255,220,120,.25)'); glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow; ctx.fillRect(g.x - 300, g.y - 400, 600, 420);
  drawSprite(g.lit ? IMG.menorahLit : IMG.menorahUnlit, g.x, g.y - 38, 160);
  if (!g.lit) {
    ctx.font = 'bold 20px Rubik'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9a8';
    ctx.fillText('הדליקו אותי!', g.x, g.y - 215 + Math.sin(time * 3) * 4);
  }

  // items
  for (const it of level.items) {
    if (it.taken || it.x < camX - 50 || it.x > camX + W + 50) continue;
    if (it.type === 'sufgania') drawSprite(IMG.sufgania, it.x, it.y + 16, 34);
    else if (it.type === 'shield') drawSprite(IMG.shield, it.x, it.y + 22, 44);
    else if (it.type === 'jug') {
      const gg = ctx.createRadialGradient(it.x, it.y, 4, it.x, it.y, 50);
      gg.addColorStop(0, 'rgba(255,240,140,.8)'); gg.addColorStop(1, 'rgba(255,240,140,0)');
      ctx.fillStyle = gg; ctx.fillRect(it.x - 50, it.y - 50, 100, 100);
      drawSprite(IMG.jug, it.x, it.y + 26, 52);
    } else if (it.type === 'dreidel') drawSprite(IMG.dreidel, it.x, it.y + 22, 46, false, Math.sin(time * 10) * 0.25);
  }

  // soldiers
  for (const s of soldiers) {
    if (s.x < camX - 150 || s.x > camX + W + 150) continue;
    if (s.boss) { drawBoss(s); continue; }
    const img = s.type === 2 ? IMG.soldier2 : IMG.soldier1;
    const bob = s.state === 'walk' && !s.archer ? Math.abs(Math.sin(time * 8 + s.minX)) * 3 : 0;
    ctx.save();
    if (s.hurtT > 0 && Math.floor(time * 20) % 2) ctx.globalAlpha = 0.5;
    if (s.state === 'stun') ctx.filter = 'saturate(0.3) brightness(1.3)';
    drawSprite(img, s.x + s.w / 2, s.y + s.h + 2 - bob, s.type === 2 ? 124 : 118, s.dir < 0, s.state === 'dead' ? s.rot : 0);
    ctx.restore();
    if (s.archer && s.state !== 'dead') drawBow(s);
    if (s.state === 'stun') {
      for (let i = 0; i < 3; i++) {
        const a = time * 4 + i * 2.1;
        ctx.fillStyle = '#ffe680'; ctx.font = '18px Rubik'; ctx.textAlign = 'center';
        ctx.fillText('★', s.x + s.w / 2 + Math.cos(a) * 26, s.y - 8 + Math.sin(a) * 6);
      }
    }
  }

  // projectiles
  for (const b of boulders) drawBoulder(b);
  for (const pr of projectiles) {
    ctx.save(); ctx.translate(pr.x, pr.y); ctx.rotate(Math.atan2(pr.vy, pr.vx));
    if (pr.kind === 'arrow') {
      ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(12, 0); ctx.stroke();
      ctx.fillStyle = '#d0d6de'; ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(10, -5); ctx.lineTo(10, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pr.friendly ? '#ffe680' : '#e04040';
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-34, -6); ctx.lineTo(-22, 0); ctx.lineTo(-34, 6); ctx.closePath(); ctx.fill();
      ctx.restore(); continue;
    }
    ctx.strokeStyle = '#6b4220'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(14, 0); ctx.stroke();
    ctx.fillStyle = pr.friendly ? '#dfe6f0' : '#c0c8d0'; ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(12, -7); ctx.lineTo(12, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawPlayer();

  // particles + texts
  for (const q of particles) { ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const t of texts) {
    ctx.globalAlpha = Math.min(1, t.life * 2);
    ctx.font = `900 ${t.size}px Rubik`; ctx.lineWidth = 5; ctx.strokeStyle = '#2a1a0c';
    ctx.strokeText(t.t, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.t, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (level.dark) drawDarkness();
  if (flashT > 0) { ctx.fillStyle = `rgba(255,240,180,${flashT * 0.8})`; ctx.fillRect(0, 0, W, VH); }
  if (state === 'won') { ctx.fillStyle = `rgba(255,220,120,${Math.min(0.35, winT * 0.3)})`; ctx.fillRect(0, 0, W, VH); }
  drawHUD();
}

// ---------------------------------------------------------------- obstacle drawing
function fireTongue(x, y, w, h, seed) {
  // layered flickering flame, base at (x, y)
  const layers = [['rgba(255,80,20,.9)', 1], ['#ff9a1a', 0.75], ['#ffe27a', 0.45]];
  for (const [col, k] of layers) {
    const fh = h * k * (0.85 + 0.15 * Math.sin(time * 17 + seed + k * 3)), fw = w * k;
    const sway = Math.sin(time * 9 + seed) * fw * 0.18;
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(x - fw / 2, y);
    ctx.quadraticCurveTo(x - fw / 2, y - fh * 0.5, x + sway, y - fh);
    ctx.quadraticCurveTo(x + fw / 2, y - fh * 0.5, x + fw / 2, y);
    ctx.closePath(); ctx.fill();
  }
}
function drawBrazier(f) {
  const cx = f.x + f.w / 2, y = f.y;
  const gl = ctx.createRadialGradient(cx, y - 40, 4, cx, y - 40, 90);
  gl.addColorStop(0, 'rgba(255,150,40,.45)'); gl.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = gl; ctx.fillRect(cx - 90, y - 130, 180, 140);
  ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx - 14, y - 16); ctx.lineTo(cx - 20, y); ctx.moveTo(cx + 14, y - 16); ctx.lineTo(cx + 20, y); ctx.stroke();
  ctx.fillStyle = '#8a5a22'; ctx.beginPath(); ctx.moveTo(f.x, y - 30); ctx.lineTo(f.x + f.w, y - 30); ctx.lineTo(f.x + f.w - 8, y - 14); ctx.lineTo(f.x + 8, y - 14); ctx.closePath(); ctx.fill();
  ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#c7913a'; ctx.fillRect(f.x - 2, y - 33, f.w + 4, 5);
  fireTongue(cx - 8, y - 30, 26, 46, f.x);
  fireTongue(cx + 8, y - 30, 24, 40, f.x + 2);
  fireTongue(cx, y - 30, 34, 62, f.x + 5);
  if (Math.random() < 0.25) particles.push({ x: cx + (Math.random() - 0.5) * 24, y: y - 60, vx: (Math.random() - 0.5) * 30, vy: -90, life: 0.6, max: 0.6, color: '#ffb43a', r: 1.8 });
}
function drawJet(j) {
  const cx = j.x + j.w / 2, y = j.y;
  ctx.fillStyle = '#2a1a10'; ctx.fillRect(j.x, y - 5, j.w, 7);
  ctx.fillStyle = '#5c5048'; for (let i = 0; i < 4; i++) ctx.fillRect(j.x + 4 + i * 9, y - 5, 4, 7);
  if (j.state === 'warn') {
    if (Math.floor(time * 12) % 2) fireTongue(cx, y - 4, 18, 18, j.x);
    if (Math.random() < 0.5) particles.push({ x: cx + (Math.random() - 0.5) * 20, y: y - 6, vx: (Math.random() - 0.5) * 40, vy: -120, life: 0.35, max: 0.35, color: '#ffcf5a', r: 1.6 });
  } else if (j.state === 'fire') {
    const gl = ctx.createRadialGradient(cx, y - 80, 6, cx, y - 80, 130);
    gl.addColorStop(0, 'rgba(255,140,40,.5)'); gl.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - 130, y - 220, 260, 230);
    fireTongue(cx, y - 2, 46, 160, j.x);
    fireTongue(cx, y - 2, 30, 130, j.x + 4);
  }
}
function drawTower(s) {
  ctx.fillStyle = '#6e6458'; ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = '#2e261e'; ctx.lineWidth = 2;
  for (let y = s.y + 18, r = 0; y < s.y + s.h; y += 18, r++) {
    ctx.beginPath(); ctx.moveTo(s.x, y); ctx.lineTo(s.x + s.w, y); ctx.stroke();
    for (let x = s.x + (r % 2 ? 12 : 30); x < s.x + s.w; x += 36) { ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x, y); ctx.stroke(); }
  }
  ctx.fillStyle = '#857a6c';
  for (let i = 0; i < 3; i++) ctx.fillRect(s.x + i * 27, s.y - 12, 18, 12);
  ctx.lineWidth = 3; ctx.strokeRect(s.x + 1.5, s.y + 1.5, s.w - 3, s.h);
}
function drawRaft(l) {
  ctx.fillStyle = '#6b4a24'; ctx.fillRect(l.x, l.y, l.w, l.h);
  ctx.fillStyle = '#9a6c36'; ctx.fillRect(l.x, l.y, l.w, 5);
  ctx.strokeStyle = '#2a180a'; ctx.lineWidth = 3; ctx.strokeRect(l.x, l.y, l.w, l.h);
  ctx.fillStyle = '#c8b070'; ctx.fillRect(l.x + 14, l.y + 2, 6, l.h - 3); ctx.fillRect(l.x + l.w - 20, l.y + 2, 6, l.h - 3);
  // arrows hinting that it moves
  ctx.fillStyle = 'rgba(255,230,150,.7)'; ctx.font = 'bold 13px Rubik'; ctx.textAlign = 'center';
  ctx.fillText('◀ ▶', l.x + l.w / 2, l.y + 13);
}
function drawCracked(l) {
  const k = l.crumble;
  const sx = k.st === 'shake' ? (Math.random() - 0.5) * 5 : 0;
  ctx.save();
  if (k.st === 'fall') ctx.globalAlpha = Math.max(0, 1 - k.t * 0.9);
  ctx.translate(sx, 0);
  ctx.fillStyle = '#9b9182'; ctx.fillRect(l.x, l.y, l.w, l.h);
  ctx.fillStyle = '#b9ae9c'; ctx.fillRect(l.x, l.y, l.w, 5);
  ctx.strokeStyle = '#3a3026'; ctx.lineWidth = 3; ctx.strokeRect(l.x, l.y, l.w, l.h);
  ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(l.x + 30, l.y); ctx.lineTo(l.x + 40, l.y + 8); ctx.lineTo(l.x + 34, l.y + l.h);
  ctx.moveTo(l.x + 78, l.y); ctx.lineTo(l.x + 70, l.y + 9); ctx.lineTo(l.x + 84, l.y + l.h);
  ctx.moveTo(l.x + 104, l.y + 3); ctx.lineTo(l.x + 112, l.y + 12);
  ctx.stroke();
  ctx.restore();
}
function drawRockPile(r) {
  const pile = [[0, 0, 22], [-30, 4, 16], [26, 5, 15], [-12, -24, 14], [14, -20, 12]];
  for (const [dx, dy, rad] of pile) {
    ctx.fillStyle = '#7a7064'; ctx.beginPath(); ctx.arc(r.x + 20 + dx, r.y - rad + dy, rad, 0, 7); ctx.fill();
    ctx.strokeStyle = '#2e261e'; ctx.lineWidth = 2.5; ctx.stroke();
  }
}
function drawBoulder(b) {
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
  const gr = ctx.createRadialGradient(-8, -10, 4, 0, 0, b.r);
  gr.addColorStop(0, '#b0a594'); gr.addColorStop(1, '#5e5448');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2a221a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-b.r * 0.6, -4); ctx.lineTo(0, 2); ctx.lineTo(b.r * 0.4, -b.r * 0.5); ctx.moveTo(4, 4); ctx.lineTo(b.r * 0.3, b.r * 0.6); ctx.stroke();
  ctx.restore();
}
function drawGate(g) {
  const off = (g.lift || 0) * (g.h * 0.9);
  ctx.save();
  ctx.beginPath(); ctx.rect(g.x - 30, -600, g.w + 60, g.base + 600); ctx.clip();
  // stone frame
  ctx.fillStyle = '#6e6458'; ctx.fillRect(g.x - 26, g.y - 30, 22, g.base - g.y + 30); ctx.fillRect(g.x + g.w + 4, g.y - 30, 22, g.base - g.y + 30);
  ctx.fillRect(g.x - 26, g.y - 50, g.w + 52, 24);
  // portcullis bars
  const top = g.y - off;
  ctx.fillStyle = '#4a3a28';
  for (let x = g.x; x < g.x + g.w; x += 11) ctx.fillRect(x, top, 6, g.base - g.y);
  for (let y = top + 20; y < top + g.base - g.y; y += 44) ctx.fillRect(g.x - 2, y, g.w + 4, 6);
  ctx.fillStyle = '#9aa0a8';
  for (let x = g.x; x < g.x + g.w; x += 11) { ctx.beginPath(); ctx.moveTo(x, top + g.base - g.y); ctx.lineTo(x + 3, top + g.base - g.y + 10); ctx.lineTo(x + 6, top + g.base - g.y); ctx.fill(); }
  ctx.restore();
}
function drawBow(s) {
  const cx = s.x + s.w / 2 + s.dir * 22, cy = s.y + 40;
  const pull = s.throwT < 0.5 ? (0.5 - s.throwT) * 16 : 0;
  ctx.strokeStyle = '#6b3d14'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(cx, cy, 22, s.dir > 0 ? -1.2 : Math.PI - 1.2 + 0.0, s.dir > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
  ctx.strokeStyle = '#eee'; ctx.lineWidth = 1;
  const ex = cx + Math.cos(1.2) * 22 * s.dir;
  ctx.beginPath(); ctx.moveTo(ex, cy - Math.sin(1.2) * 22); ctx.lineTo(ex - s.dir * pull, cy); ctx.lineTo(ex, cy + Math.sin(1.2) * 22); ctx.stroke();
  if (s.throwT < 0.5 && Math.floor(time * 10) % 2) { ctx.fillStyle = '#ff6060'; ctx.font = '900 22px Rubik'; ctx.textAlign = 'center'; ctx.fillText('!', s.x + s.w / 2, s.y - 8); }
}
function drawBoss(s) {
  const cx = s.x + s.w / 2, bottom = s.y + s.h + 2, h = 186;
  const bob = s.state === 'walk' && s.warn <= 0 ? Math.abs(Math.sin(time * 6)) * 3 : 0;
  if (s.warn > 0 || s.charge > 0) {
    const gl = ctx.createRadialGradient(cx, s.y + 70, 10, cx, s.y + 70, 120);
    gl.addColorStop(0, 'rgba(255,40,40,.5)'); gl.addColorStop(1, 'rgba(255,40,40,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - 120, s.y - 60, 240, 260);
  }
  ctx.save();
  if (s.hurtT > 0 && Math.floor(time * 20) % 2) ctx.globalAlpha = 0.45;
  if (s.state === 'stun') ctx.filter = 'saturate(0.3) brightness(1.3)';
  const sx = s.warn > 0 ? (Math.random() - 0.5) * 4 : 0;
  ctx.translate(cx + sx, bottom - bob);
  ctx.rotate(s.state === 'dead' ? s.rot : s.charge > 0 ? s.dir * 0.12 : 0);
  if (s.dir < 0) ctx.scale(-1, 1);
  const img = IMG.soldier2;
  if (img) { const w = img.width * h / img.height; ctx.drawImage(img, -w / 2, -h, w, h); }
  // big red crest over the helmet
  ctx.fillStyle = '#d42a2a'; ctx.strokeStyle = '#4a0a0a'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-20, -h + 42); ctx.quadraticCurveTo(-28, -h - 8, 2, -h - 2); ctx.quadraticCurveTo(30, -h + 2, 20, -h + 40);
  ctx.quadraticCurveTo(2, -h + 20, -20, -h + 42); ctx.fill(); ctx.stroke();
  ctx.restore();
  if (s.state === 'stun') for (let i = 0; i < 3; i++) {
    const a = time * 4 + i * 2.1; ctx.fillStyle = '#ffe680'; ctx.font = '20px Rubik'; ctx.textAlign = 'center';
    ctx.fillText('★', cx + Math.cos(a) * 34, s.y - 30 + Math.sin(a) * 8);
  }
  if (s.warn > 0) { ctx.fillStyle = '#ff4040'; ctx.font = '900 34px Rubik'; ctx.textAlign = 'center'; ctx.fillText('!', cx, s.y - 40); }
}

function drawLamp(x, y) {
  ctx.fillStyle = '#b8862e'; ctx.strokeStyle = '#4a2a10'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y - 7, 14, 7, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 10, y - 10); ctx.lineTo(x + 22, y - 14); ctx.lineTo(x + 12, y - 5); ctx.fill();
  flame(x + 21, y - 15, 1);
}
function flame(x, y, s) {
  const f = 1 + Math.sin(time * 20 + x) * 0.12;
  const gr = ctx.createRadialGradient(x, y - 6 * s, 1, x, y - 6 * s, 26 * s);
  gr.addColorStop(0, 'rgba(255,200,90,.5)'); gr.addColorStop(1, 'rgba(255,160,40,0)');
  ctx.fillStyle = gr; ctx.fillRect(x - 30 * s, y - 36 * s, 60 * s, 60 * s);
  ctx.fillStyle = '#ff9a1a';
  ctx.beginPath(); ctx.ellipse(x, y - 6 * s * f, 4.5 * s, 9 * s * f, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff2a0';
  ctx.beginPath(); ctx.ellipse(x, y - 4 * s * f, 2.2 * s, 5 * s * f, 0, 0, 7); ctx.fill();
}

function drawPlayer() {
  const p = player, c = CHARS[charIdx];
  if (p.inv > 0 && Math.floor(time * 16) % 2 && state === 'play') return;
  const cx = p.x + p.w / 2, bottom = p.y + p.h + 2;
  let rot = 0, bob = 0, sq = 1;
  if (p.onGround && p.walkT > 0) { bob = Math.abs(Math.sin(p.walkT * 9)) * (c.small ? 7 : 4); rot = Math.sin(p.walkT * 9) * 0.06; }
  if (!p.onGround) rot = clamp(p.vx / 3000, -0.12, 0.12) * (p.vy < 0 ? 1 : 0.5);
  if (state === 'won') { bob = Math.abs(Math.sin(winT * 8)) * 18; }
  if (p.gold > 0 || p.bash > 0) {
    const gr = ctx.createRadialGradient(cx, p.y + p.h / 2, 10, cx, p.y + p.h / 2, 80);
    gr.addColorStop(0, p.bash > 0 ? 'rgba(255,160,60,.6)' : 'rgba(255,230,120,.6)'); gr.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = gr; ctx.fillRect(cx - 80, p.y - 40, 160, p.h + 80);
  }
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(cx, p.y + p.h + 2, p.w * 0.7, 5, 0, 0, 7); ctx.fill();
  drawSprite(IMG[c.img], cx, bottom - bob, c.h * sq, p.face < 0, rot);
  if (p.bash > 0) {
    ctx.strokeStyle = 'rgba(255,220,150,.8)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { const y = p.y + 15 + i * 16; ctx.beginPath(); ctx.moveTo(cx - p.face * 30, y); ctx.lineTo(cx - p.face * (60 + i * 10), y); ctx.stroke(); }
  }
  if (c.kind === 'oil' && p.cds[charIdx] <= 0 && Math.random() < 0.3) particles.push({ x: cx + 14 + (Math.random() - 0.5) * 20, y: p.y + 20, vx: 0, vy: -40, life: 0.6, max: 0.6, color: '#ffe680', r: 1.5 });
}

const darkCanvas = document.createElement('canvas'); darkCanvas.width = W; darkCanvas.height = VH;
const dctx = darkCanvas.getContext('2d');
function drawDarkness() {
  dctx.globalCompositeOperation = 'source-over';
  if (darkCanvas.width !== W || darkCanvas.height !== VH) { darkCanvas.width = W; darkCanvas.height = VH; }
  dctx.clearRect(0, 0, W, VH);
  dctx.fillStyle = 'rgba(4,6,24,0.72)'; dctx.fillRect(0, 0, W, VH);
  dctx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => {
    y += OY;
    const g = dctx.createRadialGradient(x, y, r * 0.25, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const p = player, c = CHARS[charIdx];
  let r = c.light;
  r += Math.sin(time * 12) * 4;
  if (flashT > 0) r += 400 * flashT;
  if (p.gold > 0) r += 60;
  hole(p.x + p.w / 2 - camX, p.y + p.h / 2, r);
  for (const l of level.lamps) if (l.x > camX - 100 && l.x < camX + W + 100) hole(l.x + 21 - camX, l.y - 18, 110);
  for (const f of level.fires) if (f.x > camX - 150 && f.x < camX + W + 150) hole(f.x + f.w / 2 - camX, f.y - 50, 120);
  for (const j of level.jets) if (j.state !== 'idle' && j.x > camX - 150 && j.x < camX + W + 150) hole(j.x + j.w / 2 - camX, j.y - (j.state === 'fire' ? 80 : 20), j.state === 'fire' ? 160 : 70);
  const g = level.goal; if (g.x > camX - 300 && g.x < camX + W + 300) hole(g.x - camX, g.y - 120, g.lit ? 500 : 200);
  for (const it of level.items) if (!it.taken && it.type === 'jug') hole(it.x - camX, it.y, 80);
  ctx.drawImage(darkCanvas, 0, 0, W, VH);
}

function heartPath(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
}
function drawHUD() {
  baseT();
  const p = player;
  // top band
  const band = ctx.createLinearGradient(0, 0, 0, 70);
  band.addColorStop(0, 'rgba(10,8,30,.75)'); band.addColorStop(1, 'rgba(10,8,30,0)');
  ctx.fillStyle = band; ctx.fillRect(0, 0, W, 70);
  // hearts (right side)
  for (let i = 0; i < Math.max(p.maxHearts, p.hearts); i++) {
    const x = W - 30 - i * 36, y = 14;
    heartPath(x, y, 28);
    ctx.fillStyle = i < p.hearts ? '#ff3b4e' : 'rgba(255,255,255,.15)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#2a0a0a'; ctx.stroke();
  }
  // night + mini hanukkiah (center)
  ctx.textAlign = 'center'; ctx.font = '900 22px Rubik'; ctx.fillStyle = '#ffe9a8';
  ctx.lineWidth = 4; ctx.strokeStyle = '#1a0f05';
  const nt = `לילה ${NIGHT_NAMES[night - 1]}`;
  ctx.strokeText(nt, W / 2, 30); ctx.fillText(nt, W / 2, 30);
  for (let i = 0; i < 9; i++) {
    const slot = i < 4 ? i : i === 4 ? -1 : i - 1; // i==4 is the shamash
    const x = W / 2 - 64 + i * 16, y = i === 4 ? 40 : 46;
    // candles count right-to-left: candle k (0=rightmost)
    const k = i === 4 ? -1 : 7 - slot;
    ctx.fillStyle = '#e8eefc'; ctx.fillRect(x - 2.5, y, 5, 14);
    const lit = i === 4 || k < night - 1 || (k === night - 1 && level.goal.lit);
    if (lit) { ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.ellipse(x, y - 5, 3, 5 + Math.sin(time * 20 + i) * 0.8, 0, 0, 7); ctx.fill(); }
  }
  ctx.fillStyle = '#d9a54a'; ctx.fillRect(W / 2 - 70, 60, 140, 4);

  // score (left)
  ctx.textAlign = 'left';
  if (IMG.sufgania) drawSprite(IMG.sufgania, 30, 48, 34);
  ctx.font = '900 24px Rubik'; ctx.fillStyle = '#fff';
  ctx.strokeText('× ' + sufCount, 52, 40); ctx.fillText('× ' + sufCount, 52, 40);
  ctx.font = '700 18px Rubik'; ctx.fillStyle = '#ffe9a8';
  ctx.strokeText('ניקוד ' + score, 120, 40); ctx.fillText('ניקוד ' + score, 120, 40);
  if (jugFound && IMG.jug) drawSprite(IMG.jug, 250, 52, 36);

  // character bar (bottom left; top left on touch screens so the d-pad doesn't cover it)
  const touch = isTouch, barY = touch ? BAR_TOUCH_Y : VH - 84;
  for (let i = 0; i < NC; i++) {
    const c = CHARS[i], x = 16 + i * 74, y = barY, active = i === charIdx;
    ctx.fillStyle = active ? 'rgba(255,200,80,.35)' : 'rgba(10,8,30,.55)';
    roundRect(x, y, 66, 70, 10); ctx.fill();
    ctx.lineWidth = active ? 3 : 1.5; ctx.strokeStyle = active ? '#ffd34d' : 'rgba(255,255,255,.3)'; ctx.stroke();
    ctx.save(); roundRect(x, y, 66, 70, 10); ctx.clip();
    const img = IMG[c.img];
    if (img) drawSprite(img, x + 33, y + c.pt[1], c.pt[0]);
    if (p.cds[i] > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.beginPath(); ctx.moveTo(x + 33, y + 35); ctx.arc(x + 33, y + 35, 60, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.cds[i] / c.cd)); ctx.fill();
    }
    ctx.restore();
    ctx.font = '900 14px Rubik'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
    ctx.strokeText(c.name, x + 33, y + 66); ctx.fillStyle = active ? '#ffd34d' : '#fff'; ctx.fillText(c.name, x + 33, y + 66);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '700 12px Rubik'; ctx.fillText(String(i + 1), x + 9, y + 14);
  }
  // commander health
  if (boss && boss.state !== 'dead' && camX + W > level.arena.x0 - 100) {
    const bw = Math.min(360, W * 0.34), bx = W / 2 - bw / 2, by = touch ? 142 : 112;
    ctx.fillStyle = 'rgba(10,8,30,.7)'; roundRect(bx - 6, by - 4, bw + 12, 34, 8); ctx.fill();
    ctx.fillStyle = '#3a0a0a'; ctx.fillRect(bx, by + 14, bw, 12);
    ctx.fillStyle = '#e03030'; ctx.fillRect(bx, by + 14, bw * boss.hp / boss.maxHp, 12);
    ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2; ctx.strokeRect(bx, by + 14, bw, 12);
    ctx.textAlign = 'center'; ctx.font = '900 13px Rubik'; ctx.fillStyle = '#ffe9a8'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
    ctx.strokeText('המפקד היווני', W / 2, by + 10); ctx.fillText('המפקד היווני', W / 2, by + 10);
  }
  // ability label
  const c = CHARS[charIdx];
  ctx.textAlign = 'left'; ctx.font = '700 16px Rubik'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  const ready = p.cds[charIdx] <= 0;
  const lbl = c.ability + (ready ? ' · X' : ' · ' + p.cds[charIdx].toFixed(1));
  if (!touch) { ctx.strokeText(lbl, 16, VH - 92); ctx.fillStyle = ready ? c.color : '#aaa'; ctx.fillText(lbl, 16, VH - 92); }

  if (hintT > 0 && state === 'play') {
    ctx.globalAlpha = Math.min(1, hintT);
    ctx.textAlign = 'center'; ctx.font = '700 20px Rubik';
    const h = touch ? 'רוצו ימינה עד המנורה! נגיעה בצד ימין = קפיצה' : 'רוצו ימינה עד המנורה! קפיצה: רווח · כוח מיוחד: X · החלפת גיבור: 1-4';
    ctx.strokeText(h, W / 2, touch ? 165 : 100); ctx.fillStyle = '#fff'; ctx.fillText(h, W / 2, touch ? 165 : 100);
    ctx.globalAlpha = 1;
  }
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------------------------------------------------------- hanukkiah (complete screen)
let hanAnim = null;
function animateHanukkiah(n) {
  const cv = document.getElementById('hanukkiah'), g = cv.getContext('2d');
  const start = performance.now();
  cancelAnimationFrame(hanAnim);
  const draw = (now) => {
    const t = (now - start) / 1000;
    g.clearRect(0, 0, cv.width, cv.height);
    const cx = cv.width / 2, baseY = 230;
    g.strokeStyle = '#c8901e'; g.fillStyle = '#e0aa3a'; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx, baseY - 10); g.lineTo(cx, 120); g.stroke();
    g.fillRect(cx - 60, baseY - 14, 120, 14);
    g.beginPath(); g.moveTo(cx - 220, 120); g.lineTo(cx + 220, 120); g.stroke();
    for (let i = 0; i < 9; i++) {
      const x = cx - 220 + i * 55, shamash = i === 4;
      const top = shamash ? 50 : 80;
      g.strokeStyle = '#c8901e'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, shamash ? 84 : 114); g.lineTo(x, 120); g.stroke();
      g.fillStyle = '#e0aa3a'; g.fillRect(x - 12, (shamash ? 70 : 100), 24, 14);
      g.fillStyle = '#eef3ff'; g.fillRect(x - 6, top - 0, 12, (shamash ? 20 : 20));
      // candle index from the right: rightmost (i=8) is night 1
      const k = shamash ? -1 : (i > 4 ? 8 - i : 7 - i);
      const lit = shamash || k < n - 1 || (k === n - 1 && t > 0.8);
      if (lit) {
        const f = 1 + Math.sin(t * 18 + i) * 0.1;
        const gr = g.createRadialGradient(x, top - 12, 2, x, top - 12, 34);
        gr.addColorStop(0, 'rgba(255,210,100,.6)'); gr.addColorStop(1, 'rgba(255,170,40,0)');
        g.fillStyle = gr; g.fillRect(x - 40, top - 50, 80, 80);
        g.fillStyle = '#ff9a1a'; g.beginPath(); g.ellipse(x, top - 12 * f, 7, 14 * f, 0, 0, 7); g.fill();
        g.fillStyle = '#fff2a0'; g.beginPath(); g.ellipse(x, top - 9 * f, 3.5, 8 * f, 0, 0, 7); g.fill();
      }
    }
    if (document.getElementById('complete').classList.contains('show')) hanAnim = requestAnimationFrame(draw);
  };
  hanAnim = requestAnimationFrame(draw);
}

// ---------------------------------------------------------------- screens
const screens = [...document.querySelectorAll('.screen')];
function show(id) {
  screens.forEach(s => s.classList.toggle('show', s.id === id));
  if (id === 'nights') buildNights();
  if (id === 'select') buildSelect();
  if (id === 'title' || id === 'select' || id === 'nights' || id === 'howto' || id === 'victory') { state = 'menu'; }
}
function hide() { screens.forEach(s => s.classList.remove('show')); }
function currentScreen() { const s = screens.find(s => s.classList.contains('show')); return s ? s.id : null; }

document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { Snd.init(); Snd.coin(); show(b.dataset.go); }));
document.getElementById('introGo').addEventListener('click', startPlaying);
document.getElementById('retry').addEventListener('click', () => startLevel(night, level ? level.cps.map(c => c.reached).lastIndexOf(true) : -1));
document.getElementById('nextNight').addEventListener('click', () => startLevel(Math.min(8, night + 1)));
document.getElementById('resume').addEventListener('click', resumeGame);
document.querySelectorAll('.mute-btn').forEach(b => b.addEventListener('click', toggleMute));
function toggleMute() { Snd.muted = !Snd.muted; document.querySelectorAll('.mute-btn').forEach(b => b.textContent = Snd.muted ? '🔇' : '🔊'); }

function buildSelect() {
  const cards = document.getElementById('cards');
  cards.innerHTML = '';
  CHARS.forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'card' + (save.char === i ? ' sel' : '');
    d.innerHTML = `<div class="pic"><img src="${ASSET_FILES[c.img]}" alt=""></div><div class="nm">${c.name}</div><div class="ab">${c.ability}</div><div class="ds">${c.desc}</div><div class="k">מקש ${i + 1}</div>`;
    d.addEventListener('click', () => { save.char = i; persist(); Snd.init(); Snd.power(); buildSelect(); });
    cards.appendChild(d);
  });
  document.querySelectorAll('.btn.diff').forEach(b => {
    b.classList.toggle('sel', b.dataset.diff === save.diff);
    b.onclick = () => { save.diff = b.dataset.diff; persist(); Snd.init(); Snd.coin(); buildSelect(); };
  });
}
function buildNights() {
  const wrap = document.getElementById('nightBtns');
  wrap.innerHTML = '';
  const un = save.unlocked[save.diff] || 1;
  for (let n = 1; n <= 8; n++) {
    const b = document.createElement('button');
    const done = n < un;
    b.className = 'night' + (done ? ' done' : '') + (n > un ? ' locked' : '');
    const best = save.best[save.diff + n];
    b.innerHTML = `<div class="candle"></div>לילה ${NIGHT_NAMES[n - 1]}${best ? `<small style="font-size:1.8cqh;opacity:.7">${best}</small>` : ''}`;
    if (n <= un) b.addEventListener('click', () => { Snd.init(); startLevel(n); });
    wrap.appendChild(b);
  }
  document.getElementById('nightHint').textContent = `רמה: ${DIFFS[save.diff].label} · גיבור פותח: ${CHARS[save.char].name}`;
}

// ---------------------------------------------------------------- pause / mobile lifecycle
function pauseGame() { if (state === 'play') { state = 'paused'; clearTouch(); show('pause'); } }
function resumeGame() { if (state === 'paused') { hide(); state = 'play'; last = performance.now(); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
addEventListener('contextmenu', e => e.preventDefault());

let touchActive = false, abilityShown = '';
function updateAbilityButton() {
  const c = CHARS[charIdx], cd = player ? player.cds[charIdx] / c.cd : 0;
  const key = c.idx + ':' + cd.toFixed(2);
  if (key === abilityShown) return;
  abilityShown = key;
  T.ability.style.setProperty('--col', c.color);
  T.ability.style.setProperty('--cd', Math.max(0, cd).toFixed(3));
  T.ability.classList.toggle('cooling', cd > 0);
}

// fullscreen (Android / tablets; hidden where the browser can't do it, e.g. iPhone Safari)
const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function enterFullscreen() {
  if (!fsSupported || isFullscreen()) return;
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  try {
    Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
      try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) {}
    }).catch(() => {});
  } catch (e) {}
}
function toggleFullscreen() {
  if (isFullscreen()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; try { ex.call(document); } catch (e) {} }
  else enterFullscreen();
}
document.querySelectorAll('.fs-btn').forEach(b => {
  if (!fsSupported) b.style.display = 'none';
  b.addEventListener('click', toggleFullscreen);
});
// on phones/tablets, "שחקו!" also goes fullscreen
document.querySelector('#title [data-go="select"]').addEventListener('click', () => { if (isTouch) enterFullscreen(); });

// ---------------------------------------------------------------- fit to screen
const insetProbe = document.createElement('div');
insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
  'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(insetProbe);
function fit() {
  const cs = getComputedStyle(insetProbe);
  const it = parseFloat(cs.paddingTop) || 0, ir = parseFloat(cs.paddingRight) || 0;
  const ib = parseFloat(cs.paddingBottom) || 0, il = parseFloat(cs.paddingLeft) || 0;
  const vw = Math.max(200, innerWidth - il - ir), vh = Math.max(150, innerHeight - it - ib);
  const a = vw / vh;
  if (a >= 16 / 9) { VH = 540; W = Math.round(Math.min(1216, 540 * a)); }
  else { W = 960; VH = Math.round(Math.min(720, 960 / a)); }
  OY = VH - H;
  const s = Math.min(vw / W, vh / VH);
  const cw = Math.floor(W * s), ch = Math.floor(VH * s);
  stage.style.width = cw + 'px'; stage.style.height = ch + 'px';
  stage.style.transform = `translate(${(il - ir) / 2}px, ${(it - ib) / 2}px)`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  SCALE = Math.min(ch * dpr, 1200) / VH;
  canvas.width = Math.round(W * SCALE); canvas.height = Math.round(VH * SCALE);
  ctx.imageSmoothingQuality = 'high';
  if (isTouch && innerHeight > innerWidth) pauseGame(); // phone turned to portrait
}
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 250));
if (window.visualViewport) visualViewport.addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  if (state === 'play' || state === 'dead' || state === 'won') update(dt);
  else if (state === 'paused' && pressed.pause) resumeGame();
  else time += dt;
  for (const k in pressed) pressed[k] = false;
  const act = state === 'play';
  if (act !== touchActive) { touchActive = act; touchEl.classList.toggle('active', act); if (!act) clearTouch(); }
  if (act && isTouch) updateAbilityButton();
  render();
  requestAnimationFrame(frame);
}

loadAssets().then(() => {
  show('title');
  requestAnimationFrame(frame);
});

// expose for debugging
window.__game = { get player() { return player; }, get level() { return level; }, get soldiers() { return soldiers; }, get boss() { return boss; }, get boulders() { return boulders; }, diffs: DIFFS, genLevel, get state() { return state; }, startLevel, startPlaying, keys, get view() { return { W, VH, OY, SCALE, isTouch }; } };
})();
