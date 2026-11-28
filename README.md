# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tukangfitnah/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tukangfitnah/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun bounty `token-radar-01`: it scores every pre-token protocol in a sealed DefiLlama snapshot by implied launch value and ranks them on a static dashboard, with a concrete farm plan per protocol.

## Model (radar-2)

- Base multiple derived from the snapshot itself: trimmed median market-cap/TVL of live protocols with TVL ≥ $50M and ratio in [0.01, 10] (0.12694 on this snapshot; fallback 0.25).
- Growth adjustment clamped to [-60, +120]%, weight 0.5; maturity factor 0.6–1.0 by protocol age.
- Board: the 40-protocol watchlist plus the 160 highest-value early protocols (200 rows); live-token protocols listed separately.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22, standard library only. The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory.

## License

MIT — see LICENSE.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
