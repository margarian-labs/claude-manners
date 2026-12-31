# Working on this repo

## Keep the guide page current

The guide page must always show the latest setup. Every change to the setup (a part, a pack, a flag, a rule or how something works) updates the page in the same pull request.

1. Run `node owner/check.mjs --fix-site` and commit `docs/index.html` and `docs/details.html` when they change. This fills in the parts, packs, token costs and search from the catalog.
2. Read what people wrote by hand and fix every line the change made wrong or incomplete: `owner/site/page.html` (animation and sections), `owner/site/details.html` (install and FAQ), `owner/site/story.json` (flags) and `README.md`.
3. If the page needs no change, say so in the pull request.
