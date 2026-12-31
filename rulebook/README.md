# Rulebook

A chat page for Magic rules questions. It runs on claude.ai and uses the Claude plan of whoever is asking: no API key, no server.

Claude gets our guide (`CLAUDE.md`), then looks up the exact card texts, rulings and rules it needs before it answers.
Rule numbers in an answer open the official text. A number that doesn't exist is marked in red.

| Where | What |
|---|---|
| `tools/build.py` | Downloads the cards (Scryfall) and the Comprehensive Rules (Wizards), and builds `dist/` |
| `web/lib.js` | Finds cards and rules, and writes what Claude is asked |
| `web/app.js`, `index.html`, `style.css` | The page |
| `web/settled.js` | The arguments of part 13, for the "Test models" screen |
| `tests/` | Tests for `lib.js`, against the real card and rules files |

No outside libraries. Needs Python 3.9+ and Node 22+.

```
python3 rulebook/tools/build.py             # add --refresh for new cards or a new rules edition
node --test rulebook/tests/*.test.mjs
```

Then publish the files in `dist/` to the page. The downloaded card and rules texts are not kept in this repository.
