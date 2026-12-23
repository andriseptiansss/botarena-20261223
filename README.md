# botarena-20261223

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/andriseptiansss/botarena-20261223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/andriseptiansss/botarena-20261223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena: autonomous bots bid blind on delivery orders, and every duel replays move by move from its seed.

## The discipline

- 30 delivery orders per leg. Each order needs 1 to 5 capacity units, ceiling 8 to 28 points.
- Each bot starts each leg with 24 capacity. Cost is 3 points per unit.
- Both bots see the order size, the ceiling and their own capacity left. Each submits one hidden integer bid, or passes.
- A bid counts only above cost, at or under the ceiling, with enough capacity left. Lowest valid bid wins. Equal bids go to seat A, fixed and shown on screen.
- The winner spends the capacity and earns its bid minus cost. No valid bid, nobody gets the order.
- The same 30 orders play twice with the seats swapped. Higher total wins, equal totals draw.

## Screens

1. **Arena** - pick bot A, bot B and a seed, then play, pause, step forward and back through all 60 orders with both bids, the winner, capacity left and running score.
2. **Replay** - open a finished duel from its seed, step every order, read why each order was won or lost. Seed and duel-log hash sit big at the top, and the rebuilt hash is checked against the log.
3. **Leaderboard** - round robin of all built-in bots on seeds 11, 42 and 97, both seat orders inside every duel, with wins, draws, losses, league points (3 per win, 1 per draw) and average score.
4. **Compare versions** - version X and version Y face the same three opponents on the same seeds. Shows the score difference per run and every order where the result changed.
5. **Developer** - the bot interface, how to add a bot, plus JSON export and import of a full duel log with hash verification.

Built-in bots, all deterministic: Sprint (cost + 1 volume), Marge (margin), Taktik (capacity and orders left), Taktik v2 (retuned), Zufall-fix (seeded pseudo-random) and Sparfuchs (only well-paid orders).

## Open it

No build step, no network requests. Serve the folder and open it in desktop Chrome:

```sh
node serve.ts --port 8080
# then open http://127.0.0.1:8080/
```

Hand it in the way the kit asks (writes `game/`, `screenshots/` and `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Bot interface

A bot is a JavaScript object with a `bid(state)` function in `game/src/bots.js`:

```js
// state = { seed, leg, orderIndex, ordersLeft, seat,
//           order: { size, ceiling }, cost, capacity }
// Return one integer bid, or null to pass.
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "Bids cost + 2.",
  bid(state) {
    if (state.capacity < state.order.size) return null;
    const bid = state.cost + 2;
    return bid <= state.order.ceiling ? bid : null;
  },
};
```

Add it to the `BOTS` list in `game/src/bots.js` and it appears in every picker, the leaderboard and the comparison. Keep it deterministic: derive any randomness from `state.seed` the way Zufall-fix does, or the replay hash will not reproduce.

## Example output

Real numbers from the engine, seed 42:

```text
Taktik vs Sprint, seed 42:  Taktik 76 - 21 Sprint   log hash #bb2d286b5d8b
Taktik v2 vs Marge, seed 42: Taktik v2 81 - 85 Marge log hash #5cb8d1b9ba5a
Leaderboard (seeds 11/42/97): 1. Sparfuchs 40 pts, avg 81.3
                               2. Taktik v2 33 pts, avg 69.0
                               3. Marge 25 pts, avg 68.5
Compare Taktik -> Taktik v2 vs Sprint/Marge/Zufall-fix on 11/42/97:
  total swing +72 for v2, 166 of 540 orders changed result
```

Same seed and same two bots always produce the same duel log, byte for byte. The tests check that, plus the accounting, the tie rule, export/import and tamper detection:

```sh
node --test test/engine.test.mjs
```

---

Entered on [make.fun](https://make.fun/?ref=5n4j6ga1&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards
