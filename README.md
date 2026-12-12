<a href="https://margarian-labs.github.io/claude-manners/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner-light.png" alt="claude-manners by Margarian Labs. One lead, many cheap workers. Orchestration for Claude Code. Pick only the parts you want." width="100%"></picture></a>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/github/license/margarian-labs/claude-manners" alt="License: MIT"></a> <a href="#install"><img src="https://img.shields.io/badge/platform-Windows-0078D6" alt="Platform: Windows"></a> <a href="https://github.com/margarian-labs/claude-manners/tags"><img src="https://img.shields.io/github/v/tag/margarian-labs/claude-manners?sort=date&amp;label=version" alt="Version"></a></p>

# claude-manners

**One lead, many cheap workers.** Orchestration for Claude Code: parallel work on cheap Haiku workers, every result checked. Pick only the parts you want.

- **Orchestration.** When a task fits, Claude offers to split it: the lead plans and checks, Haiku workers do the legwork in parallel. Or add `-o` yourself.
- **Cheaper tokens.** Haiku 5.5 costs $0.10 per million input tokens against $4 for Opus 5.5 ([price list](https://platform.claude.com/docs/en/about-claude/pricing), prompts under 100k tokens). The lead's own context stays small. Orchestration uses more tokens in total; it moves most of them to the cheaper model.
- **Checked quality.** The lead reads every diff and reruns the tests before it reports. A weak result goes back with a better brief.
- **Pick what you install.** The core rules are always on. Orchestration and the parts that keep long sessions on track come recommended; everything else is optional. You see every change first, and it all comes off cleanly.

An example:

> **You:** Add dark mode to all settings screens
>
> **Claude:** This touches about 9 files on 3 screens. Orchestrate it? *(You say yes. One question later:)* I split it into 3 parts, one Haiku worker each, running at the same time. I checked each diff and sent one part back with a better brief. Done: 9 files changed, tests pass.

Also included: away mode (`-away`: answer once, come back to finished work), short flags such as `-p` (plan first) and `-d` (discuss only), clarify, systematic debugging, handoff, a status line and more, 13 choices in all.

### [Start with the guide page](https://margarian-labs.github.io/claude-manners/)

The best way to see what claude-manners includes: the recommended pack, every part with what it adds and what it costs, and the orchestration film.

## Install

You need Windows, Git for Windows (Git Bash), Node 18 or newer and Claude Code. You don't need a GitHub account.

1. Clone the repo anywhere:
   ```
   git clone https://github.com/margarian-labs/claude-manners.git
   ```
2. Open Claude Code in the clone and say **Follow START.md**.
3. Pick **Core + recommended** (the recommended pack: you see its cards, say yes once, and it installs), **Core only**, or **Let me pick** (one question per group, each part shown as a card). Not sure which parts you want? Look at the [guide page](https://margarian-labs.github.io/claude-manners/) first.

<img src="docs/install-summary.png" alt="The claude-manners install summary for Core + recommended: each part with the files, hooks and settings it adds, and how to remove it all." width="100%">
<sub>The full list behind "Show every file and setting", from a test run.</sub>

You see everything it will add before anything changes.

## Update, roll back, remove

- Update: say **sync my setup**. You see what changes before it applies.
- Roll back: say **roll back my last sync**.
- Remove: say **remove claude-manners**.

## Problems and ideas

Open an [issue](https://github.com/margarian-labs/claude-manners/issues/new/choose) with the bug or idea template.

## License

MIT for this repo's own content, see [LICENSE](LICENSE). Some skills include work from other open-source projects; their original copyright notices and licenses are in [THIRD-PARTY-NOTICES.md](payload/skills/THIRD-PARTY-NOTICES.md). The Margarian Labs name and logo, also in the images in `docs`, are not part of the MIT license. The vendored GSAP files in `docs/vendor/` are under GSAP's own standard license (see `docs/vendor/GSAP-LICENSE.md`), not MIT.

By [Margarian Labs](https://github.com/margarian-labs).
