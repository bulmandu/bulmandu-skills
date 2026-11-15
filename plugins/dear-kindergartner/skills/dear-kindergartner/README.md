# dear-kindergartner

Claude Code 스킬. 시스템을 처음 보는 사람에게 설명하듯 답하게 만든다.

**결론부터, 흐름은 그림으로, 원어는 각주로.**

## 왜 만들었나

에이전트에게 "이거 돌리면 슬랙에 알림 나가?"라고 물었더니
`_attention()`, `ActionScope.EXTERNAL_WRITE`, `slack_announce.py:21` 같은 말로 답이 돌아왔다.
틀린 답은 아니었지만, 그 시스템을 처음 써 보는 사람에게는 읽히지 않는 답이었다.

이 스킬은 그때의 답을 이렇게 바꾼다.

```
"네, 나갑니다. 단 나가기 전에 물어봅니다."

  문서 생성 (내 컴퓨터)
       │
       ▼
  "팀에 올릴까요? [y/N]"
       │
       ├─ n ──→ 끝. 아무것도 안 나감
       │
       └─ y ──→ 깃허브 푸시 ──→ "슬랙에 알릴까요? [y/N]"
```

## 설치

Claude Code에서:

```
/plugin marketplace add bulmandu/bulmandu-skills
/plugin install dear-kindergartner@bulmandu-skills
```

직접 복사하려면:

```bash
git clone git@github.com:bulmandu/bulmandu-skills.git
cp -R bulmandu-skills/plugins/dear-kindergartner/skills/dear-kindergartner ~/.claude/skills/
```

`~/.claude/skills/` 안에 있어야 Claude Code가 찾는다.

## 언제 켜지나

| 상황 | 동작 |
|---|---|
| "이거 뭐야", "왜 이래", "돌리면 어떻게 돼" | 자동 |
| 코드 고친 뒤 결과 보고 | 자동 |
| `/dear-kindergartner`, "쉽게 설명해줘" | 수동 호출 |
| "정확하게", "전문적으로", "결론만" | 꺼짐 |

## 내용

전부 [`SKILL.md`](SKILL.md) 한 파일에 있다. 출력 계약 5단계, 도식을 그릴 조건과 방법, 문장 규칙, 흔한 실패.
