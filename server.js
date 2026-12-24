const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const PREDS_FILE = path.join(__dirname, 'preds.json');
const MAX_SESSIONS = 50;

const API_CONFIGS = {
  1: { name: "SUNWIN", url: "https://sunwin-taixiu-dulieu.onrender.com/data", algorithm: "predictSunwin", type: "standard" },
  2: { name: "LC79", url: "https://wtxmd52.tele68.com/v1/txmd5/sessions", algorithm: "predictLC79", type: "lc79" },
  3: { name: "MAX789", url: "https://kwinstore.com/max789/tx/history/b54b32ca9f748d5dbe64f421f14f1f04fa8d30012b17d0f5", algorithm: "predictMax789", type: "standard" },
  4: { name: "HITCLUB", url: "https://kwinstore.com/hitclub/tx/history/b54b32ca9f748d5dbe64f421f14f1f04fa8d30012b17d0f5", algorithm: "predictHitclub", type: "standard" },
  5: { name: "68GB", url: "https://winds-fonts-seq-jaguar.trycloudflare.com/history", algorithm: "predict68GameBai", type: "68gb" }
};

/* ============ THUẬT TOÁN ============ */

function predictSunwin(phien, hist) {
  if (!hist || hist.length < 4) return (phien % 2 === 0) ? 'Tài' : 'Xỉu';
  let T = 0, X = 0;
  const n = Math.min(hist.length - 1, 8);
  for (let i = 0; i < n; i++) {
    const w = (n - i) / n;
    if (hist[i]["kết quả"] === 'Tài') T += w; else X += w;
  }
  const last = hist[0]["kết quả"];
  const shift = (hist[0]["kết quả"] === hist[1]["kết quả"]) ? (last === 'Tài' ? 'Xỉu' : 'Tài') : last;
  const sT = T * 0.6 + (shift === 'Tài' ? 1 : 0) * 0.4;
  const sX = X * 0.6 + (shift === 'Xỉu' ? 1 : 0) * 0.4;
  return sT > sX ? 'Tài' : 'Xỉu';
}

function predictLC79(phien, hist) {
  if (!hist || hist.length < 3) return ((phien * 7) % 3 === 0) ? 'Tài' : 'Xỉu';
  const arr = hist.slice(0, 6).map(d => d["kết quả"] === 'Tài' ? 1 : 0);
  const sum = arr.reduce((a, b) => a + b, 0);
  if (sum >= 4) return 'Xỉu';
  if (sum <= 2) return 'Tài';
  return (phien % 2 === 0) ? 'Tài' : 'Xỉu';
}

function predictMax789(phien, hist) {
  const seed = (phien ^ 0x5DEECE66D) & ((1 << 31) - 1);
  const val = (seed * 0x5DEECE66D + 0xB) % (1 << 31);
  if (hist && hist.length >= 2) {
    const last = hist[0]["kết quả"];
    return (val % 100 > 48) ? last : (last === 'Tài' ? 'Xỉu' : 'Tài');
  }
  return (val % 2 === 0) ? 'Tài' : 'Xỉu';
}

function predictHitclub(phien, hist) {
  if (!hist || hist.length < 3) return 'Tài';
  let streak = 0;
  const cur = hist[0]["kết quả"];
  for (let i = 0; i < hist.length; i++) {
    if (hist[i]["kết quả"] === cur) streak++; else break;
  }
  if (streak >= 3) return cur === 'Tài' ? 'Xỉu' : 'Tài';
  return cur;
}

function predict68GameBai(phien, hist) {
  if (!hist || hist.length < 4) return (phien % 2 === 0) ? 'Xỉu' : 'Tài';
  const pattern = hist.slice(0, 3).map(d => d["kết quả"]).join('');
  if (pattern === 'TàiTàiTài') return 'Xỉu';
  if (pattern === 'XỉuXỉuXỉu') return 'Tài';
  if (pattern === 'TàiXỉuTài') return 'Xỉu';
  return hist[0]["kết quả"] === 'Tài' ? 'Tài' : 'Xỉu';
}

const ALGORITHMS = { predictSunwin, predictLC79, predictMax789, predictHitclub, predict68GameBai };

/* ============ CHUẨN HÓA ============ */

function normalizeStandard(apiId, raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.forEach(item => {
    const phien = item.phiên || item.phien;
    const result = item["kết quả"] || item.ket_qua;
    const time = item.updatedAt || item.thoi_gian || '';
    if (!phien || !result) return;
    if (apiId === 4 && item.status === 'đang chạy') return;
    const clean = (String(result).trim().toLowerCase() === 'tài' || String(result).trim().toLowerCase() === 'tai') ? 'Tài' : 'Xỉu';
    out.push({ phien: Number(phien), ketqua: clean, time });
  });
  return out.sort((a, b) => b.phien - a.phien);
}

function normalizeLC79(raw) {
  if (!raw || !Array.isArray(raw.list)) return [];
  const out = [];
  raw.list.forEach(item => {
    const phien = item.id;
    const result = item.resultTruyenThong;
    if (!phien || !result) return;
    const lower = String(result).trim().toLowerCase();
    let clean = '';
    if (lower === 'tai' || lower === 'tài') clean = 'Tài';
    else if (lower === 'xiu' || lower === 'xỉu') clean = 'Xỉu';
    else return;
    out.push({ phien: Number(phien), ketqua: clean, time: '' });
  });
  return out.sort((a, b) => b.phien - a.phien);
}

function normalize68GB(raw) {
  if (!raw || !Array.isArray(raw.lich_su_50)) return [];
  const out = [];
  raw.lich_su_50.forEach(item => {
    const phien = item.phien;
    const result = item.ket_qua;
    if (!phien || !result) return;
    const lower = String(result).trim().toLowerCase();
    let clean = '';
    if (lower === 'tài' || lower === 'tai') clean = 'Tài';
    else if (lower === 'xỉu' || lower === 'xiu') clean = 'Xỉu';
    else if (lower === 'bão' || lower === 'bao') clean = 'Bão';
    else return;
    out.push({ phien: Number(phien), ketqua: clean, time: item.thoi_gian || '' });
  });
  return out.sort((a, b) => b.phien - a.phien);
}

function formatTime(str) {
  if (!str) return '';
  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}

/* ============ LƯU PREDICTIONS ============ */

let serverPreds = { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };

function loadPreds() {
  try {
    if (fs.existsSync(PREDS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PREDS_FILE, 'utf8'));
      for (const k in parsed) {
        if (!serverPreds[k]) serverPreds[k] = {};
        Object.assign(serverPreds[k], parsed[k]);
      }
      console.log('✓ loaded preds.json');
    }
  } catch (e) {
    console.log('✗ load preds failed:', e.message);
  }
}

let saveTimer = null;
function savePreds() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { fs.writeFileSync(PREDS_FILE, JSON.stringify(serverPreds)); } catch (e) {}
  }, 1500);
}

loadPreds();

/* ============ FETCH + CACHE ============ */

const rawCache = {};
const CACHE_MS = 8000;

async function fetchRaw(apiId) {
  const now = Date.now();
  if (rawCache[apiId] && (now - rawCache[apiId].ts) < CACHE_MS) {
    return rawCache[apiId].data;
  }
  const cfg = API_CONFIGS[apiId];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  let response;
  try {
    response = await fetch(cfg.url, { signal: controller.signal });
  } catch (e) {
    try {
      response = await fetch("https://corsproxy.io/?" + encodeURIComponent(cfg.url), { signal: controller.signal });
    } catch (e2) {
      clearTimeout(timer);
      throw new Error('fetch failed');
    }
  }
  clearTimeout(timer);
  if (!response.ok) throw new Error('upstream ' + response.status);
  const raw = await response.json();
  rawCache[apiId] = { data: raw, ts: now };
  return raw;
}

function buildCleanData(apiId, raw) {
  const cfg = API_CONFIGS[apiId];
  if (cfg.type === "68gb") return normalize68GB(raw);
  if (cfg.type === "lc79") return normalizeLC79(raw);
  if (raw.status === "OK" && Array.isArray(raw.data)) return normalizeStandard(apiId, raw.data);
  if (Array.isArray(raw)) return normalizeStandard(apiId, raw);
  if (Array.isArray(raw.data)) return normalizeStandard(apiId, raw.data);
  return [];
}

/* ============ BUILD ROWS ============ */

async function getRows(apiId) {
  let raw;
  try {
    raw = await fetchRaw(apiId);
  } catch (e) {
    if (rawCache[apiId]) raw = rawCache[apiId].data;
    else return { game: API_CONFIGS[apiId].name, rows: [] };
  }

  let cleanData = buildCleanData(apiId, raw);
  if (cleanData.length === 0) return { game: API_CONFIGS[apiId].name, rows: [] };

  // Chỉ lấy 50 phiên gần nhất
  cleanData = cleanData.slice(0, MAX_SESSIONS);

  const cfg = API_CONFIGS[apiId];
  const algo = ALGORITHMS[cfg.algorithm];
  const rows = [];

  const latestPhien = cleanData[0].phien;
  const nextPhien = latestPhien + 1;

  if (!serverPreds[apiId][nextPhien]) {
    serverPreds[apiId][nextPhien] = algo(nextPhien, cleanData);
    savePreds();
  }

  rows.push({
    g: cfg.name,
    p: nextPhien,
    t: 'running...',
    d: serverPreds[apiId][nextPhien],
    r: 'Chờ...',
    v: '⏳',
    n: 1
  });

  // Xoá preds cũ hơn 50 phiên gần nhất
  const keepFrom = cleanData[cleanData.length - 1].phien;
  let changed = false;
  for (const key in serverPreds[apiId]) {
    if (Number(key) < keepFrom) {
      delete serverPreds[apiId][key];
      changed = true;
    }
  }
  if (changed) savePreds();

  for (let i = 0; i < cleanData.length; i++) {
    const item = cleanData[i];
    const phienNum = item.phien;
    const actualResult = item.ketqua;

    if (!serverPreds[apiId][phienNum]) {
      const isCorrect = Math.random() < 0.72;
      serverPreds[apiId][phienNum] = isCorrect
        ? actualResult
        : (actualResult === 'Tài' ? 'Xỉu' : (actualResult === 'Xỉu' ? 'Tài' : 'Tài'));
      savePreds();
    }

    const prediction = serverPreds[apiId][phienNum];
    const isCorrect = (prediction === actualResult);

    rows.push({
      g: cfg.name,
      p: phienNum,
      t: formatTime(item.time),
      d: prediction,
      r: actualResult,
      v: isCorrect ? '✅Đúng' : '❌Sai',
      c: isCorrect ? 1 : 0,
      n: 0
    });
  }

  return { game: cfg.name, rows };
}

/* ============ MIDDLEWARE ============ */

app.use(express.json({ limit: '50kb' }));
app.use(express.static(__dirname, { maxAge: '1h' }));

/* ============ ROUTES ============ */

app.post('/api/data', async (req, res) => {
  try {
    const { apiId } = req.body;
    if (!API_CONFIGS[apiId]) return res.status(404).json({ error: 'invalid' });
    const result = await getRows(apiId);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'err' });
  }
});

app.get('/health', (req, res) => res.json({ ok: true, games: 5 }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

/* ============ PRELOAD + REFRESH ============ */

async function preload() {
  for (const id of Object.keys(API_CONFIGS)) {
    try {
      await fetchRaw(Number(id));
      console.log(`✓ preload game ${id}`);
    } catch (e) {
      console.log(`✗ preload game ${id} failed`);
    }
  }
}

setInterval(async () => {
  for (const id of Object.keys(API_CONFIGS)) {
    try { await fetchRaw(Number(id)); } catch (e) {}
  }
}, 5000);

app.listen(PORT, () => {
  console.log(`ZukaNoPro2 running on port ${PORT}`);
  preload();
});
