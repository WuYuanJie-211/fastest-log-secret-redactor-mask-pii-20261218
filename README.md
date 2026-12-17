# Fastest Log Secret Redactor

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/WuYuanJie-211/fastest-log-secret-redactor-mask-pii-20261218/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/WuYuanJie-211/fastest-log-secret-redactor-mask-pii-20261218/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

A Node.js program that scrubs secrets and PII out of raw log text. It reads
each `/input/<id>.in` file and writes the sanitized text to
`/output/<id>.out`, leaving every non-sensitive byte exactly as it was.

## How it works

Three precompiled regular expressions run over the whole text in the order
the brief fixes:

1. API tokens `(sk|pk|mfk)_[A-Za-z0-9_-]{12,}` become `[KEY]`.
2. Email addresses become `[EMAIL]`.
3. 16-digit card sequences in four groups of four (each gap empty, `-`, or a
   space) become `[CARD]`.

The order matters: a key inside an email is masked first, and a card glued
to the end of an email becomes visible once the email is replaced. The text
is read and written as UTF-8 in one piece, so CRLF line ends, trailing
spaces, and a missing final newline all survive untouched.

For speed, the key and card passes first probe the text with a cheap
substring scan — a key prefix, four digits in a row — and only run their
regex when the probe hits. The email pass works differently: the regex
would try its local part at every position of the log, so instead the
program walks the `@` characters with `indexOf` and checks each one
locally — maximal local run before it, maximal domain run after it, and
the rightmost dot in that run followed by at least two letters, which is
where the regex's backtracking lands. The output is byte-identical to
running all three regex passes unconditionally; that equivalence is
fuzz-tested against the brief's regexes on thousands of generated logs.

## Run

```sh
node main.ts
```

`main.ts` is a one-line shim that imports `main.mjs`, where the redactor
lives. Only Node's built-in modules are used.

## License

MIT
