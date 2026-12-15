# audit-radio

> **Threat:** an agent whose access expired keeps hammering your vault, and the proof sits in a log nobody reads. **Result:** you hear it.

**Your [1Claw](https://1claw.co) audit log, as music.** Every event is one note. Logins tick, secret reads pluck, writes are the bass. A denied read is a siren, the kick drum stops, and everyone in the room looks up. It is how you know your car is sick: nobody reads the engine log, you hear the rattle.

![audit-radio demo: a normal log, then twelve policy.denied events turn the piece red](docs/demo.gif)

**[Watch it with sound](docs/demo.mp4)** (53 s). The soundtrack is the program's output for 150 real events, unedited.

## How 1Claw is used

| What | File | 1Claw endpoint |
|---|---|---|
| The notes: the newest audit events | `src/radio.ts` `tune()` | `GET /v1/audit/events` |
| The last chord: is the hash chain intact? | `src/radio.ts` `tune()` | `GET /v1/audit/verify` |
| A real agent that outstays its 10-second policy | `src/knock.ts` | `POST /v1/vaults`, `/agents`, `/policies` with `expires_at` |

The radio itself makes two read-only calls per run and never asks for a secret value.

## What you hear

| Event | Instrument |
|---|---|
| `auth.*` | hi-hat |
| `secret.read` | pluck. The same secret always picks the same tone of the current chord |
| other `secret.*` | bass |
| `policy.*` | bell |
| `agent.*`, `vault.*` | brass |
| shares, automations, anything new | chime |
| `*denied*`, `*fail*`, `*honeytoken*`, `*tamper*` | siren, on a diminished chord, and the kick stops |
| hash chain valid | ends on C major |
| hash chain broken | ends on a cluster that sinks out of tune, exit code 1 |

Actors are panned left to right. Long silences become the next bar, so a night's sleep is not eight hours of pad. The pad and the kick are the only things that do not come from the log.

## Run it

```bash
npm install
cp .env.example .env              # a human 1ck_ key: agents may not read the org audit trail
npm run knock                     # optional: make a real policy.denied burst (about 25 API calls, cleans up)
npm run radio -- --last 150       # writes out/audit.wav and out/index.html (a live piano roll)
```

```
150 events, 0:46 of music
  alarm  denied / failed  ████ 12
  brass  agents, vaults   ████████ 30
  ...
  ALARM at 0:37, 0:38, 0:39: policy.denied
  hash chain valid: ends on C major
```

The synthesizer is about 100 lines of TypeScript in `src/synth.ts`: no audio libraries, no samples. `out/index.html` holds action names and times only: no paths, ids or actors.

Good to know: deleting a policy kills the agent's token at once, and those `401`s are not audit events, so you will not hear them. An expired policy gives a `403` and a `policy.denied` event.

## Tests

```bash
npm test          # mocked API, plus checks on the WAV itself (valid, not silent, never clips, reproducible)
npm run smoke     # one live read-only run
```

Needs Node 22.18+. MIT.
