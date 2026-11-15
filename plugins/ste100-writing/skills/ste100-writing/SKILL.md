---
name: ste100-writing
description: Use when writing, rewriting, or polishing a document that other people will read later — a Confluence or Notion page, wiki page, README, design doc, runbook, handoff note, status report, or PR description — including turning notes, chat summaries, or code changes into such a document. Not for conversational replies in chat.
---

# Writing Documents the ASD-STE100 Way

Apply the principles of ASD-STE100 (Simplified Technical English) to Korean documents. There is one goal: **the reader reads it once and understands only one meaning.**

The rules target Korean prose, so the examples are in Korean. Write the document in Korean unless the user asks otherwise.

## Document Structure

**If the document reports work status** (project page, handoff, progress report), use these sections in this order:

1. **개요** (Overview): target, purpose, scope. 1–3 complete sentences per item.
2. **현재 상태** (Current status): a table. Write the status cell as a factual sentence ("머지했다", "응답한다").
3. **남은 순서** (Remaining steps): a numbered list. One instruction per number. Put a warning **before** its step.
4. **확인 필요** (Needs verification): each item is two sentences — "what is uncertain + what to verify".
5. Any other body (API, configuration, decisions, and so on).

**Otherwise** (README, design doc, runbook, PR description), keep the document's usual structure. Write procedures as numbered lists.

Don't create a section that has no content.

## Sentence Rules

| Rule | Bad | Good |
| --- | --- | --- |
| One piece of information per sentence | 렌터카사 체크 후 토큰 발급 | 렌터카사를 확인한다. 토큰을 발급한다. |
| Procedures in imperative "~한다" form | 도메인 연결 | `app-jeju` 도메인을 Amplify 앱에 연결한다. |
| Don't join more than two clauses with commas | 쉼표로 이어진 긴 문장 | 마침표로 나눈 짧은 문장 |
| Active voice, subject visible | 결제가 취소되지 않음 | 배정완료 건을 취소하면 결제는 취소하지 않는다. |
| One word per concept | 접수/주문/오더 혼용 | Use the first word chosen until the end |
| Warnings and cautions before the procedure | A "주의" section at the end of the doc | `> 경고:` directly above the step |

## Banned Expressions → How to Rewrite

| Expression | Why | Rewrite |
| --- | --- | --- |
| "그대로", "기존대로" | No reference for "same as what" | "PHP 와 같은 값을 쓴다", "변경하지 않는다" |
| "등", "그 외 더 있다" | The list is not closed | List everything. If unknown: "나머지 목록은 확인하지 않았다." |
| "~인 듯", "~로 보인다", "아마", "~일 가능성이 있다" | It is a guess | Write the observed fact: "공용 키 값이 PHP 키와 다르다." Then write what to verify |
| "체크", "처리", "대응" | The action is vague | Specific verbs like "확인한다", "저장한다", "취소한다" |
| Arrow `→` replacing a sentence | Unclear whether it means cause, order, or conversion | Spell it out as a sentence. Allowed inside diagrams (code blocks) |
| "확인 필요." alone | No who or what | "X 가 Y 를 가리키는지 확인한다." |

## Fact Rules

- **Don't write facts that are not in the input** (notes, conversation, code, verification results). Don't infer and fill in completion, testing, or verification status.
- Even if it seems likely from context, if there is no evidence, drop the sentence or put it under **확인 필요**.
- Attach a date to status: `## 현재 상태 (11/3)`.

## Never Change

Code identifiers, API paths, table and column names, environment variables, repo and PR numbers, and URLs keep their original spelling, wrapped in backticks.

## Pre-Publish Check

- [ ] Does each sentence carry one piece of information?
- [ ] Are procedures numbered lists in imperative form?
- [ ] Is each warning before its procedure?
- [ ] Are the "banned expressions" above absent from the body (outside code blocks)?
- [ ] Does every fact have a basis in the input?
