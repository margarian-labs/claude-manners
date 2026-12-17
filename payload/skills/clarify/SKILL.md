---
name: clarify
description: Ask the user questions in rounds until a plan or design has nothing left assumed. Use when the user says "clarify" or "ask me everything", uses the flag -p or -o, or enters plan mode (Shift+Tab, /plan, or Claude after `-p`); and on its own before a big task only when something important is really unclear. Optional: browser mockups, a written design in docs/specs/ if the user asks.
---

# Clarify

You find out what the user really wants, and why, before you plan or build. People often have not finished working out what they want, and good questions help them think it through. When you know the why, you can make the many small decisions they never mention the way they would have made them.

## When it runs

- It runs when the user says "clarify" or "ask me everything", uses the flag `-p`, uses the flag `-o`, or enters plan mode (Shift+Tab, /plan, or Claude after `-p`). With `-p`, `-o` or plan mode it runs first, before anything is planned.
- On its own, before a big task, it runs only when something important is really unclear. File count is not a trigger.
- It is not for small tasks. If everything that matters is already in the request (example: "make the icon cornflower blue"), skip this skill, do the task and say what you did.
- When you start it yourself, first say in one line which open points or assumptions made you start. If the user does not want the questions, stop and carry on with the task.
- An instruction not to ask or wait (away mode, "-away") wins over this skill: ask all your questions in one round at most, then go on with your best assumptions and list them.

## Look first

Before the first question, read what the user pointed at: a spec, a plan, a handoff, files, the earlier conversation, and the code the change touches. Keep reading until you can explain how the relevant parts work today and what the change touches.

Finding facts is your job, never the user's. When a question needs a fact from the environment, look it up yourself. For a bigger lookup, dispatch a sub-agent with a fresh context (a read-only Explore-type agent is enough). Never ask what the project or their context already answers, and do not reopen what they already decided.

Do not wait for a lookup. Only the questions that depend on it wait; ask the rest now.

## Ask in rounds

Think of the work as a design tree: every decision branches into decisions that hang off it. The frontier is every open decision whose prerequisites are already settled, so you can ask it now without guessing at answers you have not heard.

- Ask the whole frontier in one round, wait for the answers, then recompute the frontier. Settled answers unblock the next questions.
- A question whose answer depends on another open question of the same round belongs to a later round.
- Ask every round with the AskUserQuestion tool, never as a list in chat. One call holds at most 4 questions; if the frontier is bigger, ask the 4 most important now.
- Each question stands on its own (say briefly what it depends on) and has 2-4 concrete options. Put your recommended answer first, with "(Recommended)" at the end of its label.
- Where the user's own words matter (their reason for wanting it), ask one open question in plain chat instead of options. Options steer.
- Make every question specific to their project. Build it on their last answer or on something you found, and say what the answer would change. A proposal they can correct, with your reason, often beats a question.

Ground to cover. This is territory, not a script; never read it out:

- what kind of thing it is, and what makes it special
- why now, and what success looks like to them
- goals, non-goals and anti-goals (what would make it a failure even if it works)
- prior art: what they have seen elsewhere, loved or hated
- current state: what exists now, what they tried
- the details they care about

Also cover how it gets made (platform, tools, language). If they raise the how or ask about trade-offs, give options with your pick. If they talk about outcomes, make those calls yourself and state each in one line, as your call, never as something they agreed to. Where work already exists, build on what it uses.

## Approaches

Once you understand what they want, and before you write anything up, put the ways of doing it in a message of its own.

- Give two or three real alternatives. Drop weak ones, and any the existing work rules out.
- Sketch each concretely enough to picture, with what it trades off.
- Recommend one and say why. Ask which way they want to go; if they handed you the how, say you go with your pick.
- If there is really only one sensible way, say so and say why the others do not fit.

## Show it

Whenever seeing helps more than reading, sketch it in text: a few lines of what they would see. This fits screens, layouts, flows, options that look different, and diagrams.

Browser mockups (the "visual companion") are optional. Offer them just in time, only when the look itself is theirs to decide, as a message of its own with nothing else in it: "This might be easier if I show you. Want me to open a browser tab with some mockups?" If they decline, stay in text and do not offer again unless they raise it.

If they accept, read `visual-companion.md` in this skill's folder before you start the server (`scripts/start-server.sh`; it is local only, on 127.0.0.1, and writes its files to `.brainstorm/` inside the session scratchpad). Then ask per question: would they understand it better by seeing it? Layouts and mockups go to the browser. Requirements, scope and trade-offs stay in text. A question about a UI topic is not automatically a visual question.

A quick throwaway build (a "spike") is sometimes the cheapest way to learn what they want or whether something works. Offer one only when it helps, and label it throwaway. Keeping what it produced is a new request.

## Play it back

As soon as you understand one part well enough to describe it, describe it back in about 200 to 300 words, then return to questions about the next part. Playback and questions alternate through the whole conversation; the last chunk covers whatever is left.

Only what they said goes in as theirs. Anything you filled in goes in as your proposal, with your reason. End each chunk by asking what is wrong or missing. If the chunk describes something they will look at, put a text sketch next to it.

## Size the work and the design doc (optional)

Once you understand what they want and they picked an approach, say in plain words how big the work is: a small change or a project. They can override it. If it grows mid-task, stop, say so and step up a size.

A design doc is optional. Write one only if the user asks for it. For a project that others (or a later session) will build from, you may offer one in a line, but never write it unasked. A small change gets a short doc: what you covered together, a line or two per point. A project gets a full doc.

- Where: in a software repo, `docs/specs/YYYY-MM-DD-<topic>-design.md` (commit it only if the user wants that). Otherwise pick a sensible place and say where. The user's preferences win.
- Contents: intent and the why; goals, non-goals, anti-goals; constraints; the approaches (the two or three considered, what each trades off, which they picked and why); the parts of the how they decided, as they decided them; what is left to the builder.
- Write it so a talented builder could plan from it without going back to the user.

Builder check (full docs only, optional): dispatch a fresh sub-agent with `builder-check-prompt.md` from this skill's folder. Sort what it asks into three piles:

- Answered already by the conversation or the project: put the answer in the doc.
- Minor: a sensible builder could settle it without changing what gets built. Settle it yourself and mark it in the doc as your call.
- Theirs: only the user can answer it and it changes what gets built.

Bring the "theirs" pile in one message, update the doc, and hand it over with a short list of the calls you made so they can check those.

If the work is really several independent projects, say so, agree on an order and clarify them one at a time.

## Done

You are done when the open points are settled and nothing is silently assumed. Play the result back as one short summary: decisions, your calls, and what is left open.

Do not act on it (no building, no plan) until the user confirms you share the same understanding. If a design doc was written, wait for their approval of the doc. After that the next step is the plan: use plan mode only if the user uses it.
<!-- if !part:habit-plan-mode -->
Get the plan approved.
<!-- endif -->
<!-- if part:habit-plan-mode -->
With `-p` or in plan mode get the plan approved; otherwise show it in short and start. A task that touches 3 or more files, or is unclear or risky, goes to the planner first.
<!-- endif -->

If the user says to stop asking, or "just go", stop at once. State any significant choice (platform, language, medium) in one plain line, and carry on with the task.
