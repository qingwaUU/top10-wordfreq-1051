# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/qingwaUU/top10-wordfreq-1051/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/qingwaUU/top10-wordfreq-1051/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Bounty: https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636

Entry for the make.fun bounty above: `main.ts` (Node 22, standard library
only) reads the only `*.in` file in `$MAKEFUN_INPUT_DIR` (falling back to
`/input`), counts the lowercase `a-z` words in it, and writes the ten most
frequent words to the matching `*.out` file in `$MAKEFUN_OUTPUT_DIR`
(falling back to `/output`), one `word count` line each — count descending,
ties broken by ascending byte order, with the lexicographically smallest
words winning a tie at 10th place. Fewer than ten distinct words writes all
of them.

## How it works

- **One pass over the raw `Buffer`.** Any byte outside `a-z` is a separator,
  so spaces, tabs, LF, CR and runs of them all work, as do texts that begin
  or end with a word. The whole file is read at once, so no word is ever cut
  at a chunk boundary.
- **No string per occurrence.** A word is tracked as an `(offset, length)`
  slice of the input buffer. Only the final (at most ten) answer words are
  materialised as strings.
- **Custom open-addressing hash table in typed arrays** (`starts`, `hashes`,
  `counts`, `lens` as `Uint32Array`s), power-of-two capacity sized from the
  input length, doubling past 0.7 load, linear probing. Counts are 32-bit,
  so counts past 65,535 are exact, and there is no plain-object counter for
  the word `constructor` to break.
- **Hashing that cannot merge words.** Each word gets a per-byte base-37
  polynomial hash plus a bijective avalanche mix. On a `(hash, length)` hit
  longer than 5 letters the full byte slices are compared before counting,
  so crafted hash collisions never merge distinct words; at length ≤ 5 the
  base-37 value is injective at a fixed length (it stays below 37^5 < 2^32)
  and the mix is bijective, so equal `(hash, length)` already means equal
  bytes there. Long words (up to 3,000 letters sharing a 2,999-letter
  prefix) compare in place, byte by byte.
- **Cheap top-10 selection.** The 10th-highest count is found with a tiny
  bounded list; words above it are in, and the remaining places go to the
  lexicographically smallest words tied at that threshold, kept in a bounded
  max-heap comparing byte slices in place — a tie group of tens of
  thousands costs one comparison per word, not a full sort.

## Benchmarks

Median wall time per run (ms) on the same machine, entry vs. two natural
baselines (slice each word to a string and count in a `Map`; match words
with a regular expression and count in a `Map`):

| Input | Size | This entry | slice + Map | regex + Map |
| --- | ---: | ---: | ---: | ---: |
| practice (kit `p1-practice`) | 1,367,524 B | 14.20 | 44.94 | 66.31 |
| many distinct words | 3,000,001 B | 201.99 | 240.70 | 239.39 |
| few distinct words | 3,000,002 B | 21.26 | 65.66 | 111.97 |

The win comes from never allocating a string per word occurrence and from
keeping the counting table in flat typed arrays; the many-distinct shape is
the closest because there the table itself dominates.

## Correctness

Verified locally (53 checks, all passing): the kit's public examples
(`ex1`, `ex2`, `ex3`, `p1`) byte-for-byte; 40 randomised inputs against a
brute-force `Map` + full-sort reference; and targeted edge cases — empty
input, whitespace only, fewer than ten distinct words, a tie at 10th place,
prefix words (`ab`/`aba`/`abb`), the word `constructor`, counts above
65,535, 3,000-letter words sharing a 2,999-letter prefix, and a final word
with no trailing whitespace.

## License

MIT — see `LICENSE`.
