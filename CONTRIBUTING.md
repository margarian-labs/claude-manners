# Contributing

You can send an idea or a bug report to claude-manners without forking this repo. You need a GitHub account. To change the repo itself, use a fork and a pull request.

## Send an idea or a bug

Say **suggest this to claude-manners** to your Claude. This needs the Contribute part of claude-manners, a GitHub account and Git signed in to GitHub.

1. Your Claude writes the text and removes your personal values.
2. It shows you the full text. Nothing is sent before you say yes.
3. It files a normal GitHub issue.

Or open an issue yourself with the [Idea](https://github.com/margarian-labs/claude-manners/issues/new?template=idea.yml) or [Bug](https://github.com/margarian-labs/claude-manners/issues/new?template=bug.yml) form. Plain words are enough.

## Send a change

Fork this repo and open a pull request. The owner reads every line before merging, and may edit, combine or decline it. A merged change ships in the next version and reaches everyone through "sync my setup".

## Rules for a change

- No em dash and no en dash, anywhere.
- No personal data: names, paths with your user name, emails, keys or tokens.
- Text files only. No images, archives or other binary files, and no symlinks.
- The checks pass: `node owner/check.mjs` and `node --test tests/unit/*.test.mjs`.
- Every pull request that changes anything under `payload/` or `catalog/` adds one entry to CHANGES.md.

## License

Contributions are under this repo's MIT license (see [LICENSE](LICENSE)). By sending a change you agree to that. Original notices of other open-source work are kept in payload/skills/THIRD-PARTY-NOTICES.md.
