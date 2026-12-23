# dune-desert

Claude Code를 쓰는 동안 컨텍스트가 찰수록 화면에 모래사막이 차오릅니다. 자동 압축 직전이면 모래가 화면을 거의 다 덮고, 가끔 모래벌레가 솟습니다. 챠니가 앞에서, 폴이 뒤에서 모래걷기로 지나갑니다.

## 필요한 것

- Mac, Orca 터미널 (다른 터미널에서는 확인하지 않았습니다)
- Claude Code, Python 3, Node 22.18 이상 (Node 24에서 확인했습니다)

## 설치

Claude Code에서 마켓플레이스를 등록합니다.

```
/plugin marketplace add bulmandu/bulmandu-skills
```

그다음 터미널에서 `dune` 명령을 만듭니다.

```
mkdir -p ~/.local/bin && ln -s ~/.claude/plugins/marketplaces/bulmandu-skills/plugins/dune-desert/stage/dune ~/.local/bin/dune
```

`dune: command not found`가 나오면 `~/.local/bin`을 PATH에 넣어 주세요.

`/plugin install dune-desert@bulmandu-skills`는 하지 않아도 됩니다. 이것만 설치하면 전체화면 대신 프롬프트 위에 작은 띠로 나옵니다.

## 켜기

`claude` 대신 `dune`을 씁니다. 옵션은 `claude`와 같습니다.

```
dune
dune --resume
```

### `claude`로 시작하고 `/dune`으로 켜기

`~/.zshrc` 맨 아래에 이 줄을 넣고 새 터미널을 엽니다.

```
export PATH="$HOME/.claude/plugins/marketplaces/bulmandu-skills/plugins/dune-desert/stage/bin:$PATH"
```

이제 `claude`는 사막이 꺼진 채로 시작합니다. 대화창에 `/dune`을 넣으면 켜지고, 한 번 더 넣으면 꺼집니다. `claude -p`나 `claude mcp` 같은 명령은 원래대로 돕니다. 되돌리려면 그 줄을 지웁니다.

## 조절하기

켠 다음 대화창에 입력합니다.

| 입력 | 동작 |
|---|---|
| `/dune` | 끄기/켜기 |
| `/dune opacity 30` | 진하기 (0-100, 기본 30) |
| `/dune worm`, `/dune storm` | 모래벌레, 모래폭풍 바로 보기 |
| `/dune level 80` | 80%까지 찬 모습 미리보기 |
| `/dune level auto` | 실제 양으로 되돌리기 |
| `/dune bg #282c34` | 터미널 배경색 맞추기 |

## 업데이트와 삭제

업데이트는 Claude Code에서 합니다. 켜져 있던 `dune`은 다시 켜야 바뀝니다.

```
/plugin marketplace update bulmandu-skills
```

삭제는 터미널에서 합니다.

```
rm ~/.local/bin/dune
```

`~/.zshrc`에 줄을 넣었다면 그 줄도 지웁니다.
