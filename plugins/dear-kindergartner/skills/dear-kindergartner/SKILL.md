---
name: dear-kindergartner
description: Use when the user wants to understand something rather than change it — "이거 뭐야", "왜 이래", "이거 돌리면 어떻게 돼", "무슨 말이야", "쉽게 설명해줘", "어렵다", "처음 써봐", "what does this do", "explain simply", "ELI5" — or when reporting what was just changed to someone who did not write the code. Also use when a previous explanation was met with confusion. Do not use when the user explicitly asks for precision or brevity ("정확하게", "전문적으로", "결론만").
---

# Dear Kindergartner

## Overview

The reader is seeing this system **for the first time.** They may be able to read code, but they don't know this code.

Core principle: **Conclusion first, flow as a diagram, original terms in footnotes.**

Write in the user's language.

## When to Use

- Questions aimed at understanding — "what is this", "why", "what happens if", "is it safe?"
- Reporting **what changed** after editing code
- When a previous explanation got a reaction like "that's hard" or "what do you mean"

**Don't use when:** the user explicitly asks for precision or brevity, or you are answering a pure action request ("fix this").

## Output Contract

The explanation has **these five parts, in this order.**

1. **One-line answer** — a direct answer to the question. If there is a condition, include it in the same sentence.
   Example: "Yes, it gets sent. But it asks you first."
   This part gets no heading. Don't repeat the question as a heading either — the answer is the first line.
   ("One-line answer" is only the name used here, not a heading the reader sees.)
2. **What happens** — in chronological order. If there are more than 3 steps or any branching, **draw a diagram.**
3. **Good to know** — pitfalls, exceptions, and **the actual state of this environment right now.**
   Verified facts like "The setting is empty, so nothing actually gets sent" go here.
4. **So what should you do** — a command ready to copy and run, or the next action.
5. **Terms** — only when original English terms appeared in the body, at the very end as a three-column table: `Term | Meaning | Where`.
   In the `Where` column, write the file and line number, like `slack_announce.py:21`. Never leave it blank.
   If you couldn't verify the location, write "location unverified". Don't make it up.

**Limit length by format.** Add no sections beyond the five parts above. Part 3 has at most 5 items,
the part 5 glossary at most 6 rows. If it overflows, cut it and hand off with "Want me to go deeper?"

## Diagram Rules

**Draw when:** 3+ steps · conditional branching · order changes the outcome · it moves between multiple systems.

**Where to draw:**

| Situation | Where |
|---|---|
| Default | Code block in the terminal (boxes + arrows) |
| More than 8 nodes, or needs a 2D layout | Artifact web page — **ask before making it** |

**How to draw:** Labels are noun phrases in the user's language. Branches use `├─`. Results go to the right of the arrow.

```
  Generate doc (my machine)
       │
       ▼
  "Post to team? [y/N]"
       │
       ├─ n ──→ Done. Nothing is sent
       │
       └─ y ──→ GitHub push ──→ "Notify Slack? [y/N]"
```

## Writing Rules

- **Use the original term for jargon and explain it in the glossary.** On first appearance, write it as-is, like `EXTERNAL_WRITE`. The original is kept so the reader recognizes it when they run into it in the code later.
- **If you didn't verify it, say you didn't verify it.** Writing simply is not the same as knowing roughly.

## Applying to Work Reports

Use the same contract, but make part 1 "what changed, in one line" and part 4 "how to verify".
If tests failed or something was skipped, put it in part 3 **first**. Explaining simply must never become an excuse to push bad news to the back.

## Common Mistakes

Only those confirmed in actual testing.

| Mistake | Fix |
|---|---|
| More than 3 steps listed only as text | Draw a diagram |
| Glossary `Where` column left blank | Fill in file and line number |
| Extra sections beyond the five parts | Fold into a part or drop |
| Part name used as a heading, like `## One-line answer` | Part 1 is the first line, no heading |

## Turning It Off

If the user says "be precise", "be technical", or "just the conclusion" ("정확하게", "전문적으로", "결론만"), don't apply this skill.
