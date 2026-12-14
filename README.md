# Byte-Scan Hash Table Top-10 Word Frequency

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/qingwaUU/top10-wordfreq-1051/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/qingwaUU/top10-wordfreq-1051/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636
— least CPU wins. Run with `node main.ts` (Node 22, standard library only);
it reads the only `*.in` file in `$MAKEFUN_INPUT_DIR` (default `/input`) and
writes the matching `*.out` in `$MAKEFUN_OUTPUT_DIR` (default `/output`):
the top 10 distinct lowercase words by count descending, then word
lexicographic ascending, one `<word> <count>` per line.

## How it works

- One pass over the raw input `Buffer`. Any byte outside `a-z` is a
  separator; words are located by offset/length and are never allocated
  as strings while counting (only the final ≤10 answers are materialized).
- Counts live in a custom open-addressing hash table backed by typed
  arrays (`starts`, `hashes`, `counts`, `lens`), power-of-two capacity
  sized from the input length and doubled at load > 0.7, linear probing.
  `counts` is `Uint32Array`, so counts well past 65535 are exact, and
  there is no plain-object counter to trip over words like `constructor`.
- The per-byte hash is base-37 polynomial plus a bijective final mix.
  On a (hash, length) hit, words longer than 5 letters get a full byte
  compare against the first occurrence, so crafted hash collisions can
  never merge distinct words. For length ≤ 5 the base-37 hash is
  injective at fixed length (multiplier > digit spread) and the mix is
  bijective, so the hit is already a proof of equality.
- Top-10 selection finds the 10th-largest count as a threshold, takes
  every word above it, and keeps only the lexicographically smallest
  few of the (possibly huge) tied-at-threshold group in a bounded
  max-heap comparing byte slices in place — the tie group is never
  sorted or materialized. The final ≤10 are sorted by count desc,
  word asc (prefix word first).

## Benchmarks

Measured locally (median of 11 in-process repeats of the same
algorithm, after 2 warm-ups; outputs verified identical across all
three implementations on every shape):

| shape | this entry | slice+Map | regex+Map |
| --- | --- | --- | --- |
| practice 1.37 MB | 14.2 ms | 44.9 ms | 66.3 ms |
| many-distinct 3.00 MB | 202.0 ms | 240.7 ms | 239.4 ms |
| few-distinct 3.00 MB | 21.3 ms | 65.7 ms | 112.0 ms |

## Correctness

Verified byte-exact on 56 cases: the 4 kit reference outputs
(ex1/ex2/ex3/p1), 12 edge inputs (empty, whitespace-only, single word
with no trailing newline, fewer than 10 distinct, 10th-place ties,
prefix ordering, `constructor`, mixed whitespace, counts of 70000 and
131074, and 3000-letter words sharing a 2999-letter prefix), and 40
randomized inputs checked against a brute-force Map + full-sort
reference.
