<a href="https://margarian-labs.github.io/claude-manners/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner-light.png" alt="claude-manners by Margarian Labs. Better habits for Claude Code. Orchestration and much more. Pick only the parts you want." width="100%"></picture></a>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/github/license/margarian-labs/claude-manners" alt="License: MIT"></a> <a href="#install"><img src="https://img.shields.io/badge/platform-Windows-0078D6" alt="Platform: Windows"></a> <a href="https://github.com/margarian-labs/claude-manners/tags"><img src="https://img.shields.io/github/v/tag/margarian-labs/claude-manners?sort=date&amp;label=version" alt="Version"></a></p>

# claude-manners

**Better habits for Claude Code.** Habits that help Claude work better, cheaper and more carefully. Pick only the parts you want.

### [Start with the guide page](https://margarian-labs.github.io/claude-manners/)

The quickest way to see what you get: a short film of orchestration, and [every part with what it adds](https://margarian-labs.github.io/claude-manners/details.html).

## Big tasks, delegated right

When a big task fits, Claude offers to orchestrate it. A planner writes the plan, a second opinion checks it, and you approve it. Then the lead hands each part to a worker on the model that fits, and checks every result before you hear "done". You can also ask for it with `-o`.

[Watch the film](https://margarian-labs.github.io/claude-manners/#film)

## And much more

<a href="https://margarian-labs.github.io/claude-manners/details.html"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tiles-dark.png"><img src="docs/tiles-light.png" alt="Nine more parts: Clarify, open questions settled first. Reviews and a second opinion, big diffs and hard calls checked. Systematic debugging, the cause before any fix. Compaction recovery, your exact words survive. Handoff, a big session moves to a fresh one. Sessions that talk, your sessions message each other. Away mode, leave and come back to finished work. Flags, one flag steers one message. Status line, context and usage always in view." width="100%"></picture></a>

## Install

Before you install, [see what's inside](https://margarian-labs.github.io/claude-manners/details.html): every part, what it adds, and what it changes on your machine.

You need Windows, Git for Windows (Git Bash), Node 18 or newer and Claude Code. You don't need a GitHub account.

1. Clone the repo anywhere:
   ```
   git clone https://github.com/margarian-labs/claude-manners.git
   ```
2. Open Claude Code in the clone and say **Follow START.md**.
3. Pick **Core + recommended**, or **Let me pick** to choose part by part. Each part shows as a short card, and nothing installs until you say yes.

## Update, roll back, remove

- Update: say **sync my setup**. You see what changes before it applies.
- Roll back: say **roll back my last sync**.
- Remove: say **remove claude-manners**.

## Problems and ideas

Open an [issue](https://github.com/margarian-labs/claude-manners/issues/new/choose) with the bug or idea template.

## License

MIT for this repo's own content, see [LICENSE](LICENSE). Some skills include work from other open-source projects; their original copyright notices and licenses are in [THIRD-PARTY-NOTICES.md](payload/skills/THIRD-PARTY-NOTICES.md). The Margarian Labs name and logo, also in the images in `docs`, are not part of the MIT license. The vendored GSAP files in `docs/vendor/` are under GSAP's own standard license (see `docs/vendor/GSAP-LICENSE.md`), not MIT.

By [Margarian Labs](https://github.com/margarian-labs).
