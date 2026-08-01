# ctxbudget

Context windows are a hard ceiling. This tool reads a small INI plan that
splits a window between named sections (system prompt, retrieved documents,
conversation history, answer reserve) and prints the budget each one gets.

## What it does

- reads `[section]` blocks with `weight`, `min`, and `max` settings
- gives every section its `min` first, then shares the rest by weight
- stops at `max` and redistributes the leftover to the open sections
- keeps whole tokens: the allocation sums to the window unless caps block it
- prints a table by default, `--json` for pipelines

## Usage

```sh
node --experimental-strip-types src/cli.ts plan.ini --window 8192
```

`plan.ini`:

```ini
[system]
min = 200

[docs]
weight = 3
max = 4000

[history]
weight = 2
```

```
section  allocated  share  min  max
system   1532       18.7%  200  -
docs     3996       48.8%  0    4000
history  2664       32.5%  0    -
```

Plans can also come from the network: `--url https://host/plan.ini`. Fetches
time out after five seconds and reject bodies above 256 KiB.

## Caveats

- token counts are estimates; nothing here calls a tokenizer
- a plan whose minimums exceed the window is rejected, not scaled down
- weights are relative, so `weight = 0` everywhere means an even split

## Tests

```sh
npm test
```
