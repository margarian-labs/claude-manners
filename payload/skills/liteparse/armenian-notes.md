---
# Armenian pages: language codes and accuracy

Read this only for Armenian pages.

- Short Armenian document where the exact wording matters: read the page image yourself. OCR gets about 85% of Armenian words exact, so use its text to find things, and quote only after checking the image.
- Armenian OCR is a search index, not a quote source.

## Language codes

The default is English only, which turns Armenian into garbage.

| Page has | Pass |
|---|---|
| Armenian (with or without English) | `--ocr-language hye+eng` |
| Armenian and Russian | `--ocr-language hye+rus+eng` |

Don't add `rus` "just in case": on real scans it turned Latin words into Cyrillic look-alikes (`MOJ` became `МОЛ`), which breaks searches. Not sure there is Russian? Run `hye+eng` first: Russian lines then come out as Latin junk (`Доверенность` became `JloBepeHHOCTS`), and only then rerun with `hye+rus+eng`.

Armenian pages rendered at 300 instead of 150 DPI scored 86% vs 84.5% of words (image resolution test, not the flag itself).

## Accuracy and known slips (tested 2026-11-18)

Real Armenian typography (form pages rendered as images): 84-86% of words exact, 95-96% when the two slips below are ignored, about 98% of characters. Not yet tested on a phone photo or a physically scanned Armenian page. The other Armenian models (tessdata_fast `hye`, `script/Armenian`) scored the same.

Every time:
- `և` is never output, it comes out as `ն`: the word "and" becomes a lone `ն`, `Երևան` becomes `Երնան`, `նաև` becomes `նան`. The Armenian model's character set has no `և` (its charset has `ն`, `։` and `:` but not `և`), so no setting fixes this.
- The Armenian full stop `։` comes out as a colon `:`.

Often:
- The Armenian comma `՝` is dropped.
- Latin abbreviations inside Armenian text turn into Armenian letters (`NOC` became `ՎՕՇ`, `L1` became `Լ1`).
- `է` vs `Է` case, or `է` glued to the previous word, on noisy scans.

So:
- Search Armenian output with character classes: `grep -n "Եր[նև]ան"`, `"[:։]"`.
- When quoting OCR text, turn a lone `ն` back into `և`, and check names, numbers and Latin abbreviations against the page image (`lit screenshot`, below).
- When quoting or saving Armenian OCR text, also fix `ն` back into `և` inside words where `և` belongs (`Երնան` to `Երևան`), and the colon `:` back into the Armenian full stop `։`.
