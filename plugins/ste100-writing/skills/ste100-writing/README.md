# ste100-writing

Claude Code가 남겨둘 문서를 ASD-STE100(Simplified Technical English) 원칙에 따라 한국어로 쓰게 하는 스킬이다.
읽는 사람이 한 번 읽고 같은 뜻으로만 이해하게 하는 것이 목표다.

## 적용 대상

Confluence·Notion 페이지, 위키, README, 설계 문서, 런북, 인수인계 문서, 상태 보고, PR 설명이 대상이다.
채팅 답변에는 적용하지 않는다.

작업 상태를 보고하는 문서는 `개요 → 현재 상태 → 남은 순서 → 확인 필요` 구조로 쓴다.
그 밖의 문서는 원래 구조를 유지하고 문장 규칙만 적용한다.

## 설치

```
/plugin marketplace add bulmandu/bulmandu-skills
/plugin install ste100-writing@bulmandu-skills
```

Confluence에 쓸 때 이 스킬을 반드시 적용하려면 `ste100-confluence` 훅도 설치한다.

```
/plugin install ste100-confluence@bulmandu-skills
```
