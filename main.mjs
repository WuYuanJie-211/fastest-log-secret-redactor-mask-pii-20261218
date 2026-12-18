import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

// The log is processed as a latin1 string (charCode == byte). Every
// pattern byte is ASCII and every non-ASCII UTF-8 byte is >= 0x80,
// which is a non-word, non-class character in both readings, so the
// latin1 text matches exactly where the UTF-8 text does, and writing
// it back as latin1 reproduces the input bytes. This skips the UTF-8
// decode/encode pair and keeps every scan on a one-byte string.
//
// Class table, one bit per pattern class:
//   1 local  [A-Za-z0-9._%+-]    2 domain [A-Za-z0-9.-]
//   4 letter [A-Za-z]            8 key    [A-Za-z0-9_-]
//  16 word   [A-Za-z0-9_]
const T = new Uint8Array(256);
for (let c = 48; c <= 57; c++) T[c] = 1 | 2 | 8 | 16;
for (let c = 65; c <= 90; c++) T[c] = 1 | 2 | 4 | 8 | 16;
for (let c = 97; c <= 122; c++) T[c] = 1 | 2 | 4 | 8 | 16;
T[46] = 1 | 2; // .
T[95] = 1 | 8 | 16; // _
T[37] = 1; // %
T[43] = 1; // +
T[45] = 1 | 2 | 8; // -

const keyRe = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const cardRe = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;
// A card needs digits, and this probe is nearly free either way: it
// stops at the first digit when digits exist, and its scan of a
// digit-free log is far cheaper than the card regex's, so the card
// regex only runs when it can possibly match.
const hasDigit = /\d/;

// The key pass by hand: a match starts one char before a "k_" for
// sk_/pk_ or two before it for mfk_ (the char before the "k" decides,
// the cases exclude each other), and the key-character run after the
// prefix is greedy, so 12 or more run chars make a match. Walking the
// "k_"s with indexOf beats the regex scan when keys are sparse; when
// they are dense the regex's native replace wins, so after 128 manual
// matches this abandons the manual result and lets the regex redo the
// pass on the original text — the matches are the same either way,
// and the wasted manual work is bounded by those 128 matches.
function maskKeys(s) {
  let k = s.indexOf('k_');
  if (k < 0) return s;
  const n = s.length;
  let parts = null;
  let copied = 0;
  let found = 0;
  while (k >= 0) {
    let start = -1;
    const c1 = k > 0 ? s.charCodeAt(k - 1) : 0;
    if (c1 === 115 || c1 === 112) start = k - 1; // sk_ / pk_
    else if (c1 === 102 && k > 1 && s.charCodeAt(k - 2) === 109) start = k - 2; // mfk_
    if (start >= copied) {
      let e = k + 2;
      while (e < n && (T[s.charCodeAt(e)] & 8)) e++;
      if (e - (k + 2) >= 12) {
        if (++found > 128) return s.replace(keyRe, '[KEY]');
        if (parts === null) parts = [];
        parts.push(s.slice(copied, start), '[KEY]');
        copied = e;
        k = s.indexOf('k_', e);
        continue;
      }
    }
    k = s.indexOf('k_', k + 1);
  }
  if (parts === null) return s;
  parts.push(s.slice(copied));
  return parts.join('');
}

// The email pass, done by hand around each "@" instead of with the regex
// /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g. The regex tries its
// local part at every position of the log, which is where nearly all of
// the reference program's time goes; an email can only sit around an
// "@", so this walks the "@"s with indexOf and checks each one locally.
// The matches are the regex's: the local part is the maximal run of its
// class ending at the "@" (the class excludes "@", so the run is fixed),
// the domain is the maximal run of its class after the "@", and the
// closing dot is the rightmost dot in that run followed by at least two
// letters — exactly where the regex's backtracking lands — with the
// final letters taken greedily. A match resumes the search at its end,
// and the next local run may not reach back across that end, just as
// the regex's lastIndex forbids it.
function maskEmails(s) {
  let at = s.indexOf('@');
  if (at < 0) return s;
  const n = s.length;
  let parts = null;
  let copied = 0; // s[0..copied) is already in parts
  let from = 0; // search resumes here; local runs stop at this bound
  while (at >= 0) {
    let ls = at;
    while (ls > from && (T[s.charCodeAt(ls - 1)] & 1)) ls--;
    let end = -1;
    if (ls < at) {
      let de = at + 1;
      while (de < n && (T[s.charCodeAt(de)] & 2)) de++;
      for (let p = de - 3; p > at + 1; p--) {
        if (s.charCodeAt(p) !== 46) continue;
        if (!(T[s.charCodeAt(p + 1)] & 4) || !(T[s.charCodeAt(p + 2)] & 4)) continue;
        end = p + 3;
        while (end < de && (T[s.charCodeAt(end)] & 4)) end++;
        break;
      }
    }
    if (end > 0) {
      if (parts === null) parts = [];
      parts.push(s.slice(copied, ls), '[EMAIL]');
      copied = end;
      from = end;
    } else {
      from = at + 1;
    }
    at = s.indexOf('@', from);
  }
  if (parts === null) return s;
  parts.push(s.slice(copied));
  return parts.join('');
}

function scrub(text) {
  // Pass order stays keys, then emails, then cards, and each pass sees
  // what the earlier ones wrote.
  let out = maskKeys(text);
  out = maskEmails(out);
  if (hasDigit.test(out)) out = out.replace(cardRe, '[CARD]');
  return out;
}

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

let names = null;
try {
  names = readdirSync(inDir);
} catch {
  names = null;
}

if (names === null) {
  // No input directory: the listing's sample check pipes the log on
  // standard input. Grading always mounts /input, so this path is only
  // for that local check.
  process.stdout.write(scrub(readFileSync(0).toString('latin1')), 'latin1');
} else {
  let made = false;
  for (const name of names) {
    if (!name.endsWith('.in')) continue;
    const target = outDir + '/' + name.slice(0, -3) + '.out';
    const data = scrub(readFileSync(inDir + '/' + name).toString('latin1'));
    try {
      writeFileSync(target, data, 'latin1');
    } catch (e) {
      if (made || e.code !== 'ENOENT') throw e;
      mkdirSync(outDir, { recursive: true });
      made = true;
      writeFileSync(target, data, 'latin1');
    }
    chmodSync(target, 0o644);
  }
}
