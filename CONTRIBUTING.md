# Contributing

You can send a change, an idea or a bug report to claude-manners without forking this repo. You need a GitHub account.

## Suggest a change

Say **suggest this to claude-manners** to your Claude. This needs the Contribute part of claude-manners, a GitHub account and Git signed in to GitHub; GitHub CLI or a GitHub MCP server is used when present.

1. Your Claude prepares the change in a separate worktree, removes your personal values and runs the checks.
2. It shows you the full diff. Nothing is sent before you say yes.
3. It files a suggestion issue on GitHub.
4. A bot in this repo opens a pull request from that issue, usually within a minute.
5. The owner reviews the pull request. A merged change ships in the next version and reaches everyone through "sync my setup".

The bot only reads the issue as text. It never runs code from a suggestion, and the checks on the pull request start only after the owner approves them.

## Ideas and bugs

Say **suggest an idea for claude-manners** or **report a bug in claude-manners**, or open an issue yourself with the [Idea](https://github.com/margarian-labs/claude-manners/issues/new?template=idea.yml) or [Bug](https://github.com/margarian-labs/claude-manners/issues/new?template=bug.yml) form. Plain words are enough.

If you made a change by hand and have no Claude, use the [Suggestion](https://github.com/margarian-labs/claude-manners/issues/new?template=suggestion.yml) form. You paste a git diff against the latest main branch into it.

## Rules for a change

- One proposal card in `proposals/` for each change to `payload/`. Copy `proposals/TEMPLATE.md`, or run `node owner/new-proposal.mjs <slug> --part <id>`.
- No em dash and no en dash, anywhere.
- No personal data: names, paths with your user name, emails, keys or tokens.
- Text files only. No images, archives or other binary files, and no symlinks.
- The checks pass: `node owner/check.mjs` and `node --test tests/unit/*.test.mjs`.
- A suggestion may change only `payload/**`, `catalog/*.json`, `proposals/*.md` and `owner/site/story.json`. Leave out `docs/index.html`: the bot rebuilds it. The bot refuses a suggestion that changes any other path, including `.github/`, `sync/`, `tests/`, `owner/` scripts and `catalog/sync-engine.json`.
- One open suggestion per person at a time. When the bot refuses a suggestion, it comments on the issue with the reason. Fix the problem and open a new issue.

## License

Contributions are under this repo's MIT license (see [LICENSE](LICENSE)). By sending a suggestion you agree to that. Original notices of other open-source work are kept in payload/skills/THIRD-PARTY-NOTICES.md.

## What the owner does

The owner reads every line of every pull request before merging. The owner may edit, combine or decline a suggestion, and may change the wording of the proposal card.
