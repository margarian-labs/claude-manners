# Contributing

You can send an idea, a bug report or a fix to claude-manners without forking this repo. You need a GitHub account. Only the owner merges, after reading every line.

## Send an idea or a bug

Say **suggest this to claude-manners** to your Claude. This needs the Contribute part of claude-manners, a GitHub account and Git signed in to GitHub.

1. Your Claude writes the text and removes your personal values.
2. It shows you the full text. Nothing is sent before you say yes.
3. It files a normal GitHub issue.

It asks every time whether you only want to report it or also send a fix.

Or open an issue yourself with the [Idea](https://github.com/margarian-labs/claude-manners/issues/new?template=idea.yml) or [Bug](https://github.com/margarian-labs/claude-manners/issues/new?template=bug.yml) form. Plain words are enough.

## Send a fix

Say **suggest this to claude-manners** and choose to send a fix.

1. Your Claude makes the change in a separate copy of the repo, runs the checks and removes your personal values.
2. It shows you the full change. Nothing is sent before you say yes.
3. It files a "Suggestion:" issue with the change. Within a minute a bot opens a pull request from it, with you as the author.
4. The owner reviews it, and may edit, combine or decline it. A merged change ships in the next version and reaches everyone through "sync my setup".

A suggestion may change only `payload/`, `catalog/*.json` and `owner/site/story.json`. For anything else, describe the change in an idea issue. You can have one open suggestion at a time. To change it, edit its issue (your Claude can do it): the bot updates the pull request, and the owner reviews it again. You can also fill in the [Suggestion](https://github.com/margarian-labs/claude-manners/issues/new?template=suggestion.yml) form yourself with a diff.

Forks and normal pull requests work too.

## Rules for a change

- No em dash and no en dash, anywhere.
- Name Claude models without a version number.
- No personal data: names, paths with your user name, emails, keys or tokens.
- Text files only. No images, archives or other binary files, and no symlinks.
- The checks pass: `node owner/check.mjs` and `node --test tests/unit/*.test.mjs`.
- Every pull request that changes anything under `payload/` or `catalog/` adds one entry to CHANGES.md. Suggestions skip this: the owner writes the entry at release.
- A new part adds its line to `catalog/cards/before.json`: what Claude Code does without it. A change that alters what an installed part does adds a row for it in `catalog/cards/changes.json` under the next tag (a before and an after, or "no visible change"); the release refuses a tag without it.

## License

Contributions are under this repo's MIT license (see [LICENSE](LICENSE)). By sending a change you agree to that. Original notices of other open-source work are kept in payload/skills/THIRD-PARTY-NOTICES.md.
