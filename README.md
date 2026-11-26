# tokcount

Estimates how many LLM tokens a file, a directory or piped text takes and what the input would cost on each model in a price table. Use it to check a prompt against a context window before you send it.

[![npm](https://img.shields.io/npm/v/@v0idd0/tokcount?color=00f6d0&labelColor=050914)](https://www.npmjs.com/package/@v0idd0/tokcount)
[![test](https://github.com/voidd0/tokcount/actions/workflows/test.yml/badge.svg)](https://github.com/voidd0/tokcount/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-00f6d0?labelColor=050914)](LICENSE)

## Install

```bash
npm install -g @v0idd0/tokcount
```

Or run it once without installing: `npx @v0idd0/tokcount --help`. Needs Node.js 18 or newer. No dependencies.

## Example

Count one prompt file for one model and add the cost of 500 output tokens. Output from a real run on 2026-11-26:

```console
$ tokcount demo/prompt.md --model claude-sonnet-5-5 --output-tokens 500 --cost
  tokcount  token estimate
  ────────────────────────────────────────
  File:     demo/prompt.md
  Model:    claude-sonnet-5-5
  Tokens:   72
  Context:  1,000,000  (0.01% used)
  Pricing:  $2.0000 in / $10.0000 out per 1M tokens, prices as of 2026-11-26
  Cost in:  $0.000144
  Cost out: $0.005000  (500 output tokens)
  Cost:     $0.005144

  ✓ Within context window (estimate)
```

Compare the same file across the models of one provider:

```console
$ tokcount demo/prompt.md --compare --provider deepseek
  tokcount  cross-model estimate
  MODEL                             TOKENS     CONTEXT    USED    COST        CHECKED
  ────────────────────────────────────────────────────────────────────────────────
  deepseek-flash                        67   1,000,000   0.01%    $0.000010   2026-11-26
  deepseek-v4-pro                       67   1,000,000   0.01%    $0.000044   2026-11-26

  Cost = input only. Pass --output-tokens N for full-trip cost.
  Token counts are estimates. Prices as of 2026-11-26; rows with an older CHECKED date were not re-read.
```

List the models of one provider with their prices and check dates:

```console
$ tokcount --list-models --provider xai
  tokcount  7 models, see CHECKED column for the price date
    filter: provider=xai  ·  7 match(es)
  ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  MODEL                         PROVIDER        CONTEXT    INPUT $/MTok   OUTPUT $/MTok   CHECKED     TAGS
  ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  grok-4.7                      xai             500,000          2.0000          6.0000   2026-11-26  
  grok-4.6                      xai             500,000          2.0000          6.0000   2026-11-26  
  grok-4.5                      xai             500,000          2.0000          6.0000   2026-11-26  
  grok-4.3                      xai           1,000,000          1.2500          2.5000   2026-11-26  long-context
  grok-4.20-0309-reasoning      xai           1,000,000          1.2500          2.5000   2026-11-26  reasoning, long-context
  grok-4.20-0309-non-reasoning  xai           1,000,000          1.2500          2.5000   2026-11-26  long-context
  grok-4.20-multi-agent-0309    xai           1,000,000          1.2500          2.5000   2026-11-26  long-context

  Prices as of 2026-11-26, read from the provider pricing pages. Rows with an older CHECKED date were not re-read.
  Where a provider has tiers (long prompts, peak hours, dated changes) the listed price is the base tier; --json shows each note.
  Context n/a: the pricing page does not state it. Providers change prices, check the vendor.
```

## Usage

```text
  tokcount: estimate LLM token counts and input cost per model.
  Counts are estimates from a characters-per-token rule, not a real tokenizer.

  Usage:
    tokcount [files-or-dirs] [options]
    echo "text" | tokcount
    cat file.md | tokcount --model claude

  Options:
    -m, --model <model>        Model key or alias (default: gpt-5.4)
    -l, --limit <n>            Override the model's context limit
    -o, --output-tokens <n>    Expected output tokens (for cost math)
    -c, --compare              Compare across every supported model
    -b, --breakdown            Per-file token breakdown
        --cost                 Show USD cost estimate
        --tag <tag>            Filter by tag: reasoning, flagship, cheap,
                               coding, multimodal, long-context, legacy
        --provider <p>         Filter by provider: openai, anthropic, google,
                               meta, xai, mistral, deepseek, alibaba, cohere, amazon
        --json                 Emit JSON
        --csv                  Emit CSV
        --list-models          Print every model with its price and the date it was checked
        --no-color             Disable ANSI colors
    -h, --help                 Show this help
    -V, --version              Show version

  Model aliases:
    gpt, claude, opus, sonnet, haiku, fable, gemini, gemini-pro,
    gemini-flash, gemini-lite, grok, deepseek, qwen, llama, scout,
    maverick, mistral, magistral, command, nova, reasoning
    (use --list-models for every model key, price and check date)

  Examples:
    tokcount README.md
    tokcount src/ --breakdown
    tokcount prompt.md --model claude-opus-5-5 --cost
    tokcount huge.txt --limit 1000000
    tokcount big.md --compare --cost
    tokcount essay.txt --model gpt-6.2-sol --output-tokens 2000 --cost
    tokcount prompt.md --compare --tag reasoning --cost
    tokcount prompt.md --compare --provider anthropic
    tokcount --list-models --tag flagship
    tokcount --list-models --provider google
    echo "how much is this?" | tokcount --model claude --cost

  Docs and issues: https://github.com/voidd0/tokcount
```

## Notes on counts and prices

**The counts are estimates.** tokcount does not use a tokenizer. It blends a word count (times 1.3), a punctuation count and the number of characters divided by a ratio (3.5 for Claude models, 4.0 for all others), then rounds up. Every model of the same ratio gets the same count for the same text. On 20 JavaScript and Markdown files from the ctxstuff repository, the default ratio gave between 2% below and 28% above the count of the tiktoken `cl100k_base` encoding (11% above on average) on 2026-11-26. It was not compared with the Claude, Gemini or other tokenizers. Treat results as a rough size, not a bill.

**Prices.** The model table is the file `src/prices.json`. Each entry has the input and output price in USD per 1M tokens and a `checked` date. Entries dated 2026-11-26 were read on that day from the provider pages: [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [OpenAI](https://developers.openai.com/api/docs/pricing), [Google](https://aistudio.google.com/docs/pricing), [xAI](https://docs.x.ai/docs/models), [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing) and [Alibaba Cloud](https://www.alibabacloud.com/help/en/model-studio/model-pricing) (international prices). 20 entries for Mistral, Cohere, Amazon Nova and Meta Llama keep their old date of 2026-04-22: they were not refreshed and may be out of date, because the provider pages did not give a clear per-token price list: Mistral's two pages disagreed and stated no unit, Cohere lists only legacy models, the Amazon Nova tables could not be read and Meta lists no per-token prices. Models a provider no longer lists were removed. Where a provider has tiers (long prompts, peak hours, dated price changes) the table holds the base price and the tier is written in the entry's `note`. The table has 99 models. The context window is stored only where the price page states it, otherwise it shows as `n/a`.

## License

MIT, see [LICENSE](LICENSE).

---

Made by [vøiddo](https://voiddo.com/?src=gh). More command line tools: [voiddo.com/packages](https://voiddo.com/packages/?src=gh).
We also run data scrapers for job boards, shops and ad libraries: [voiddo.com/scrapers](https://voiddo.com/scrapers/?src=gh).
