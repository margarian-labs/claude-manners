---
id: 2026-11-30-diagram-craft-rules
title: Diagram craft - plan line, remove test, right-angle lines, accessible SVG
kind: change
level: recommended
part: skill-diagram-craft
touches:
  - skills/diagram-craft/SKILL.md
  - skills/diagram-craft/SOURCES.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: untested
risk: Text only - a few lines in the skill and one in its sources note; no code runs, no network.
undo: Roll back this version, or restore skills/diagram-craft/SKILL.md and skills/diagram-craft/SOURCES.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

Eight short rules join the diagram-craft skill:

- **Plan first:** one line with the type, the size and what is left out, before drawing.
- **Remove test:** each node, arrow and label stays only if the reader needs it. A label that carries meaning is still never deleted to fix spacing.
- **Connectors:** horizontal or vertical with right-angle bends, no diagonals. Lifecycle arcs, hub spokes and Mermaid are exceptions.
- **Edge labels:** on an opaque mask, with a 6-10px gap from the line.
- **Legend:** a strip under the diagram, never inside it.
- **Access:** an inline SVG carries `role="img"`, a title and a description.
- **Contrast:** text at least 4.5:1, lines and marks at least 3:1.
- **Depth:** no shadows; borders separate boxes.

The crowding limit stays at about 12 nodes.

## Why

The rules come from comparing the skill with cathrynlavery/diagram-design (MIT) on 2026-11-30 and are written in our own words. Our skill had no rule for diagonal lines, legend placement, contrast or screen readers.

## How it affects the agent

Before drawing, the agent says in one line what it will draw, so you can redirect it early. Diagrams come out with fewer parts and straighter lines. Nothing loads into every session; the skill costs about 420 more tokens when it is used.

## Undo

Roll back this version, or restore `skills/diagram-craft/SKILL.md` and `skills/diagram-craft/SOURCES.md` from the previous version.
