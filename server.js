// Server 2v2: tự tính di chuyển, máu, thắng thua, rank. Máy người chơi CHỈ gửi nút bấm.
const net = require('net'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 7777;
const DB = path.join(process.env.DATA_DIR || '.', 'rank.json');
const DT = 1 / 30, W = 1280;
const SWORD = { speed: 230, range: 72, dmg: 14, cd: .85 }, MACE = { speed: 200, range: 74, dmg: 20, cd: 1.15 };
const KIT = [SWORD, MACE, SWORD, MACE];
let db = {};
try { db = JSON.parse(fs.readFileSync(DB)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const save = () => { fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB); };
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const side = i => (i < 2 ? 0 : 1);
const send = (c, m) => { if (c && !c.sock.destroyed) c.sock.write(m + '\n'); };
const queue = [], matches = new Set();

function newRound(m) {
  m.p = [.2, .1, .8, .9].map((x, i) => ({ x: W * x, y: 0, vy: 0, z: .5, hp: 100, cd: 0, swing: 0, kb: 0, face: side(i) ? -1 : 1 }));
  m.state = 'C'; m.timer = 3;
}
function startMatch() {
  const cs = queue.splice(0, 4);
  const slot = [null, null, null, null];
  cs.forEach((c, k) => { slot[[0, 2, 1, 3][k]] = c; });
  const m = { slot, vong: 1, score: [0, 0], bot: [0, 0, 0, 0] };
  cs.forEach(c => { c.match = m; c.in = { mv: 0, dz: 0, jump: 0, atk: 0 }; send(c, `M ${slot.indexOf(c)}`); });
  newRound(m); matches.add(m);
}
function botInput(m, i) {
  const a = m.p[i];
  const foes = m.p.filter((f, k) => side(k) !== side(i) && f.hp > 0);
  if (!foes.length) return { mv: 0, dz: 0, jump: 0, atk: 0 };
  const f = foes.reduce((x, y) => (Math.abs(x.x - a.x) < Math.abs(y.x - a.x) ? x : y));
  const d = f.x - a.x;
  a.face = d > 0 ? 1 : -1;
  return {
    mv: Math.abs(d) > KIT[i].range * .75 ? Math.sign(d) : 0, dz: clamp((f.z - a.z) * 5, -.7, .7), jump: 0,
    atk: Math.abs(d) < KIT[i].range && Math.random() < .08 ? 1 : 0,
    block: f.swing > .37 && Math.abs(d) < KIT[i].range + 10 && Math.random() < .12 ? 1 : 0,
  };
}
function hit(m, i) {
  const a = m.p[i];
  m.p.forEach((b, j) => {
    const d = (b.x - a.x) * a.face;
    if (side(i) === side(j) || b.hp <= 0 || d <= -10 || d >= KIT[i].range || Math.abs(b.y - a.y) >= 60 || Math.abs(b.z - a.z) >= .3) return;
    const blocked = b.block && (a.x - b.x) * b.face >= 0;        // chỉ đỡ được đòn từ phía trước
    const dmg = blocked ? Math.round(KIT[i].dmg * .2) : KIT[i].dmg;
    b.hp = Math.max(0, b.hp - dmg);
    b.kb = a.face * (10 + dmg) * 14;
    if (b.y <= 0 && !blocked) b.vy = 140;
    m.slot.forEach(c => send(c, `K ${i} ${j} ${b.hp}`));
  });
}
function finish(m) {
  m.slot.forEach((c, i) => {
    if (!c) return;
    const s = side(i), mine = m.score[s], other = m.score[1 - s];
    // có máy đánh thế ở phe địch thì thắng được ít điểm hơn (chống cày rank)
    const human = m.slot.some((o, k) => o && side(k) !== s);
    const delta = mine > other ? (human ? 30 : 10) : mine < other ? -15 : 0;
    const u = db[c.id];
    const old = u.pts; u.pts = Math.max(0, u.pts + delta);
    send(c, `E ${u.pts - old} ${u.pts}`); c.match = null;
  });
  save(); matches.delete(m);
}
function step(m) {
  m.timer -= DT;
  if (m.state === 'C') { if (m.timer <= 0) { m.state = 'F'; m.timer = 45; } }
  else if (m.state === 'R') {
    if (m.timer <= 0) { if (m.vong >= 5) return finish(m); m.vong++; newRound(m); }
  } else {
    m.p.forEach((a, i) => {
      a.x = clamp(a.x + a.kb * DT, 50, W - 50); a.kb *= Math.exp(-14 * DT);
      if (a.hp <= 0) return;
      const c = m.slot[i], inp = c ? c.in : botInput(m, i), k = KIT[i];
      const before = a.swing;
      a.cd -= DT; a.swing = Math.max(0, a.swing - DT / (k.cd - .05));
      if (before > .54 && a.swing <= .54) a.kb += a.face * 320;
      if (before > .37 && a.swing <= .37) hit(m, i);
      a.block = !!inp.block && a.swing <= 0 && a.y <= 0;
      if (inp.mv) { if (c) a.face = inp.mv; a.x = clamp(a.x + inp.mv * k.speed * (a.swing > 0 || a.block ? .35 : 1) * DT, 50, W - 50); }
      a.z = clamp(a.z + inp.dz * 1.3 * DT, 0, 1);
      if (inp.jump && !a.block && a.y <= 0) a.vy = 430;
      a.vy -= 1200 * DT; a.y = Math.max(0, a.y + a.vy * DT); if (a.y <= 0) a.vy = 0;
      if (inp.atk && !a.block && a.cd <= 0) { a.cd = k.cd; a.swing = 1; }
      if (c) { c.in.atk = 0; c.in.jump = 0; }
    });
    const h0 = m.p[0].hp + m.p[1].hp, h1 = m.p[2].hp + m.p[3].hp;
    if (h0 <= 0 || h1 <= 0 || m.timer <= 0) {
      if (h0 !== h1) m.score[h0 > h1 ? 0 : 1]++;
      m.state = 'R'; m.timer = 3;
    }
  }
  const snap = `S ${m.state} ${Math.ceil(m.timer)} ${m.vong} ${m.score[0]} ${m.score[1]} ` +
    m.p.map(a => [a.x | 0, a.y | 0, a.z.toFixed(2), a.face, a.hp, a.block ? '-1' : a.swing.toFixed(2)].join(',')).join(' ');
  m.slot.forEach(c => send(c, snap));
}
function handle(c, line) {
  const [cmd, ...v] = line.trim().split(' ');
  if (cmd === 'H' && !c.id) {                    // đăng nhập bằng mã bí mật do server cấp
    let token = v[0];
    if (!token || !db[hash(token)]) {
      token = crypto.randomBytes(24).toString('hex');
      db[hash(token)] = { pts: 0 }; save();
    }
    const id = hash(token);
    if ([...clients].some(o => o.id === id)) return c.sock.destroy();   // 1 tài khoản 1 kết nối
    c.id = id; send(c, `T ${token} ${db[id].pts}`);
  } else if (cmd === 'Q' && c.id && !c.match && !queue.includes(c)) {
    queue.push(c); c.since = Date.now();
  } else if (cmd === 'I' && c.match && (v.length === 4 || v.length === 5)) {
    const n = v.map(Number);
    if (!n.every(Number.isFinite)) return;
    c.in.mv = Math.sign(n[0]); c.in.dz = clamp(n[1], -1, 1);
    if (n[2] === 1) c.in.jump = 1;
    if (n[3] === 1) c.in.atk = 1;
    c.in.block = n[4] === 1 ? 1 : 0;
  }
}
const clients = new Set();
net.createServer(sock => {
  if (clients.size >= 200) return sock.destroy();
  const c = { sock, id: null, match: null, buf: '', msgs: 0 };
  clients.add(c);
  sock.setEncoding('utf8'); sock.setNoDelay(true); sock.setTimeout(60000, () => sock.destroy());
  sock.on('data', d => {
    c.buf += d;
    if (c.buf.length > 4096) return sock.destroy();
    const lines = c.buf.split('\n'); c.buf = lines.pop();
    if ((c.msgs += lines.length) > 120) return sock.destroy();       // quá 120 lệnh/giây = spam
    lines.forEach(l => handle(c, l));
  });
  sock.on('error', () => {});
  sock.on('close', () => {
    clients.delete(c);
    const q = queue.indexOf(c); if (q >= 0) queue.splice(q, 1);
    const m = c.match;
    if (m) {                                        // thoát giữa trận: xử thua, máy đánh thế
      m.slot[m.slot.indexOf(c)] = null;
      db[c.id].pts = Math.max(0, db[c.id].pts - 15); save();
      if (!m.slot.some(Boolean)) matches.delete(m);
    }
  });
}).listen(PORT, '0.0.0.0', () => console.log('listening', PORT));
setInterval(() => clients.forEach(c => (c.msgs = 0)), 1000);
setInterval(() => {
  while (queue.length >= 4 || (queue.length && Date.now() - queue[0].since > 10000)) startMatch();   // 10s thì ghép với máy
  matches.forEach(step);
}, DT * 1000);
