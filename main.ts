// Fastest Top-10 Word Frequency Sprint (Node 22, standard library only).
//
// Strategy: one pass over the raw input Buffer. Words are never turned into
// strings while counting; a word is just an (offset, length) slice of the
// buffer. Counts live in a custom open-addressing hash table backed by typed
// arrays, so the hot loop allocates nothing per occurrence. Only the final
// (at most ten) answer words are materialised as strings.
//
// Correctness notes:
//  - Any byte outside a-z is a separator, so spaces, tabs, LF, CR and runs
//    of them all work, as do a leading/trailing word with no whitespace.
//  - Counts are Uint32, so counts past 65,535 (up to 131,074) are exact.
//  - No plain-object counter, so the word "constructor" counts normally.
//  - Words are never identified by hash alone: on a (hash, length) hit with
//    length > 5 the full byte slices are compared, so crafted hash
//    collisions (FNV, djb2, sdbm, Murmur, ...) cannot merge distinct words.
//    For length <= 5 the base-37 polynomial below is injective at a fixed
//    length (its value stays under 37^5 < 2^32, so nothing wraps) and the
//    final mix is bijective, hence equal (hash, length) already implies
//    equal bytes there; longer words always get the full comparison.
//  - Ties at the 10th place are resolved by byte order (prefix first),
//    keeping the lexicographically smallest tied words.
// require (not import) so Node's type-stripping runs this as plain
// CommonJS with no module-syntax detection or reparse.
const { readdirSync, readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const names = readdirSync(inDir);
let inName = "";
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith(".in")) { inName = names[i]; break; }
}
if (inName === "") process.exit(0);

const buf = readFileSync(join(inDir, inName));
const n = buf.length;

// ---- hash table over typed arrays -----------------------------------------
// Capacity is a power of two sized from the input length (distinct words
// cannot exceed roughly n/2, and realistically far fewer); it doubles if
// the load factor passes 0.7. A slot is empty iff its count is 0.
let cap = 1024;
while (cap < (n >> 2) && cap < 2097152) cap <<= 1;
let mask = cap - 1;
let starts = new Uint32Array(cap); // byte offset of the word in buf
let hashes = new Uint32Array(cap); // mixed hash of the word
let counts = new Uint32Array(cap); // occurrence count (0 = empty slot)
let lens = new Uint32Array(cap);   // word length in bytes
let distinct = 0;

function grow() {
  const oldStarts = starts, oldHashes = hashes;
  const oldCounts = counts, oldLens = lens, oldCap = cap;
  cap <<= 1;
  mask = cap - 1;
  starts = new Uint32Array(cap);
  hashes = new Uint32Array(cap);
  counts = new Uint32Array(cap);
  lens = new Uint32Array(cap);
  for (let i = 0; i < oldCap; i++) {
    const c = oldCounts[i];
    if (c === 0) continue;
    const h = oldHashes[i];
    let idx = h & mask;
    while (counts[idx] !== 0) idx = (idx + 1) & mask;
    starts[idx] = oldStarts[i];
    hashes[idx] = h;
    counts[idx] = c;
    lens[idx] = oldLens[i];
  }
}

// Byte-order comparison of the words in two slots: letter by letter,
// a word that is a prefix of the other comes first. Returns <0, 0 or >0.
function cmpSlots(a, b) {
  const sa = starts[a], sb = starts[b];
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let i = 0; i < m; i++) {
    const d = buf[sa + i] - buf[sb + i];
    if (d !== 0) return d;
  }
  return la - lb;
}

// ---- single counting pass --------------------------------------------------
// Per-byte base-37 polynomial hash (letter value 1..26) accumulated while
// scanning the word, then a bijective avalanche mix so the low bits used
// for slot selection are well spread even for near-identical long words.
let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let h = 0;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = (Math.imul(h, 37) + (c - 96)) | 0;
    i++;
  }
  const len = i - start;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  const hash = h >>> 0;

  let idx = hash & mask;
  for (;;) {
    const cnt = counts[idx];
    if (cnt === 0) {
      if ((distinct + 1) * 10 > cap * 7) {
        grow();
        idx = hash & mask;
        while (counts[idx] !== 0) idx = (idx + 1) & mask;
      }
      starts[idx] = start;
      hashes[idx] = hash;
      counts[idx] = 1;
      lens[idx] = len;
      distinct++;
      break;
    }
    if (hashes[idx] === hash && lens[idx] === len) {
      if (len <= 5) { counts[idx] = cnt + 1; break; }
      // Full byte comparison: hash equality alone never merges words.
      const s0 = starts[idx];
      let same = true;
      for (let k = 0; k < len; k++) {
        if (buf[s0 + k] !== buf[start + k]) { same = false; break; }
      }
      if (same) { counts[idx] = cnt + 1; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// ---- pick the top 10 -------------------------------------------------------
// First find the 10th-highest count (the threshold) with a tiny sorted
// list; words above it are in, and the remaining places go to the
// lexicographically smallest words tied exactly at the threshold, kept in
// a bounded max-heap (root = largest word currently kept) so a huge tied
// group (e.g. tens of thousands of words occurring 3 times) costs one
// comparison per word instead of a full sort.
const chosen = [];
if (distinct <= 10) {
  for (let s = 0; s < cap; s++) if (counts[s] !== 0) chosen.push(s);
} else {
  const topCounts = []; // up to 10 counts, descending
  for (let s = 0; s < cap; s++) {
    const c = counts[s];
    if (c === 0) continue;
    if (topCounts.length === 10 && c <= topCounts[9]) continue;
    let p = topCounts.length < 10 ? topCounts.length : 9;
    while (p > 0 && topCounts[p - 1] < c) { topCounts[p] = topCounts[p - 1]; p--; }
    topCounts[p] = c;
  }
  const threshold = topCounts[9];
  const tied = [];
  for (let s = 0; s < cap; s++) {
    const c = counts[s];
    if (c > threshold) chosen.push(s);
    else if (c === threshold) tied.push(s);
  }
  const need = 10 - chosen.length;
  const heap = []; // max-heap by word byte order, size <= need
  for (let t = 0; t < tied.length; t++) {
    const s = tied[t];
    if (heap.length < need) {
      heap.push(s);
      let p = heap.length - 1;
      while (p > 0) {
        const parent = (p - 1) >> 1;
        if (cmpSlots(heap[p], heap[parent]) <= 0) break;
        const tmp = heap[p]; heap[p] = heap[parent]; heap[parent] = tmp;
        p = parent;
      }
    } else if (cmpSlots(s, heap[0]) < 0) {
      heap[0] = s;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1, r = l + 1;
        let big = p;
        if (l < heap.length && cmpSlots(heap[l], heap[big]) > 0) big = l;
        if (r < heap.length && cmpSlots(heap[r], heap[big]) > 0) big = r;
        if (big === p) break;
        const tmp = heap[p]; heap[p] = heap[big]; heap[big] = tmp;
        p = big;
      }
    }
  }
  for (let t = 0; t < heap.length; t++) chosen.push(heap[t]);
}

// Final order: count descending, then word ascending in byte order.
chosen.sort((a, b) => (counts[b] - counts[a]) || cmpSlots(a, b));

let out = "";
for (let t = 0; t < chosen.length; t++) {
  const s = chosen[t];
  out += buf.toString("latin1", starts[s], starts[s] + lens[s]) + " " + counts[s] + "\n";
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, inName.slice(0, -3) + ".out"), out);
