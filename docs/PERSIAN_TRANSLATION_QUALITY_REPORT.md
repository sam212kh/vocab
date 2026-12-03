# Persian Translation Quality Report

Generated from 491 JSON files under `public/data`. 8106 English/Persian example pairs were inventoried.

| Status | Count |
| --- | ---: |
| approved | 0 |
| corrected | 1 |
| needs_review | 8105 |
| unchanged | 0 |

## Reviewed correction

| English | Previous Persian | Corrected Persian | Reason | Status |
| Patience proved essential during the long and often fruitless negotiations. | صبر در طول مذاکرات طولانی و اغلب بی‌نتیجه ضروری از آب درآمد. | در جریان مذاکرات طولانی و اغلب بی‌نتیجه، صبر و شکیبایی ضروری بود. | Natural Persian wording and correct rendering of proved as a result/state change. | corrected |

## Review policy

- AI-generated or mechanically unchanged translations are not marked `approved`.
- `needs_review` is an explicit content workflow state, not a hidden UI fallback.
- Each row retains the source file, original English, previous Persian, corrected Persian, reason, and status in the machine-readable appendix below.

## Remaining work

Native-speaker review remains required for 8105 pairs. The application does not silently promote those translations to approved content.

## Machine-readable rows

The source file and line-level content are retained in the repository; rerun `npm run report:translation-quality` after content changes.
