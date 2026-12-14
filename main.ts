// Byte-scan hash table top-10 word frequency.
// Single pass over the input Buffer; words are never materialized as
// strings except the final <=10 answers. Counts live in a custom
// open-addressing hash table backed by typed arrays, keyed by
// (hash, length) with a full byte compare for words over 5 letters,
// and the top 10 are picked by a count threshold plus a bounded
// lexicographic max-heap over the tied-at-threshold group.
const fs = require('fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let name = '';
const files = fs.readdirSync(inDir);
for (let i = 0; i < files.length; i++) {
  if (files[i].endsWith('.in')) { name = files[i]; break; }
}
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// Power-of-two capacity sized from input length; grows at load > 0.7.
let cap = 1024;
while (cap < n / 32) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap);   // offset of first occurrence
let hashes = new Uint32Array(cap);  // mixed hash, 0 = empty slot
let counts = new Uint32Array(cap);  // occurrence count (no 16-bit cap)
let lens = new Int32Array(cap);     // word length
let distinct = 0;
const occ = [];                     // occupied slot indices

function grow() {
  const oStarts = starts, oHashes = hashes, oCounts = counts, oLens = lens;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap);
  hashes = new Uint32Array(cap);
  counts = new Uint32Array(cap);
  lens = new Int32Array(cap);
  for (let j = 0; j < occ.length; j++) {
    const os = occ[j];
    const h = oHashes[os];
    let s = h & mask;
    while (hashes[s] !== 0) s = (s + 1) & mask;
    hashes[s] = h;
    starts[s] = oStarts[os];
    counts[s] = oCounts[os];
    lens[s] = oLens[os];
    occ[j] = s;
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; } // any non a-z byte separates
  const start = i;
  let h = 0;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = (h * 37 + c) | 0;
    i++;
  }
  const len = i - start;
  // Bijective final mix so low bits (slot index) are well spread.
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  const hu = (h >>> 0) || 0x9e3779b9; // 0 is the empty sentinel
  let s = hu & mask;
  for (;;) {
    const hh = hashes[s];
    if (hh === 0) {
      hashes[s] = hu;
      starts[s] = start;
      counts[s] = 1;
      lens[s] = len;
      occ.push(s);
      distinct++;
      if (distinct > cap * 0.7) grow();
      break;
    }
    if (hh === hu && lens[s] === len) {
      // For len <= 5 the base-37 hash (digits 97..122, multiplier > 25)
      // is injective at fixed length and the mix is bijective, so a
      // (hash, len) hit is already a full match. Longer words get a
      // full byte compare, so hash collisions can never merge words.
      let eq = len <= 5;
      if (!eq) {
        eq = true;
        const ss = starts[s];
        for (let k = 0; k < len; k++) {
          if (buf[ss + k] !== buf[start + k]) { eq = false; break; }
        }
      }
      if (eq) { counts[s]++; break; }
    }
    s = (s + 1) & mask;
  }
}

function lexCmp(a, b) {
  const la = lens[a], lb = lens[b], sa = starts[a], sb = starts[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d) return d;
  }
  return la - lb; // prefix word first
}

let out = '';
if (distinct > 0) {
  let chosen;
  if (distinct <= 10) {
    chosen = occ;
  } else {
    // 10th-largest count = threshold.
    const t = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let j = 0; j < occ.length; j++) {
      const c = counts[occ[j]];
      if (c > t[9]) {
        let k = 9;
        while (k > 0 && t[k - 1] < c) { t[k] = t[k - 1]; k--; }
        t[k] = c;
      }
    }
    const thr = t[9];
    const higher = [];
    for (let j = 0; j < occ.length; j++) {
      if (counts[occ[j]] > thr) higher.push(occ[j]);
    }
    // From the (possibly huge) count == thr tie group keep only the
    // lexicographically smallest k in a bounded max-heap; never sort
    // or materialize the whole tie group.
    const k = 10 - higher.length;
    const heap = [];
    for (let j = 0; j < occ.length; j++) {
      const s = occ[j];
      if (counts[s] !== thr) continue;
      if (heap.length < k) {
        heap.push(s);
        let x = heap.length - 1;
        while (x > 0) {
          const p = (x - 1) >> 1;
          if (lexCmp(heap[x], heap[p]) > 0) {
            const tmp = heap[x]; heap[x] = heap[p]; heap[p] = tmp; x = p;
          } else break;
        }
      } else if (k > 0) {
        const top = heap[0];
        const fb = buf[starts[s]], tb = buf[starts[top]];
        if (fb < tb || (fb === tb && lexCmp(s, top) < 0)) {
          heap[0] = s;
          let x = 0;
          for (;;) {
            const l = x * 2 + 1, r = l + 1;
            let m = x;
            if (l < heap.length && lexCmp(heap[l], heap[m]) > 0) m = l;
            if (r < heap.length && lexCmp(heap[r], heap[m]) > 0) m = r;
            if (m === x) break;
            const tmp = heap[x]; heap[x] = heap[m]; heap[m] = tmp; x = m;
          }
        }
      }
    }
    chosen = higher.concat(heap);
  }
  chosen.sort((a, b) => (counts[b] - counts[a]) || lexCmp(a, b));
  for (let j = 0; j < chosen.length; j++) {
    const s = chosen[j];
    out += buf.toString('latin1', starts[s], starts[s] + lens[s]) +
      ' ' + counts[s] + '\n';
  }
}

fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
