# bulmandu-skills

bulmandu가 만든 Claude Code 스킬 모음.

## 설치

Claude Code에서 마켓플레이스를 한 번 등록하고, 원하는 스킬을 골라 설치한다.

```
/plugin marketplace add bulmandu/bulmandu-skills
/plugin install dear-kindergartner@bulmandu-skills
```

마켓플레이스 없이 쓰려면 스킬 폴더를 직접 복사해도 된다.

```bash
git clone git@github.com:bulmandu/bulmandu-skills.git
cp -R bulmandu-skills/skills/dear-kindergartner ~/.claude/skills/
```

## 스킬

| 스킬 | 하는 일 |
|---|---|
| [dear-kindergartner](skills/dear-kindergartner) | 시스템을 처음 보는 사람에게 설명하듯 답한다. 결론부터, 흐름은 그림으로, 원어는 각주로. |

## 구조

```
.claude-plugin/marketplace.json   ← 플러그인 목록 (스킬 하나 = 플러그인 하나)
skills/<스킬 이름>/SKILL.md        ← 스킬 본문
```

## 스킬 추가하기

1. `skills/<이름>/SKILL.md` 작성
2. `.claude-plugin/marketplace.json`의 `plugins`에 항목 추가 (`skills`에 `./skills/<이름>`)
3. 위 표에 한 줄 추가
