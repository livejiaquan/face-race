// 人臉解鎖車：鏡頭認出是誰，主人來了車子歡迎，別人來了車子警報。
// 認人用 face-api（@vladmandic 維護版）：每張臉變成 128 個數字，跟登記過的臉比距離，越近越像。
// 車子指令經 USB 轉接板（Web Serial）用無線電送出；在家也可以直接把車子插 USB。
import * as faceapi from './lib/face-api.esm.js'; // @vladmandic/face-api 1.7.15，MIT 授權，放在本機避免 CDN 連不上

const MODELS = './models/';
const CAR_COUNT = 5;
// 判斷規則（距離越小越像；同一個人通常 < 0.4，不同人通常 > 0.6）
const SAME = 0.45;      // 小於這個才算是這個人
const STRANGER = 0.55;  // 大於這個就是陌生人；中間的「看不清楚」不下判斷，請他正面再看一次
const GAP = 0.06;       // 最像的人要比第二像的人明顯更像，不然也不下判斷
const MIN_FACE = 110;   // 臉框寬度至少幾像素（畫面 640 寬），太小就請他坐近
const MAX_SAMPLES = 24; // 登記時最多存幾張（各角度都有）
const STABLE = 4;       // 連續幾次判斷一樣才算數（約 0.8 秒）
const LEAVE_MS = 2000;  // 臉離開多久算沒人
const SHOW_MS = 4200;   // 結果大畫面停多久
const KEY = 'facekey.v1';
const RACE_MS = 30000;  // 一局幾毫秒
// 同一題做不出來，幾秒後自動換題（不算步數）。老師可在右邊「每題」調 3～15 秒，或網址加 ?skip=8
const KEY_SKIP = 'facekey.skip';
let skipSec = (() => {
    const q = Number(new URLSearchParams(location.search).get('skip'));
    if (q >= 3 && q <= 15) return Math.round(q);
    const v = Number(localStorage.getItem(KEY_SKIP));
    return v >= 3 && v <= 15 ? v : 6;
})();
const OWNER_PLAY = 0.75; // 比賽中認車主放寬：做鬼臉時臉的數字會跑掉，只要防別人換位子

const $ = (id) => document.getElementById(id);
const video = $('video'), overlay = $('overlay'), octx = overlay.getContext('2d');

// ---------- 車庫資料 ----------
const okDesc = (d) => Array.isArray(d) && d.every((v) => Array.isArray(v) && v.length === 128 && v.every(Number.isFinite));
const okCar = (c) => c && typeof c.name === 'string' && typeof c.ava === 'string' && Number.isInteger(c.no) && okDesc(c.desc);
let cars = load();
// 賽車模式：一台電腦只有一個人、一台車
const KEY_MY = 'facekey.my';
let my = (() => { try { const d = JSON.parse(localStorage.getItem(KEY_MY)); return okCar(d) && d.no >= 1 && d.no <= 9 ? d : null; } catch (e) { return null; } })() || { no: 1, name: '', ava: '', desc: [] };
let myTotal = 0;
function saveMy() { try { localStorage.setItem(KEY_MY, JSON.stringify(my)); } catch (e) { toast('存不進這台電腦，重新整理後要再登記一次'); } }
const tgt = (i) => (i === 'my' ? my : cars[i]);
function renderMy() {
    $('myNo').textContent = my.no;
    const a = $('myAva');
    a.style.backgroundImage = my.ava ? `url(${my.ava})` : ''; a.textContent = my.ava ? '' : '?';
    $('myName').textContent = my.name || '還沒登記';
    $('mySteps').textContent = my.name ? `這局 ${myTotal} 步` : '按下面登記你的臉';
    $('myReg').textContent = my.name ? '重新登記' : '登記我的臉';
}
function showPanel() {
    const reg = !$('reg').hidden, race = mode === 'race';
    $('cars').hidden = reg || race;
    $('mycar').hidden = reg || !race;
    $('resetBtn').hidden = race;
    $('garageTitle').textContent = race ? '我的車' : '車庫';
}
let mode = 'unlock';
let sel = 0;
function load() {
    try {
        const d = JSON.parse(localStorage.getItem(KEY));
        if (Array.isArray(d) && d.length === CAR_COUNT && d.every(okCar)) return d;
    } catch {}
    return Array.from({ length: CAR_COUNT }, (_, i) => ({ no: i + 1, name: '', ava: '', desc: [] }));
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cars)); } catch (e) { toast('存不進這台電腦，重新整理後要再登記一次'); } }

function renderCars() {
    const ol = $('cars');
    ol.innerHTML = '';
    cars.forEach((c, i) => {
        const li = document.createElement('li');
        li.className = 'car' + (i === sel ? ' sel' : '');
        const ava = document.createElement('div');
        ava.className = 'ava';
        if (c.ava) ava.style.backgroundImage = `url(${c.ava})`; else ava.textContent = '?';
        const who = document.createElement('div');
        who.className = 'who';
        const b = document.createElement('b'); b.textContent = c.name || '沒有主人';
        const s = document.createElement('small');
        s.textContent = c.name ? '車主' : '按登記';
        who.append(b, s);
        const no = document.createElement('div'); no.className = 'no'; no.textContent = c.no;
        const reg = document.createElement('button'); reg.className = 'reg'; reg.textContent = c.name ? '重新登記' : '登記';
        reg.onclick = (e) => { e.stopPropagation(); openReg(i); };
        li.append(no, ava, who, reg);
        li.onclick = () => { sel = i; renderCars(); updateTarget(); lastFired = null; };
        ol.append(li);
    });
}
function updateTarget() {
    if (mode === 'race') { $('target').innerHTML = '表情賽車：<b>做對表情，車子就往前衝</b>'; return; }
    $('target').innerHTML = `現在要解鎖：<b>${cars[sel].no} 號車</b>`;
    if (!cars[sel].name) say(`${cars[sel].no} 號車還沒有主人，先按右邊的「登記」`);
}

// ---------- 轉接板（Web Serial） ----------
let writer = null;
function serialLost() {
    if (!writer) return;
    try { writer.releaseLock(); } catch (e) {}
    writer = null;
    $('serialBtn').classList.remove('on');
    $('serialBtn').querySelector('span').textContent = '連接轉接板';
    toast('轉接板斷線了，插好再按「連接轉接板」');
    if (racing()) {
        race = { phase: 'idle' }; history = [];
        showPrompt(''); paintTicks(null); bigNum(''); ringState('no');
        say('轉接板斷線，這局中斷了。插好、連接，等下一局');
    }
}
$('serialBtn').onclick = async () => {
    if (!('serial' in navigator)) return toast('這個瀏覽器不能接 USB，請用電腦版 Chrome');
    try {
        const port = await navigator.serial.requestPort();
        await port.open({ baudRate: 115200 });
        writer = port.writable.getWriter();
        readLines(port);
        $('serialBtn').classList.add('on');
        $('serialBtn').querySelector('span').textContent = '轉接板已連接';
        toast('接好了，車子會收到指令');
        if (mode === 'race' && race.phase === 'wait') sendCar('ready'); // 開始鈕留著，學生自己按
    } catch (e) { toast('沒有接上：' + e.message); }
};
async function readLines(port) {
    const reader = port.readable.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += value;
            let k;
            while ((k = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
                if (line === 'start') raceStart();
            }
        }
    } catch (e) { /* 拔掉轉接板 */ }
    serialLost();
}
async function sendCar(line) {
    if (!writer) return;
    try { await writer.write(new TextEncoder().encode(line + '\n')); }
    catch (e) { serialLost(); }
}

// ---------- 音效（電腦喇叭） ----------
let muted = false, actx = null;
$('muteBtn').onclick = () => { muted = !muted; $('muteBtn').textContent = muted ? '音效 關' : '音效 開'; };
const QUIET = 0.25; // 網頁音效整體音量（1＝原本），晚上在家先小聲
function tone(f, t0, dur, type = 'square', vol = 0.12) {
    if (muted) return;
    vol *= QUIET;
    actx = actx || new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = f;
    const t = actx.currentTime + t0;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
// 照真的汽車：遙控解鎖是短短「嗶嗶」兩聲，防盜警報是一直上下滑的警笛
function sweep(f0, f1, t0, dur, vol = 0.09) {
    if (muted) return;
    vol *= QUIET;
    actx = actx || new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle';
    const t = actx.currentTime + t0;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur - 0.02); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
    own() { tone(2600, 0, 0.07, 'square', 0.06); tone(2600, 0.14, 0.07, 'square', 0.06); },
    bad() { for (let i = 0; i < 3; i++) { sweep(650, 1300, i * 0.6, 0.3); sweep(1300, 650, i * 0.6 + 0.3, 0.3); } },
    done() { tone(1318, 0, 0.12, 'sine', 0.08); tone(1760, 0.13, 0.25, 'sine', 0.08); },
    tick() {},
};

// ---------- Face ID 式刻度圈 ----------
const TICKS = 72;                // 每 5 度一根
const tickEls = [];
(function buildTicks() {
    const svg = $('ticks'), NS = 'http://www.w3.org/2000/svg';
    for (let k = 0; k < TICKS; k++) {
        const a = (k / TICKS) * Math.PI * 2 - Math.PI / 2; // 從正上方開始，順時針
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', Math.cos(a) * 238); l.setAttribute('y1', Math.sin(a) * 238);
        l.setAttribute('x2', Math.cos(a) * 256); l.setAttribute('y2', Math.sin(a) * 256);
        l.style.setProperty('--d', (-(k / TICKS) * 1.1).toFixed(3) + 's');
        l.style.setProperty('--s', ((k / TICKS) * 0.5).toFixed(3) + 's');
        svg.appendChild(l); tickEls.push(l);
    }
})();
function paintTicks(lit) { tickEls.forEach((l, k) => l.classList.toggle('on', !!(lit && lit[k]))); }
function ringState(cls) { const w = $('wrap'); w.classList.remove('scan', 'ok', 'no'); if (cls) w.classList.add(cls); }

// 頭朝哪個方向：用鼻尖相對臉中心的位置估計（不需要準確角度，只要知道往哪邊轉）
function headDir(r) {
    if (window.__fakeDir) return window.__fakeDir; // 測試用
    const p = r.landmarks.positions;
    const avg = (a, b) => { let x = 0, y = 0; for (let i = a; i <= b; i++) { x += p[i].x; y += p[i].y; } const n = b - a + 1; return { x: x / n, y: y / n }; };
    const eyes = avg(36, 47), nose = p[30], chin = p[8];
    const w = Math.hypot(p[16].x - p[0].x, p[16].y - p[0].y);
    return { x: (nose.x - (p[0].x + p[16].x) / 2) / w, y: (nose.y - eyes.y) / (chin.y - eyes.y) };
}
// 車子 LED 外圈 16 顆，順時針從左上角開始；每顆對應一個方向
const BORDER = [[0,0],[1,0],[2,0],[3,0],[4,0],[4,1],[4,2],[4,3],[4,4],[3,4],[2,4],[1,4],[0,4],[0,3],[0,2],[0,1]];
function ledMask(lit) {
    let m = 0;
    BORDER.forEach(([x, y], j) => {
        const a = Math.atan2(y - 2, x - 2) + Math.PI / 2;            // 0 = 正上方，順時針
        const k = Math.round(((a / (Math.PI * 2)) * TICKS + TICKS) % TICKS);
        let on = 0; for (let d = -4; d <= 4; d++) on += lit[(k + d + TICKS) % TICKS] ? 1 : 0;
        if (on >= 5) m |= 1 << j;
    });
    return m;
}

// ---------- 鏡頭與模型 ----------
// 用 SSD 偵測臉（比 Tiny 準，M 系列筆電跑得動）
const opts = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });
$('startBtn').onclick = async () => {
    const msg = $('startMsg');
    $('startBtn').disabled = true;
    try {
        msg.textContent = '打開鏡頭中…';
        video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
        await video.play();
        msg.textContent = '載入辨識模型中…';
        await Promise.all([
            faceapi.nets.ssdMobilenetv1.loadFromUri(MODELS),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODELS),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODELS),
            faceapi.nets.faceExpressionNet.loadFromUri(MODELS),
        ]);
        $('startBox').hidden = true;
        say(cars[sel].name ? '坐到鏡頭前面，看車子認不認得你' : `${cars[sel].no} 號車還沒有主人，先按右邊的「登記」`);
        loop();
    } catch (e) {
        msg.textContent = e?.name === 'NotAllowedError' ? '鏡頭被擋住了：按網址列左邊的圖示，允許相機，再按一次'
            : e?.name === 'NotFoundError' ? '找不到鏡頭，接好再按一次'
            : e?.name === 'NotReadableError' ? '鏡頭被別的程式用走了，關掉視訊軟體再按一次'
            : '打不開：' + (e?.message || e);
        video.srcObject?.getTracks().forEach((t) => t.stop());
        $('startBtn').disabled = false;
    }
};

// ---------- 認人 ----------
let lastSeen = 0, history = [], lastFired = null, showing = false, asleep = true;
let regState = null; // 登記中：{ i, name, got: [], until }

// 每台車的主人算一個分數：跟他登記的照片裡最像的 3 張，平均距離
function scoreOf(c, d) {
    if (!c.desc.length) return 9;
    const ds = c.desc.map((v) => faceapi.euclideanDistance(d, v)).sort((a, b) => a - b);
    const k = Math.min(3, ds.length);
    return ds.slice(0, k).reduce((a, b) => a + b, 0) / k;
}
// 回傳 i＝哪台車的主人；-1＝陌生人；-2＝看不清楚（不下判斷）
function bestMatch(d) {
    const sc = cars.map((c) => scoreOf(c, d));
    const order = sc.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const [b1, i1] = order[0], b2 = order[1] ? order[1][0] : 9;
    let i = -2;
    if (b1 < SAME && b2 - b1 > GAP) i = i1;
    else if (b1 > STRANGER) i = -1;
    return { i, target: sc[sel] };
}

async function loop() {
    let r;
    try {
        const base = faceapi.detectSingleFace(video, opts).withFaceLandmarks();
        r = await (mode === 'race' ? base.withFaceExpressions().withFaceDescriptor() : base.withFaceDescriptor());
    } catch (e) { setTimeout(loop, 500); return; } // 偶爾出錯就跳過這一張
    const now = performance.now();
    drawBox(r);
    const small = r && r.detection.box.width < MIN_FACE;
    if (regState) collect(small ? null : r, now, small);
    else if (r && small) { lastSeen = now; history = []; if (race.phase === 'play') race.hit = 0; ringState(); say('坐近一點'); }
    else if (r && mode === 'race') raceSeen(r, now);
    else if (r) seen(r, now);
    else if (mode === 'race') raceGone(now);
    else gone(now);
    setTimeout(loop, mode === 'race' ? 20 : 120);
}

function seen(r, now) {
    lastSeen = now;
    if (showing) return;
    if (asleep) { asleep = false; if (cars[sel].name) sendCar(`${cars[sel].no}:scan`); }
    const m = bestMatch(r.descriptor);
    const id = m.i;
    showSim(m.target);
    history.push(id);
    if (history.length > STABLE) history.shift();
    const same = history.every((x) => x === id);
    if (!same || history.length < STABLE) ringState('scan');
    if (same && history.length === STABLE && id === -2) {
        say('看不太清楚，正面看鏡頭');
    } else if (history.length === STABLE && same && id !== lastFired) {
        lastFired = id;
        decide(id, r);
    } else if (same && history.length === STABLE) {
        say('換下一個人坐上來');
    } else if (!same || history.length < STABLE) {
        if (history.length === 1) sfx.tick();
        say('掃描中…');
    }
}

function gone(now) {
    history = [];
    showSim(null);
    if (!showing) ringState();
    if (!showing && now - lastSeen > LEAVE_MS) {
        lastFired = null;
        if (!asleep) { asleep = true; sendCar(`${cars[sel].no}:zz`); }
        if (!regState) say(cars[sel].name ? '坐到鏡頭前面，看車子認不認得你' : `${cars[sel].no} 號車還沒有主人，先按右邊的「登記」`);
    }
}

// ---------- 搖頭賽車 ----------
// 誰坐上來就開誰的車：倒數 3 秒，接著 10 秒內頭左右甩，每甩一下車子往前衝一下
let race = { phase: 'idle' };
const racing = () => mode === 'race' && (race.phase === 'count' || race.phase === 'play');
document.querySelectorAll('#modes button').forEach((b) => b.onclick = () => {
    if (regState) return toast('先把登記做完');
    if (racing()) return toast('比賽中，等時間到再切換');
    mode = b.dataset.m;
    document.querySelectorAll('#modes button').forEach((x) => x.classList.toggle('on', x === b));
    $('raceStart').hidden = true;
    showPanel(); renderMy();
    race = { phase: 'idle' }; history = []; lastFired = null;
    ringState(); paintTicks(null); bigNum('');
    renderCars(); updateTarget();
    say(mode === 'race' ? '坐到鏡頭前面，讓車子認出你' : '坐到鏡頭前面，看車子認不認得你');
});
$('myReg').onclick = () => (racing() ? toast('比賽中，等時間到再登記') : openReg('my'));
$('noDown').onclick = () => { if (racing()) return; if (my.no > 1) { my.no--; saveMy(); renderMy(); } };
$('noUp').onclick = () => { if (racing()) return; if (my.no < 9) { my.no++; saveMy(); renderMy(); } };
function setSkip(v) { skipSec = Math.min(15, Math.max(3, v)); $('skipSec').textContent = skipSec; try { localStorage.setItem(KEY_SKIP, skipSec); } catch (e) {} }
$('skipDown').onclick = () => setSkip(skipSec - 1);
$('skipUp').onclick = () => setSkip(skipSec + 1);
$('skipSec').textContent = skipSec;
function bigNum(t, cls) {
    const el = $('bigNum');
    el.hidden = !t; el.textContent = t; el.className = 'bignum ' + (cls || '');
    void el.offsetWidth; if (t) el.classList.add('pop');
}
// ---------- 表情題目 ----------
// 都跟「倒數時看正前方的樣子」比，所以每個人的臉型不影響
const FACES = [
    { key: 'smile', text: '笑一個', memes: ['smile_dog', 'smile_cat', 'smile_c25', 'smile_c28', 'smile_c30', 'smile_c34', 'smile_c36', 'smile_c40', 'smile_c42', 'smile_c60'], ok: (f, b) => f.happy > 0.7 },
    { key: 'mouth', text: '嘴巴張大', memes: ['mouth_cat_scream', 'mouth_cat_shock', 'mouth_cat_monday', 'mouth_pikachu', 'mouth_c44', 'mouth_c62', 'mouth_c68', 'mouth_c72', 'mouth_c79', 'mouth_c81', 'mouth_c83', 'mouth_c86', 'mouth_c91', 'mouth_c96', 'mouth_c85'], ok: (f, b) => f.mouth - b.mouth > 0.13 },
    { key: 'eyes',  text: '閉上眼睛', memes: ['eyes_cat_sleepy', 'eyes_cat_blink', 'eyes_c125', 'eyes_c133', 'eyes_c136', 'eyes_c140', 'eyes_c142', 'eyes_c143', 'eyes_c147', 'eyes_c153'], ok: (f, b) => f.eye < b.eye * 0.75 }, // 辨識模型的眼皮點閉不太起來，閉眼通常只掉到平常的 5～8 成
    { key: 'tilt',  text: '頭歪一邊', memes: ['tilt_cat', 'tilt_c1', 'tilt_c2', 'tilt_c3', 'tilt_c4', 'tilt_c6', 'tilt_c10', 'tilt_c11', 'tilt_c14', 'tilt_c18', 'tilt_c21', 'tilt_c22'], ok: (f, b) => Math.abs(f.roll - b.roll) > 15 },
];
function faceFeat(r) {
    const p = r.landmarks.positions;
    const d = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
    const avg = (a, b) => { let x = 0, y = 0; for (let i = a; i <= b; i++) { x += p[i].x; y += p[i].y; } const n = b - a + 1; return { x: x / n, y: y / n }; };
    const eL = avg(36, 41), eR = avg(42, 47);
    const faceH = Math.hypot(p[8].x - (eL.x + eR.x) / 2, p[8].y - (eL.y + eR.y) / 2);
    const ear = (a) => (d(a + 1, a + 5) + d(a + 2, a + 4)) / (2 * d(a, a + 3));
    if (window.__fakeFeat) return window.__fakeFeat(); // 測試用
    return {
        mouth: d(62, 66) / faceH,
        eye: (ear(36) + ear(42)) / 2,
        roll: Math.atan2(eR.y - eL.y, eR.x - eL.x) * 180 / Math.PI,
        happy: r.expressions ? r.expressions.happy : 0,
    };
}
function nextFace() {
    let k;
    do { k = Math.floor(Math.random() * FACES.length); } while (race.face && FACES[k].key === race.face.key);
    race.face = FACES[k]; race.hit = 0; race.faceT = performance.now(); $('skipBar').style.width = '100%';
    const m = race.face.memes;
    // 同一題不要連續出現同一張圖
    let pic; do { pic = m[Math.floor(Math.random() * m.length)]; } while (m.length > 1 && pic === race.lastPic);
    race.lastPic = pic;
    showPrompt(race.face.text, `memes/${pic}.jpg`);
}
// 先把梗圖載好，題目一換就看得到
FACES.forEach((f) => f.memes.forEach((m) => { new Image().src = `memes/${m}.jpg`; }));
function showPrompt(t, img) {
    const el = $('prompt');
    el.hidden = !t;
    $('promptText').textContent = t || '';
    if (img) $('promptImg').src = img;
    el.classList.remove('pop'); void el.offsetWidth; if (t) el.classList.add('pop');
}

function raceSeen(r, now) {
    lastSeen = now;
    if (!my.name) { say('先在右邊登記你的臉'); return; }
    const mine = scoreOf(my, r.descriptor);
    if (race.phase === 'idle' || race.phase === 'wait') {
        const id = mine < SAME ? 1 : mine > STRANGER ? -1 : -2;
        history.push(id); if (history.length > STABLE) history.shift();
        const same = history.length === STABLE && history.every((x) => x === id);
        if (!same) { if (race.phase === 'idle') { ringState('scan'); say('認人中…'); } return; }
        if (id === -1) { race = { phase: 'idle' }; $('raceStart').hidden = true; ringState('no'); say(`你不是 ${my.name}，這台車不聽你的`); return; }
        if (id === -2) { if (race.phase === 'idle') { ringState(); say('看不太清楚，正面看鏡頭'); } return; }
        if (race.phase === 'wait') return;
        // 認出車主：解鎖，等老師按開始
        race = { phase: 'wait' };
        ringState('ok'); bigNum('');
        sendCar('ready');
        say(`${my.name} 的 ${my.no} 號車解鎖了，準備好就按「開始」`);
        $('raceStart').hidden = false;
    } else if (race.phase === 'count') {
        if (mine < STRANGER) race.feats.push(faceFeat(r)); // 只拿車主的臉當「平常的樣子」
    } else if (race.phase === 'play') {
        // 只認車主：別人坐上來做表情沒有用
        const ff = faceFeat(r);
        if (debugOn) $('dbg').textContent = `眼睛 ${(ff.eye / race.base.eye).toFixed(2)}（<0.75 算閉）　嘴巴 +${(ff.mouth - race.base.mouth).toFixed(2)}（>0.13）　歪頭 ${Math.abs(ff.roll - race.base.roll).toFixed(0)}°（>15）　笑 ${ff.happy.toFixed(2)}（>0.7）　像車主 ${mine.toFixed(2)}（<${OWNER_PLAY}）`;
        if (mine > OWNER_PLAY) { race.hit = 0; say(`你不是 ${my.name}！車子不聽你的`); return; }
        if (now < race.cool || now - race.t0 >= RACE_MS) return;
        if (race.face.ok(ff, race.base)) race.hit++; else race.hit = 0;
        if (race.hit >= 2) {
            // 做對了：車子往前衝一步，換下一個表情
            race.n++; myTotal++; renderMy();
            sendCar('go');
            tone(880, 0, 0.06, 'square', 0.05); tone(1320, 0.07, 0.08, 'square', 0.05);
            bigNum(String(race.n), 'small');
            say('照左邊的梗圖做表情，做對車子就衝！');
            race.cool = now + 400;
            nextFace();
        }
    }
}
function raceGone(now) {
    if (race.phase === 'play') race.hit = 0;
    if (race.phase === 'count' || race.phase === 'play') return; // 甩頭時臉暫時抓不到不要緊，時間照跑
    history = [];
    if (race.phase === 'wait') return; // 已解鎖：等按開始，人暫時離開也不取消
    if (now - lastSeen > LEAVE_MS && race.phase !== 'idle') {
        race = { phase: 'idle' };
        ringState(); $('raceStart').hidden = true;
        say('坐到鏡頭前面，讓車子認出你');
    } else if (race.phase === 'idle') ringState();
}
// 開始：學生按畫面上的「開始」，或老師的起跑器（轉接板送來 start），兩個都可以
function raceStart() {
    if (mode !== 'race') return;
    if (regState || !$('reg').hidden) return toast('先把登記做完');
    if (race.phase === 'wait') startRace();
    else if (race.phase === 'idle') toast('還沒認出你，先坐到鏡頭前面');
}
$('raceStart').onclick = raceStart;
// 在家把車直接插電腦測試、沒有起跑器時：按 Shift + S 開始
document.addEventListener('keydown', (e) => { if (e.shiftKey && e.code === 'KeyS') raceStart(); });
// 調門檻用：按 Shift + D 在畫面下方顯示比賽中每個表情的數值
let debugOn = false;
document.addEventListener('keydown', (e) => {
    if (!(e.shiftKey && e.code === 'KeyD')) return;
    debugOn = !debugOn;
    let el = $('dbg');
    if (!el) { el = document.createElement('div'); el.id = 'dbg'; el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:#000c;color:#fff;font:14px/1.4 monospace;padding:6px 10px;border-radius:6px'; document.body.appendChild(el); }
    el.hidden = !debugOn; el.textContent = debugOn ? '比賽開始後會顯示數值' : '';
});
async function startRace() {
    myTotal = 0; renderMy();
    race = { phase: 'count', feats: [], n: 0, cool: 0 };
    $('raceStart').hidden = true;
    ringState('ok');
    say('看正前方，準備！');
    sendCar('count');
    const me = race;
    for (const n of ['3', '2', '1']) { if (race !== me) return; bigNum(n); tone(660, 0, 0.12, 'sine', 0.08); await wait(1000); }
    if (race !== me) return; // 倒數中被中斷（例如轉接板斷線）
    const f = race.feats.slice(-6);
    const mean = (k) => f.reduce((a, v) => a + v[k], 0) / f.length;
    race.base = f.length ? { mouth: mean('mouth'), eye: mean('eye'), roll: mean('roll') } : { mouth: 0.02, eye: 0.3, roll: 0 };
    race.phase = 'play'; race.t0 = performance.now();
    bigNum('0', 'small'); tone(990, 0, 0.3, 'sine', 0.08);
    say('照左邊的梗圖做表情，做對車子就衝！');
    nextFace();
    ringState();
    const lit = new Array(TICKS).fill(true);
    const timer = setInterval(() => {
        const left = 1 - (performance.now() - race.t0) / RACE_MS;
        for (let k = 0; k < TICKS; k++) lit[k] = k / TICKS < left;
        paintTicks(lit);
        if (race.phase !== 'play') { clearInterval(timer); return; }
        if (left <= 0) { clearInterval(timer); endRace(); return; }
        const faceLeft = 1 - (performance.now() - race.faceT) / (skipSec * 1000);
        $('skipBar').style.width = Math.max(0, faceLeft) * 100 + '%';
        if (faceLeft <= 0) { nextFace(); tone(440, 0, 0.08, 'triangle', 0.06); say('太難了沒關係，換一題！'); }
    }, 100);
}
function endRace() {
    const n = race.n;
    race = { phase: 'wait' };
    history = [];
    sendCar('end');
    showPrompt('');
    tone(523, 0, 0.15, 'sine', 0.08); tone(392, 0.18, 0.3, 'sine', 0.08);
    paintTicks(null); ringState('ok');
    bigNum(String(n));
    say(`時間到！${my.name} 走了 ${n} 步`);
    $('raceStart').hidden = false;
    renderMy();
    setTimeout(() => { if (race.phase === 'wait') bigNum(''); }, 2500);
}

function lockAnim(ok, then) {
    showing = true;
    const lock = $('lock');
    $('cam').classList.add('dim');
    ringState(ok ? 'ok' : 'no');
    lock.setAttribute('class', 'lock show');
    say(ok ? '解鎖！' : '鎖住了！');
    setTimeout(() => lock.setAttribute('class', 'lock show ' + (ok ? 'open' : 'fail')), 250);
    setTimeout(() => { lock.setAttribute('class', 'lock'); $('cam').classList.remove('dim'); then(); }, 1300);
}

function decide(id, r) {
    const car = cars[sel];
    if (!car.name) { say(`${car.no} 號車還沒有主人，先按右邊的「登記」`); return; }
    if (id === sel) {
        sendCar(`${car.no}:own:${car.name}`);
        lockAnim(true, () => showResult('own', car.ava, '解鎖成功', `歡迎回來 ${car.name}！`, `${car.no} 號車準備出發`));
        sfx.own();
    } else if (id >= 0) {
        const who = cars[id];
        sendCar(`${car.no}:bad:${who.name}`);
        lockAnim(false, () => showResult('bad', who.ava, '不是車主', `${who.name}？`, `你不是 ${car.name} 啦，想偷開喔`));
        sfx.bad();
    } else {
        const pic = snap(r);
        sendCar(`${car.no}:bad:`);
        lockAnim(false, () => showResult('bad', pic, '陌生人', '你是誰？', `${car.no} 號車不認識你`));
        sfx.bad();
    }
}

// ---------- 登記 ----------
function openReg(i) {
    if ($('startBox').hidden === false) return toast('先按「打開鏡頭」');
    regState = null;
    if (mode === 'race') { race = { phase: 'idle' }; history = []; $('raceStart').hidden = true; bigNum(''); }
    $('regTitle').textContent = i === 'my' ? `登記 ${my.no} 號車的主人` : `登記 ${cars[i].no} 號車的主人`;
    $('regName').value = tgt(i).name;
    $('regHint').textContent = mode === 'race' ? '英文暱稱' : '英文暱稱（會跑在車子的燈上）';
    $('regCount').textContent = '';
    $('regGo').disabled = false;
    $('reg').hidden = false;
    $('reg').dataset.i = i;
    showPanel();
    setTimeout(() => $('regName').focus(), 50);
}
function closeReg() {
    if (regState && !regState.done && mode !== 'race') sendCar(`${tgt(regState.i).no}:zz`);
    regState = null; paintTicks(null); $('reg').hidden = true; showPanel();
}
$('regCancel').onclick = closeReg;
$('regName').oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
$('regGo').onclick = () => {
    const name = $('regName').value.trim();
    if (!name) return toast('先打英文暱稱');
    const i = $('reg').dataset.i === 'my' ? 'my' : +$('reg').dataset.i;
    $('regGo').disabled = true;
    $('regCount').textContent = '0%';
    regState = { i, name, got: [], ava: '', base: null, baseN: [], lit: new Array(TICKS).fill(false), last: 0, mask: -1, until: performance.now() + 30000 };
    ringState(); paintTicks(null);
    say('把臉放進圓圈裡，看正前方');
    if (mode !== 'race') sendCar(`${tgt(i).no}:reg:0`);
};
function collect(r, now, small) {
    const s = regState;
    if (!s.done) {
        if (small) { say('坐近一點'); }
        else if (r) {
            const d = headDir(r);
            if (!s.base) {
                // 先看正前方一下，記下「正面」的樣子
                s.baseN.push(d);
                if (s.baseN.length >= 4) {
                    s.base = { x: s.baseN.reduce((a, v) => a + v.x, 0) / 4, y: s.baseN.reduce((a, v) => a + v.y, 0) / 4 };
                    s.got.push(Array.from(r.descriptor));
                    s.ava = snap(r);
                    say('慢慢轉動頭部，把圓圈畫完');
                }
            } else {
                // 畫面是鏡像，所以往畫面右邊轉＝鼻尖在原始影像往左
                const dx = -(d.x - s.base.x) / 0.07, dy = (d.y - s.base.y) / 0.05;
                const mag = Math.hypot(dx, dy);
                let added = 0;
                if (mag > 1) {
                    const ang = Math.atan2(dy, dx) + Math.PI / 2;          // 0 = 正上方，順時針
                    const k0 = Math.round(((ang / (Math.PI * 2)) * TICKS + TICKS) % TICKS);
                    const spread = Math.min(5, 2 + Math.floor(mag));
                    for (let dk = -spread; dk <= spread; dk++) {
                        const k = (k0 + dk + TICKS) % TICKS;
                        if (!s.lit[k]) { s.lit[k] = true; added++; }
                    }
                }
                if (added && now - s.last > 200 && s.got.length < MAX_SAMPLES) { s.last = now; s.got.push(Array.from(r.descriptor)); }
                paintTicks(s.lit);
                const pct = s.lit.filter(Boolean).length / TICKS;
                $('regCount').textContent = Math.round(pct * 100) + '%';
                const m = ledMask(s.lit);
                if (m !== s.mask && mode !== 'race') { s.mask = m; sendCar(`${tgt(s.i).no}:reg:${m}`); }
                if (pct >= 0.85 && s.got.length >= 6) return finishReg();
            }
        }
    }
    if (!s.done && now > s.until) {
        const pct = s.lit.filter(Boolean).length / TICKS;
        if (pct >= 0.5 && s.got.length >= 6) return finishReg();
        regState = null;
        paintTicks(null);
        $('regGo').disabled = false;
        $('regCount').textContent = '';
        if (mode !== 'race') sendCar(`${tgt(s.i).no}:zz`);
        toast('沒畫完，坐近一點、燈打亮，再慢慢轉一次');
        say('再試一次：按「開始掃描」');
    }
}
function finishReg() {
    const s = regState;
    s.done = true;
    const no = tgt(s.i).no;
    if (s.i === 'my') {
        my = { no, name: s.name, ava: s.ava, desc: s.got }; saveMy();
    } else {
        cars[s.i] = { no, name: s.name, ava: s.ava, desc: s.got };
        // 同一個人不能同時是兩台車的主人：舊的那台清掉
        cars.forEach((c, j) => { if (j !== s.i && c.name === s.name) cars[j] = { no: c.no, name: '', ava: '', desc: [] }; });
        save();
        sendCar(`${no}:ok:${s.name}`);
    }
    sfx.done();
    ringState('ok');
    $('cam').classList.add('dim');
    $('check').setAttribute('class', 'check show');
    say(`${no} 號車記住 ${s.name} 了`);
    setTimeout(() => {
        $('check').setAttribute('class', 'check');
        $('cam').classList.remove('dim');
        ringState(); paintTicks(null);
        closeReg();
        lastFired = null; history = []; asleep = true;
        if (s.i === 'my') { renderMy(); race = { phase: 'idle' }; say('坐好看鏡頭，車子認出你就解鎖'); return; }
        sel = s.i;
        renderCars(); updateTarget();
        say('離開鏡頭再坐回來，看車子認不認得你');
    }, 2200);
}
$('resetBtn').onclick = () => {
    if (!confirm('確定要把所有車主都清掉嗎？')) return;
    localStorage.removeItem(KEY);
    cars = load(); sel = 0; lastFired = null;
    renderCars(); updateTarget();
};

// ---------- 畫面 ----------
// 跟目前這台車主人有多像（0～100%），偷車的人可以看自己差多少
function showSim(dist) {
    const car = cars[sel];
    const el = $('sim');
    if (dist == null || !car.name || dist >= 9) { el.hidden = true; return; }
    const pct = Math.round(Math.max(0, Math.min(1, (0.75 - dist) / (0.75 - 0.3))) * 100);
    el.hidden = false;
    $('simName').textContent = car.name;
    $('simPct').textContent = pct + '%';
    $('simBar').style.width = pct + '%';
    $('simBar').className = dist < SAME ? 'ok' : dist > STRANGER ? 'no' : '';
}
function say(t) { $('say').textContent = t; }
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function drawBox(r) {
    overlay.width = video.videoWidth; overlay.height = video.videoHeight;
    octx.clearRect(0, 0, overlay.width, overlay.height);
    if (!r) return;
    const b = r.detection.box;
    octx.strokeStyle = '#ffd23d'; octx.lineWidth = 7; octx.lineCap = 'round';
    const L = b.width * 0.25;
    octx.beginPath();
    for (const [x, y, dx, dy] of [[b.x, b.y, 1, 1], [b.x + b.width, b.y, -1, 1], [b.x, b.y + b.height, 1, -1], [b.x + b.width, b.y + b.height, -1, -1]]) {
        octx.moveTo(x, y + dy * L); octx.lineTo(x, y); octx.lineTo(x + dx * L, y);
    }
    octx.stroke();
}
// 從鏡頭裁一張臉當頭像（鏡像，跟畫面看到的一樣）
function snap(r) {
    const b = r.detection.box, pad = b.width * 0.35;
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d');
    g.translate(160, 0); g.scale(-1, 1);
    g.drawImage(video, b.x - pad, b.y - pad * 1.2, b.width + pad * 2, b.height + pad * 2, 0, 0, 160, 160);
    return c.toDataURL('image/jpeg', 0.8);
}
function showResult(kind, ava, tag, big, small) {
    showing = true;
    const el = $('result');
    el.className = 'result ' + kind;
    const face = $('resFace');
    face.style.backgroundImage = ava ? `url(${ava})` : '';
    face.textContent = ava ? '' : '?';
    $('resTag').textContent = tag; $('resBig').textContent = big; $('resSmall').textContent = small;
    el.hidden = false;
    say(kind === 'own' ? '車子認得你！' : '車子不讓你開！');
    setTimeout(() => { el.hidden = true; showing = false; history = []; ringState(); }, SHOW_MS);
}
renderCars();
updateTarget();
// 上課都用表情賽車，一打開就切過去；解鎖模式按上面的按鈕還是能用
document.querySelector('#modes [data-m=race]').click();
say('先按「打開鏡頭」');
