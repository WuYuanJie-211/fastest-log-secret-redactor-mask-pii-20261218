import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

// The key and card patterns, compiled once. The key prefix group captures
// nothing the replacement needs, so it is non-capturing; the matches are
// the same either way.
const keyRe = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const cardRe = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;
const fourDigits = /\d{4}/;

// Character classes of the email pattern, as char-code tests.
const isAlnum = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isLetter = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
// Local part: [A-Za-z0-9._%+-]
const isLocal = (c) => isAlnum(c) || c === 46 || c === 95 || c === 37 || c === 43 || c === 45;
// Domain: [A-Za-z0-9.-]
const isDomain = (c) => isAlnum(c) || c === 46 || c === 45;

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
    while (ls > from && isLocal(s.charCodeAt(ls - 1))) ls--;
    let end = -1;
    if (ls < at) {
      let de = at + 1;
      while (de < n && isDomain(s.charCodeAt(de))) de++;
      for (let p = de - 3; p > at + 1; p--) {
        if (s.charCodeAt(p) !== 46) continue;
        if (!isLetter(s.charCodeAt(p + 1)) || !isLetter(s.charCodeAt(p + 2))) continue;
        end = p + 3;
        while (end < de && isLetter(s.charCodeAt(end))) end++;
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
  // The key and card passes run only when a cheap probe says they can
  // match: a key needs one of its three prefixes, a card needs four
  // digits in a row. The probes are plain substring scans, far cheaper
  // than a regex pass over a sparse log, and they never skip a real
  // match. Pass order stays keys, then emails, then cards, and each pass
  // sees what the earlier ones wrote.
  let out = text;
  if (out.includes('sk_') || out.includes('pk_') || out.includes('mfk_')) {
    out = out.replace(keyRe, '[KEY]');
  }
  out = maskEmails(out);
  if (fourDigits.test(out)) {
    out = out.replace(cardRe, '[CARD]');
  }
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
  process.stdout.write(scrub(readFileSync(0, 'utf8')));
} else {
  mkdirSync(outDir, { recursive: true });
  for (const name of names) {
    if (!name.endsWith('.in')) continue;
    const target = outDir + '/' + name.slice(0, -3) + '.out';
    writeFileSync(target, scrub(readFileSync(inDir + '/' + name, 'utf8')), 'utf8');
    chmodSync(target, 0o644);
  }
}
