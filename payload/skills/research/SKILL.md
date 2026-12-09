---
name: research
description: Investigate a question against high-trust primary sources and report the findings with sources. Use when the user wants a topic researched, docs or API facts gathered, or reading legwork delegated to a background agent. Only for research that takes real reading; quick facts are answered directly.
---

Use this only for research that takes real reading. Quick facts are answered directly, without a background agent.

Spin up a **background agent** to do the research, so you keep working while it reads. Start it with a fresh context window.

Its job:

1. Investigate the question against **primary sources** (official docs, source code, specs, first-party APIs), not a secondary write-up of them. Follow every claim back to the source that owns it.
2. Cite each claim's source.
3. Write the findings to a Markdown file in the repo only when the user asks for it or the repo already has a notes or research folder (then match its convention). Otherwise answer in chat with the sources, or save the file to the session scratchpad and say where.
