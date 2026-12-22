# Check a whole app in depth

For an app that is too big to read in one go, or when the user asks for a deep check. It covers all 23 checks.

<!-- if part:plugin-claude-security -->
## First choice: the Claude Security scan

- Offer it when the skill `claude-security:claude-security` and the Workflow tool are both there. It asks its own question about time and tokens; let it. Start it only after a yes.
- Its findings are candidates: prove them as in SKILL.md. Then go through the 23 checks for what it does not cover: packages, settings, deploy files and missing protections. Keep its report folder out of every deploy.
- Without the Workflow tool the scan cannot run. Say: "The Claude Security scan needs workflows, and they are off here. You can turn them on in /config and start a new session. I can do the smaller check now." Never change that setting yourself.

## Otherwise: the smaller check
<!-- endif -->

1. Make the map from SKILL.md yourself: entry points, roles, data, money, files, deploy files.
2. Small app: you search, one fresh agent disproves. Bigger app: four agents search side by side, each with its part of the map and its checks:
   - login and access: 1, 2, 3, 5, 14, 16, 17, 18
   - input, database and uploads: 6, 7, 8, 12, 20
   - secrets, settings and packages: 4, 13, 21, 23
   - web, money and production: 9, 10, 11, 15, 19, 22
3. A fresh agent then tries to disprove every finding. Give it only the claim and `path:line`, never the reasons. It answers "holds", "does not hold" or "cannot tell", with the line that decides.
4. Agents only read, and they get steps 1 and 8 of "The check" in SKILL.md word for word. Without sub-agents, do the second pass yourself and say so.
5. Report as in SKILL.md. Add which parts of the map nobody read, one line for each rejected finding, and "smaller check, not the Claude Security scan" when that is what ran.
