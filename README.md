<a href="https://margarian-labs.github.io/claude-manners/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner-light.png" alt="claude-manners by Margarian Labs. Claude, on its best behavior. You see every change first. It all comes off cleanly." width="100%"></picture></a>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/github/license/margarian-labs/claude-manners" alt="License: MIT"></a> <a href="#install"><img src="https://img.shields.io/badge/platform-Windows-0078D6" alt="Platform: Windows"></a> <a href="https://github.com/margarian-labs/claude-manners/tags"><img src="https://img.shields.io/github/v/tag/margarian-labs/claude-manners?sort=date&amp;label=version" alt="Version"></a></p>

# claude-manners

A Claude Code setup that adds good habits without taking over your machine.

An always-on core (pushback when a plan looks wrong, checks before "done", flags like `-d` and `-p`) plus 13 choices you can add, such as away mode, planning with sub-agents and a status line.

- It lives in its own folder inside your Claude folder.
- It never overwrites your files and shows every change before it makes it.
- It removes cleanly and puts back everything it replaced.

Add `-away` to a big task and leave. You come back to a finished task and a report: done, decided for you, needs you, skipped. It won't push, merge, deploy or message anyone unless the task asked.

### [See all 13 choices, what each one costs, and real examples](https://margarian-labs.github.io/claude-manners/)

## Install

You need Windows, Git for Windows (Git Bash), Node 18 or newer and Claude Code. You don't need a GitHub account.

1. Clone the repo anywhere:
   ```
   git clone https://github.com/margarian-labs/claude-manners.git
   ```
2. Open Claude Code in the clone and say **Follow START.md**.
3. Pick **Core + recommended**, **Core only** or **Let me pick**.

<img src="docs/install-summary.png" alt="The claude-manners install summary for Core + recommended: each part with the files, hooks and settings it adds, and how to remove it all." width="100%">
<sub>The install summary, from a test run.</sub>

You see everything it will add before anything changes.

## Update, roll back, remove

- Update: say **sync my setup**. You see what changes before it applies.
- Roll back: say **roll back my last sync**.
- Remove: say **remove claude-manners**.

## Problems and ideas

Open an [issue](https://github.com/margarian-labs/claude-manners/issues/new/choose) with the bug or idea template.

## License

MIT for this repo's own content, see [LICENSE](LICENSE). Some skills include work from other open-source projects; their original copyright notices and licenses are in [THIRD-PARTY-NOTICES.md](payload/skills/THIRD-PARTY-NOTICES.md). The Margarian Labs name and logo, also in the images in `docs`, are not part of the MIT license.

By [Margarian Labs](https://github.com/margarian-labs).
