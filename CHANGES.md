# Changes

## v2026.12.09.4 - 2026-12-09

- The README shows two short examples, orchestration (-o) and away mode (-away), as a small part of what the setup does.

## v2026.12.09.3 - 2026-12-09

- The README shows the guest promises as a checklist and daily use as chat examples.

## v2026.12.09.2 - 2026-12-09

- The README is rewritten: what claude-manners is, what it promises, and how to install, update, roll back and remove it.
- Before you say yes, the install summary is now shown in full, word for word.
- Hooks point at the folder claude-manners is installed in, also when that is not ~/.claude.
- The "try it first" note suggests -o when Planning is installed, and the summary no longer lists parts that have nothing to install.
- Hook state is kept next to the hook scripts.

## v2026.12.09.1 - 2026-12-09

- If you installed an earlier claude-manners, say "remove claude-manners" in the old setup before you pull this version: this release changes where everything lives.
- Everything claude-manners adds now lives in its own folder, claude-manners/, inside your Claude folder.
- One rule file, rules/claude-manners.md, replaces the many rule files of before. It is rebuilt from the parts you chose.
- Your settings file is changed only through recorded merges, so every change can be undone.
- Installing asks one set of questions: Core + recommended, Core only, or Let me pick. Each of the 13 questions comes with cards that explain what a part does and what it costs.
- You see one summary of everything that will happen and give one yes.
- Updating shows this list first and changes nothing until you say yes.
- Removing claude-manners takes off everything it recorded and puts back what it replaced from backup.
- A short notice tells you when a new version is out. It is on by default and you can turn it off.
- This list of changes per release replaces the proposal cards of before.
- Settings:
  - statusLine: set only when you pick the status line, your own is backed up and restored on removal
  - hooks: added next to yours, removed again on uninstall
