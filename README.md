<a href="https://margarian-labs.github.io/claude-manners/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner-light.png" alt="claude-manners by Margarian Labs. Claude, on its best behavior. Every part optional. You approve each one." width="100%"></picture></a>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/github/license/margarian-labs/claude-manners" alt="License: MIT"></a> <a href="#quick-start"><img src="https://img.shields.io/badge/platform-Windows-0078D6" alt="Platform: Windows"></a> <a href="https://github.com/margarian-labs/claude-manners/tags"><img src="https://img.shields.io/github/v/tag/margarian-labs/claude-manners?sort=date&amp;label=version" alt="Version"></a></p>

# claude-manners

A shared Claude Code setup for Windows. Every part optional, you approve each one.

Short answers, pushback when a plan looks wrong, a status line with your usage limits, a mode that finishes the task while you are away: rules, hooks, skills, agents and settings like these, each one yours to take or skip.

With the recommended parts, Opus leads each session as your team lead (MO, the main orchestrator) and checks every result; Sonnet workers do the parts that need judgment and Haiku workers every mechanical part. Before a big task it asks you questions first; a job with several streams gets one Sonnet sub-orchestrator (SO) per stream, and you get progress in percent. Fable 5.2 runs only when you ask for it.

### [Open the guide](https://margarian-labs.github.io/claude-manners/)

It shows how to start in 3 steps, what your agent will ask you, who does the work, and what each part does and costs.

## Quick start

You need Windows, Git for Windows (Git Bash), Node 18 or newer and Claude Code. No GitHub account is needed.

1. Clone the repo anywhere:
   ```
   git clone https://github.com/margarian-labs/claude-manners.git
   ```
2. Open Claude Code in the clone and say **Follow START.md**. Your agent checks your PC and installs the sync skill.
3. Answer install or skip for each part. You see what it solves, what it changes on your PC and what it costs.

Later, say **sync my setup** to get updates one by one, or **roll back my last sync** to undo one. With the Update notice part, Claude tells you when a new version is out. Say **remove claude-manners** to remove everything it installed; your own files stay.

## Suggest a change

Changed a rule, hook, skill or agent and want others to have it? With the Contribute part, say **suggest this to claude-manners**. Your Claude prepares the change, removes your personal values, runs the checks and, after your yes, files a suggestion issue. A bot in the repo turns it into a pull request, so you never fork the repo. For ideas and bugs, say **suggest an idea for claude-manners** or **report a bug in claude-manners**, or open an issue. You need a GitHub account and Git signed in to GitHub; GitHub CLI or a GitHub MCP server is used when present. The rules are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Safety

- Only the owner merges changes into this repo; anyone can read it and suggest a change.
- Every script, hook and settings change is shown as a real diff before you accept it. Risky settings (environment, permissions, MCP servers) need a typed confirmation; a hook gets a warning on its card.
- No secrets live here: keys stay in your own environment variables or local files.

## License

MIT for this repo's own content, see [LICENSE](LICENSE). Some skills include work from other open-source projects; their original copyright notices and licenses are in [THIRD-PARTY-NOTICES.md](payload/skills/THIRD-PARTY-NOTICES.md). The Margarian Labs name and logo, also inside the images in `docs`, are not covered by the MIT license; all rights reserved.

By [Margarian Labs](https://github.com/margarian-labs).
