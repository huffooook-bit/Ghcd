// Đọc file model nhị phân .rbxm của Roblox -> cây node dạng {cls, props, kids}
// props dùng cùng tên với .rbxmx: CFrame=[x,y,z] + CFrame_R=[9 số], size/Size=[x,y,z], Color3uint8=0xRRGGBB, Material=số enum ...
import zlib from "node:zlib";

const MAX_INSTANCES = 3000;
const SPECIAL_ROT = {
  0x02: [1,0,0, 0,1,0, 0,0,1], 0x03: [1,0,0, 0,0,-1, 0,1,0], 0x05: [1,0,0, 0,-1,0, 0,0,-1], 0x06: [1,0,0, 0,0,1, 0,-1,0],
  0x07: [0,1,0, 1,0,0, 0,0,-1], 0x09: [0,0,1, 1,0,0, 0,1,0], 0x0a: [0,-1,0, 1,0,0, 0,0,1], 0x0c: [0,0,-1, 1,0,0, 0,-1,0],
  0x0d: [0,1,0, 0,0,1, 1,0,0], 0x0e: [0,0,-1, 0,1,0, 1,0,0], 0x10: [0,-1,0, 0,0,-1, 1,0,0], 0x11: [0,0,1, 0,-1,0, 1,0,0],
  0x14: [-1,0,0, 0,1,0, 0,0,-1], 0x15: [-1,0,0, 0,0,1, 0,1,0], 0x17: [-1,0,0, 0,-1,0, 0,0,1], 0x18: [-1,0,0, 0,0,-1, 0,-1,0],
  0x19: [0,1,0, -1,0,0, 0,0,1], 0x1b: [0,0,-1, -1,0,0, 0,1,0], 0x1c: [0,-1,0, -1,0,0, 0,0,-1], 0x1e: [0,0,1, -1,0,0, 0,-1,0],
  0x1f: [0,1,0, 0,0,-1, -1,0,0], 0x20: [0,0,1, 0,1,0, -1,0,0], 0x22: [0,-1,0, 0,0,1, -1,0,0], 0x23: [0,0,-1, 0,-1,0, -1,0,0]
};
export const _SPECIAL_ROT = SPECIAL_ROT;

export function lz4Block(src, outLen) {
  const out = Buffer.alloc(outLen);
  let i = 0, o = 0;
  while (i < src.length) {
    const token = src[i++];
    let lit = token >> 4;
    if (lit === 15) { let b; do { b = src[i++]; lit += b; } while (b === 255); }
    if (o + lit > outLen) throw new Error("LZ4: dữ liệu vượt kích thước");
    src.copy(out, o, i, i + lit); i += lit; o += lit;
    if (i >= src.length) break;
    const off = src[i] | (src[i + 1] << 8); i += 2;
    let ml = token & 15;
    if (ml === 15) { let b; do { b = src[i++]; ml += b; } while (b === 255); }
    ml += 4;
    if (!off || off > o || o + ml > outLen) throw new Error("LZ4: tham chiếu không hợp lệ");
    for (let k = 0; k < ml; k++) { out[o] = out[o - off]; o++; }
  }
  if (o !== outLen) throw new Error("LZ4: thiếu dữ liệu");
  return out;
}

function chunkData(buf, clen, ulen) {
  if (clen === 0) return buf.subarray(0, ulen);
  if (buf[0] === 0x28 && buf[1] === 0xb5 && buf[2] === 0x2f && buf[3] === 0xfd) {
    if (!zlib.zstdDecompressSync) throw new Error("Chunk nén zstd, cần Node 22.15+");
    return zlib.zstdDecompressSync(buf);
  }
  return lz4Block(buf, ulen);
}

class Reader {
  constructor(buf) { this.b = buf; this.o = 0; this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); }
  u8() { return this.b[this.o++]; }
  u32() { const v = this.dv.getUint32(this.o, true); this.o += 4; return v; }
  f32() { const v = this.dv.getFloat32(this.o, true); this.o += 4; return v; }
  f64() { const v = this.dv.getFloat64(this.o, true); this.o += 8; return v; }
  str() { const n = this.u32(); if (this.o + n > this.b.length) throw new Error("chuỗi vượt dữ liệu"); const s = this.b.toString("utf8", this.o, this.o + n); this.o += n; return s; }
  raw(n) { const v = this.b.subarray(this.o, this.o + n); this.o += n; return v; }
  words(n) {   // n số 32-bit, byte xen kẽ (byte cao trước)
    const b = this.b, o = this.o, out = new Array(n);
    if (o + 4 * n > b.length) throw new Error("mảng vượt dữ liệu");
    for (let i = 0; i < n; i++) out[i] = ((b[o + i] << 24) | (b[o + n + i] << 16) | (b[o + 2 * n + i] << 8) | b[o + 3 * n + i]) >>> 0;
    this.o += 4 * n; return out;
  }
  ints(n) { return this.words(n).map((v) => ((v >>> 1) ^ -(v & 1)) | 0); }
  floats(n) {
    const dv = new DataView(new ArrayBuffer(4));
    return this.words(n).map((v) => { dv.setUint32(0, ((v >>> 1) | (v << 31)) >>> 0); return dv.getFloat32(0); });
  }
  refs(n) { let acc = 0; return this.ints(n).map((d) => (acc += d)); }
}

export function parseRbxm(buf) {
  if (buf.toString("latin1", 0, 8) !== "<roblox!") throw new Error("Không phải file .rbxm");
  let o = 16;
  const classCount = buf.readInt32LE(o), instCount = buf.readInt32LE(o + 4);
  if (instCount > MAX_INSTANCES * 20) throw new Error("Model quá lớn");
  o = 32;
  const classes = new Map(), inst = new Map(), parents = [];
  while (o + 16 <= buf.length) {
    const name = buf.toString("latin1", o, o + 4), clen = buf.readUInt32LE(o + 4), ulen = buf.readUInt32LE(o + 8);
    o += 16;
    const payloadLen = clen === 0 ? ulen : clen;
    const payload = buf.subarray(o, o + payloadLen); o += payloadLen;
    if (name.startsWith("END")) break;
    if (!["INST", "PROP", "PRNT"].includes(name)) continue;
    const r = new Reader(chunkData(payload, clen, ulen));

    if (name === "INST") {
      const id = r.u32(), cls = r.str(); r.u8();
      const n = r.u32(), refs = r.refs(n);
      classes.set(id, { cls, refs });
      for (const ref of refs) inst.set(ref, { cls, props: {}, kids: [] });
      if (inst.size > MAX_INSTANCES * 20) throw new Error("Model quá lớn");
    } else if (name === "PROP") {
      const c = classes.get(r.u32()); if (!c) continue;
      const pname = r.str(), type = r.u8(), n = c.refs.length;
      let vals = null;
      try {
        switch (type) {
          case 1: vals = Array.from({ length: n }, () => r.str()); break;
          case 2: vals = Array.from({ length: n }, () => r.u8() !== 0); break;
          case 3: vals = r.ints(n); break;
          case 4: vals = r.floats(n); break;
          case 5: vals = Array.from({ length: n }, () => r.f64()); break;
          case 11: case 18: vals = r.words(n); break;
          case 12: { const R = r.floats(n), G = r.floats(n), B = r.floats(n); vals = R.map((_, i) => ((Math.round(R[i] * 255) << 16) | (Math.round(G[i] * 255) << 8) | Math.round(B[i] * 255)) >>> 0); break; }
          case 14: { const X = r.floats(n), Y = r.floats(n), Z = r.floats(n); vals = X.map((_, i) => [X[i], Y[i], Z[i]]); break; }
          case 16: {
            const rots = [];
            for (let i = 0; i < n; i++) {
              const id = r.u8();
              if (id === 0) rots.push(Array.from({ length: 9 }, () => r.f32()));
              else rots.push(SPECIAL_ROT[id] || [1, 0, 0, 0, 1, 0, 0, 0, 1]);
            }
            const X = r.floats(n), Y = r.floats(n), Z = r.floats(n);
            vals = X.map((_, i) => ({ p: [X[i], Y[i], Z[i]], R: rots[i] })); break;
          }
          case 19: vals = r.refs(n); break;
          case 26: { const R = r.raw(n), G = r.raw(n), B = r.raw(n); vals = Array.from({ length: n }, (_, i) => (R[i] << 16) | (G[i] << 8) | B[i]); break; }
          default: vals = null;
        }
      } catch { vals = null; }
      if (!vals) continue;
      c.refs.forEach((ref, i) => {
        const it = inst.get(ref); if (!it) return;
        const v = vals[i];
        if (type === 16) { it.props[pname] = v.p; it.props[pname + "_R"] = v.R; }
        else it.props[pname] = v;
      });
    } else {
      r.u8(); const n = r.u32(), kids = r.refs(n), pars = r.refs(n);
      kids.forEach((k, i) => parents.push([k, pars[i]]));
    }
  }
  const roots = [];
  for (const [k, p] of parents) {
    const it = inst.get(k); if (!it) continue;
    const par = p === -1 ? null : inst.get(p);
    (par ? par.kids : roots).push(it);
  }
  if (!roots.length) throw new Error("File không có object nào");
  let count = 0;
  const trim = (n) => { n.kids = n.kids.filter(() => ++count <= MAX_INSTANCES); n.kids.forEach(trim); };
  roots.forEach((n) => { count++; trim(n); });
  return roots;
}
