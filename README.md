# bulmandu-skills

bulmandu가 만든 Claude Code 스킬 모음.

## 설치

Claude Code에서 마켓플레이스를 한 번 등록하고, 원하는 플러그인을 골라 설치한다.

```
/plugin marketplace add bulmandu/bulmandu-skills
/plugin install dear-kindergartner@bulmandu-skills
```

## 플러그인

| 플러그인 | 종류 | 하는 일 |
|---|---|---|
| [dear-kindergartner](plugins/dear-kindergartner/skills/dear-kindergartner) | 스킬 | 시스템을 처음 보는 사람에게 설명하듯 답한다. |
| [ste100-writing](plugins/ste100-writing/skills/ste100-writing) | 스킬 | 남겨둘 문서(Confluence, README, PR 설명 등)를 ASD-STE100 원칙으로 쓴다. |
| [ste100-confluence](plugins/ste100-confluence) | 훅 | Confluence 페이지를 쓰기 전에 `ste100-writing` 스킬을 반드시 로드하게 한다. **`ste100-writing`과 함께 설치한다.** |
| [dune-desert](plugins/dune-desert) | 화면 | 컨텍스트가 찰수록 화면에 모래사막이 차오른다. **설치 방법이 달라 폴더의 README를 따른다.** |

`ste100-writing`만 설치하면 Claude가 상황을 보고 스킬을 고른다.
`ste100-confluence`도 함께 설치하면 Confluence에 쓸 때는 이 스킬이 항상 적용된다.

```
/plugin install ste100-writing@bulmandu-skills
/plugin install ste100-confluence@bulmandu-skills
```

## 구조

```
.claude-plugin/marketplace.json     ← 플러그인 목록
plugins/<플러그인>/
├── skills/<스킬>/SKILL.md           ← 스킬 본문 (영어로 쓴다)
└── hooks/hooks.json                ← 훅 (있을 때만)
```

플러그인마다 폴더를 따로 둔다. 루트에 `hooks/`나 `skills/`를 두면 모든 플러그인이 그것을 함께 읽는다.

## 플러그인 추가하기

1. `plugins/<이름>/` 아래에 `skills/<스킬>/SKILL.md`나 `hooks/hooks.json`을 만든다.
2. `.claude-plugin/marketplace.json`의 `plugins`에 항목을 추가한다 (`source: "./plugins/<이름>"`, `strict: false`).
3. 위 표에 한 줄 추가한다.
4. `claude plugin validate .`를 실행한다.

## 고친 내용 배포하기

1. 스킬이나 훅을 수정한다.
2. `marketplace.json`에서 해당 플러그인의 `version`을 올린다.
3. push한다. 사용자는 `/plugin marketplace update bulmandu-skills`를 실행해 받는다.
