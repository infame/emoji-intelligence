# Engineering decisions

## Architecture in the owner's brief

| Choice | Reason or consequence |
| --- | --- |
| TypeScript modular monolith, one repository and deployment | The UI and API can ship together. Modules keep catalog operations and interpretation independently testable. |
| React, Vite, Tailwind and shadcn/ui for the frontend. Hono on Cloudflare Workers for the backend. | Workers Static Assets serves the SPA in the same deployment. The browser handles drafting and presentation. The Worker owns validation, lookup and model calls. |
| Versioned JSON derived from Unicode and CLDR | Parsing, catalog search and lookup run in ordinary code. The initial catalog can ship with the application without a database. Conversational readings need their own provenance beyond catalog names and keywords. |
| Workers AI behind a provider boundary, with Zod validation | A model interprets tone and generates text. The service validates structured responses before displaying them. Model selection starts with the [pre-integration evaluation](#model-selection-and-evaluation). |
| Vitest, Playwright and a separate AI evaluation set | Unit tests check exact sequences and failure handling. Browser tests check the user journey. Evaluation measures semantic quality, latency and inference cost. |
| GitHub Actions and deployment to Cloudflare | The public release plan includes request validation, rate limits, error handling, AI budget controls and observability. Limits and telemetry are still to be defined. |

## Catalog data and recognition

Build the versioned catalog from Unicode and CLDR at build time. Keep editable conversational meanings and examples in a separate JSON source. The parser uses `Intl.Segmenter` and Unicode data. Segmenting into grapheme clusters also returns ordinary text, so the parser still needs catalog-based recognition. Preserve the exact original substring and position of each occurrence, as well as its canonical sequence for lookup. Normalization must allow the UI to highlight the original input.

### Pinned build inputs

| Purpose | Release artifact | SHA-256 |
| --- | --- | --- |
| Recognize emoji sequences | [Emoji 18.0 test data](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt) | `8f3735cda1f92a779d78af67cf86066bb1f07143dc22f2ac29394d9bc57ab21a` |
| Look up localized short names and keywords | [CLDR 49 common data](https://www.unicode.org/Public/cldr/49/cldr-common-49.zip) | `78403d8d6fb1fed6e208bf9001bf5be00bb5abfd9f8110dae062bf49309d6a89` |

Join on the Unicode sequence in the CLDR annotation's `cp` attribute. For each locale, read `common/annotations/{en,ru}.xml` and the corresponding `common/annotationsDerived/{en,ru}.xml` for derived entries. An annotation with `type="tts"` gives the short name. An untyped annotation supplies the pipe-separated keywords. An editorial card adds conversational meanings when available. Its absence leaves recognition, source offsets and available CLDR fields intact.

### Occurrence contract

Emoji 18.0 determines which sequences the parser can recognize. For each recognized occurrence, preserve its exact `original` substring and its zero-based, half-open range `[start, end)` in UTF-16 code units of the original message. The invariant is `text.slice(start, end) === original`, including after canonicalization for lookup. Return occurrences in source order, including repeats. For the JavaScript input `"\u{1F6D9} \u{1F6D9}"`, the expected ranges are `[0, 2)` and `[3, 5)`. Each lighthouse occupies two UTF-16 units.

The [parser](../src/emoji-parser.ts) looks up each entire grapheme in a bundled Emoji 18.0 table. A listed fully-qualified, minimally-qualified or unqualified spelling maps to the fully-qualified sequence in `canonical`. An unlisted grapheme produces no occurrence. Scanning resumes at the next grapheme, even when parts of the skipped cluster are recognizable on their own. The nine standalone rows marked `component` have no fully-qualified form. They are excluded as standalone matches and retained inside listed sequences.

The [generator](../scripts/generate-emoji-data.mjs) verifies the pinned file digest and groups only spellings present in the release. Run `npm run generate:emoji` to regenerate the committed table, or `npm run generate:emoji -- /path/to/emoji-test.txt` with a local copy of the pinned file. Normal parsing and testing read the bundled table. The host runtime supplies the grapheme boundaries through `Intl.Segmenter`; the table supplies recognition and canonicalization.

### Verified example · U+1F6D9

The Emoji 18.0 file lists `1F6D9` as `fully-qualified`, introduced in `E18.0`, with the name `lighthouse`. Both CLDR locales supply a short name and keywords in their base annotations.

The English short name is `lighthouse`. Its nine keywords, in source order, are beacon, enlightenment, guidance, hope, light, maritime, navigation, sea and signal. The second locale has a short name and seven keywords.

To repeat the check in a scratch directory, download the two releases and compare their digests with the table above. The XML check prints the English entry and reports field counts for the second locale.

```sh
curl -fsSLO https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt
curl -fsSLO https://www.unicode.org/Public/cldr/49/cldr-common-49.zip
shasum -a 256 emoji-test.txt cldr-common-49.zip
awk '$1 == "1F6D9" {print $1, $3, $(NF-1), $NF}' emoji-test.txt
python3 - <<'PYTHON'
from xml.etree import ElementTree
from zipfile import ZipFile

with ZipFile("cldr-common-49.zip") as archive:
    for locale, expected_count in (("en", 9), ("ru", 7)):
        root = ElementTree.fromstring(archive.read(f"common/annotations/{locale}.xml"))
        path = f".//annotation[@cp='{chr(0x1F6D9)}']"
        names = root.findall(path + "[@type='tts']")
        lists = [row for row in root.findall(path) if row.get("type") is None]
        if len(names) != 1 or len(lists) != 1:
            raise ValueError(f"{locale}: expected one short name and one keyword list")
        name = (names[0].text or "").strip()
        keywords = [word.strip() for word in (lists[0].text or "").split("|")]
        if not name or not all(keywords) or len(keywords) != expected_count:
            raise ValueError(f"{locale}: incomplete lighthouse entry")
        if locale == "en":
            print(f"{locale}: {name} | {', '.join(keywords)}")
        else:
            print(f"{locale}: short name present, {len(keywords)} keywords verified")
PYTHON
```

## Catalog HTTP API

The Worker bundles one localized record for each fully-qualified parser key. The ID is the sequence of lowercase hexadecimal code points joined with hyphens. It retains presentation selectors: both spellings of red heart find `2764-fe0f`. For the CLDR lookup alone the generator removes VS16, since CLDR can annotate the spelling without that selector. Switching locale preserves the ID and canonical emoji.

### Why the catalog generator uses Python

CLDR 49 ships its annotations as XML files in a ZIP archive. The [generator](../scripts/generate-catalog.py) uses Python 3's standard-library `zipfile` to open the pinned archive and `ElementTree` to read the annotations. This adds a second language to the project but requires no extra packages. Only catalog regeneration needs Python. The Worker and normal Node.js development and test commands use the committed JSON. [Review decision](https://github.com/infame/emoji-intelligence/pull/3#discussion_r4640264605)

A Node.js generator with ZIP and XML dev dependencies would keep one toolchain and add two packages to maintain. Calling the system `unzip` from Node.js would require that executable on every regeneration host and would still need an XML parser. Revisit the choice if catalog regeneration must run in a Node-only environment.

The generator verifies the archive digest and joins base and derived annotations to the parser data. Each locale supplies names and keywords for 3,963 entries, including 2,366 derived entries. A missing field stops generation. Run `npm run generate:catalog` to refresh the bundled file, or supply the pinned ZIP with `npm run generate:catalog -- /path/to/cldr-common-49.zip`.

### Requests and responses

| Request | Response |
| --- | --- |
| `GET /api/emojis?q=beacon&locale=en` | `200` with an `items` array. Each item contains `id`, `emoji`, `name` and `keywords`. |
| `GET /api/emojis/1f6d9?locale=en` | `200` with the lighthouse entry. The same ID works in both locales. |
| Search with no matches | `200` with `{"items":[]}`. |
| Open an unknown ID | `404` with a JSON error. |
| Request an unsupported locale | `400` with a JSON error on either route. |

`locale` accepts `en` (default) or `ru`. A query containing recognized emoji returns one catalog entry per distinct canonical sequence, in first-appearance order. Explorer extracts those symbols locally. If pasted or dropped text contains no recognized emoji, the browser fetches the English catalog once on demand and matches names and keywords locally. Subsequent edits and submissions keep that text out of request URLs until the field is cleared. Queries without recognized emoji match a case-insensitive substring of the selected locale's name or any keyword, in release order. An omitted or blank query returns the entire catalog in that locale. This version has no pagination, ranking or editorial content.

Future model-backed routes are `POST /api/analyze`, `POST /api/compose` and `POST /api/tone`. The planned `ai-provider` module serves `context-analyzer`, `emoji-composer` and `tone-analyzer`. It owns versioned prompts and structured response validation. Context analysis will combine the whole message, audience/language settings and catalog entries in one normal model call, validate proposed replacements against the original text and preserve highlight offsets. Checker and Tone may reuse a structured analysis.

## Explorer browser demo

Vite builds the React interface into `dist/`. Wrangler serves those files and routes `/api/*` to Hono on the same origin. The browser sends only nonblank search terms, then opens the selected result through the detail route using the returned ID. Catalog data stays in the Worker bundle.

Each optional usage note uses a canonical ID to attach a possible reading, a synthetic example and related entries. CLDR supplies the displayed short name and keywords.

### Rendering the lighthouse as text

The Explorer ships a [one-character font](../src/web/fonts/lighthouse.ttf) for U+1F6D9. The original Noto Color Emoji subset rendered in Chromium but left blank space in WebKit on macOS. The font now includes both the original COLRv1 vector artwork and an `sbix` table with a 256-pixel-per-em PNG of the same glyph. Both representations use the original character map and advance width. The search result, card and editorial sentence keep ordinary selectable text. The browser loads the font from the local build.

The optional [generator](../scripts/generate-lighthouse-font.py) verifies the [Google Fonts source build](https://fonts.gstatic.com/l/font?kit=Yq6P-KqIXTD0t4D9z1ESnKM3-HpFab507yAtaBQ&skey=a373f7129eaba270&v=v50) against SHA-256 `a16902de420e97191c4dac88f7393949b1a9c637c741a997abe1476ba0e9df1a`. It subsets U+1F6D9, renders that subset onto a transparent background and embeds the bitmap at the font's descender. The modified font retains the [SIL Open Font License](../public/licenses/noto-color-emoji.txt).

To reproduce the committed font, run `python3 scripts/generate-lighthouse-font.py` with HarfBuzz 14.2.0 (`hb-subset` and `hb-view` with PNG output) and Python fontTools 4.68.0. Use `--source path/to/source.ttf` for offline regeneration. The resulting file has SHA-256 `535eac9bed0a0fabe03466fcac42f43e084474bdbc1f2d1dcb07860eeb4d6d44`. Normal development and tests use the committed font.

## Privacy and operating budget

Keep session history in the browser. By default the service does not persist submitted messages, including in application logs. AI-backed modes send text to the provider for inference. Feedback or aggregate quality statistics could justify D1 later. Keep the catalog usable when the daily AI allowance is exhausted and explain the limit in AI-backed modes. Enforce input length, request limits and a separate daily inference budget; a per-location rate limit alone cannot enforce the global ceiling.

The launch target is to operate within the free allowance. The original planning example used a 1,000-character sample message, 1,300 total input tokens and 500 output tokens per analysis. The discussion suggested 200–300 analyses per day as a planning envelope. Prices, quotas, token counts and actual capacity need verification before launch.

## Model selection and evaluation

Before connecting a model to Context Checker or another user-facing feature, run multiple available candidates in a standalone evaluation. Give each candidate the same messages, context and versioned prompt. Compare actual responses side by side with model names hidden. For an ambiguous message such as “Okay” with a slight smile, check whether the response acknowledges plausible readings and whether a suggested rewrite preserves the original meaning.

The proposed benchmark covers 100–200 messages across both catalog locales, including workplace communication, irony and slang. Record the exact model IDs, schema pass rate, p95 latency, token usage and cost per 1,000 analyses alongside the quality review. Use the results to decide whether a candidate is ready for integration. The model choice remains open. Check availability before each comparison.

## Development workflow

I defined the four modes and the boundary between catalog logic and model interpretation in the project brief. I work through engineering choices before handing a decision or an open question to the implementation agent. The journal records that brief, what the agent contributed and what was checked. I review each step.


## Separate the overall tone from the selected audience

Tone Simulator first offers a reading of the wording itself, then shows how the selected audience might read the message. The Worker looks for evidence anywhere in the original English or Russian text, independently of the chosen response language. A supported cue produces a verbatim excerpt and a possible effect. If the supported cues do not justify a reading, the response says so. The rules do not need an emoji.

A successful Tone response adds `overall`, with `source: "rules"`, a localized `reading`, and an optional `quote` from `original`. This field is independent of `audience`. The existing `readings` and top-level `source` still describe the audience result. The same overall reading accompanies a model answer, a rules-only answer or a model fallback. Checker and Composer keep their original response shapes.

Keeping the existing audience prompt preserves its evaluated behavior and adds no model calls, token budget or new logging fields. The trade-off is coverage: the local rules recognize a limited set of English and Russian cues. The [offline product comparison](../eval/whole-message-tone/report.md) replays stored model answers in both interfaces and checks fresh messages without an inference request.
