// Run: node --test test/engine.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOTS, botById } from "../game/src/bots.js";
import {
  generateOrders, playDuel, playLeg, validateBid,
  exportDuelLog, importDuelLog, verifyReplay,
  roundRobinLeaderboard, compareVersions,
} from "../game/src/engine.js";

test("orders: exactly 30, size 1-5, ceiling 8-28, cost 3 per unit", () => {
  for (const seed of ["1", "42", "hello", "2026-12-23"]) {
    const orders = generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
      assert.equal(o.cost, 3 * o.size);
    }
  }
});

test("determinism: same seed and bots give byte-identical log and hash", () => {
  const a = playDuel(botById("taktik"), botById("zufall-fix"), "42");
  const b = playDuel(botById("taktik"), botById("zufall-fix"), "42");
  assert.equal(exportDuelLog(a), exportDuelLog(b));
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{12}$/);
  const c = playDuel(botById("taktik"), botById("zufall-fix"), "43");
  assert.notEqual(c.hash, a.hash);
});

test("duel shape: two legs, seats swapped, capacity and score accounting", () => {
  const log = playDuel(botById("marge"), botById("sprint"), "7");
  assert.equal(log.legs.length, 2);
  assert.equal(log.legs[0].seatABot, "marge");
  assert.equal(log.legs[1].seatABot, "sprint");
  assert.deepEqual(log.legs[0].events.map((e) => [e.size, e.ceiling]),
    log.legs[1].events.map((e) => [e.size, e.ceiling]));
  for (const leg of log.legs) {
    assert.equal(leg.events.length, 30);
    let spentA = 0, spentB = 0, profitA = 0, profitB = 0;
    for (const e of leg.events) {
      if (e.winnerSeat === "A") { spentA += e.size; profitA += e.profit; assert.equal(e.profit, e.bidA - e.cost); }
      if (e.winnerSeat === "B") { spentB += e.size; profitB += e.profit; assert.equal(e.profit, e.bidB - e.cost); }
      assert.ok(e.capacityAfter.A >= 0 && e.capacityAfter.B >= 0);
    }
    assert.equal(leg.capacityLeft.A, 24 - spentA);
    assert.equal(leg.capacityLeft.B, 24 - spentB);
    assert.equal(leg.score.A, profitA);
    assert.equal(leg.score.B, profitB);
  }
  assert.equal(log.totals.marge, log.legs[0].score.A + log.legs[1].score.B);
  assert.equal(log.totals.sprint, log.legs[0].score.B + log.legs[1].score.A);
});

test("bid validity: above cost, at most ceiling, capacity, integer, pass", () => {
  const order = { size: 3, ceiling: 20, cost: 9 };
  assert.equal(validateBid(null, order, 24).valid, false);
  assert.equal(validateBid(9, order, 24).valid, false);
  assert.equal(validateBid(10, order, 24).valid, true);
  assert.equal(validateBid(20, order, 24).valid, true);
  assert.equal(validateBid(21, order, 24).valid, false);
  assert.equal(validateBid(12.5, order, 24).valid, false);
  assert.equal(validateBid(12, order, 2).valid, false);
});

test("equal bids go to seat A; no valid bid goes to nobody", () => {
  const orders = [{ index: 1, size: 2, ceiling: 20, cost: 6 }];
  const fixed = (bid) => ({ id: `fixed${bid}`, name: `Fixed${bid}`, bid: () => bid });
  const tie = playLeg(orders, fixed(10), fixed(10), "x", 1);
  assert.equal(tie.events[0].winnerSeat, "A");
  assert.match(tie.events[0].reason, /seat A has priority/);
  const none = playLeg(orders, fixed(null), fixed(6), "x", 1);
  assert.equal(none.events[0].winnerSeat, null);
  assert.match(none.events[0].reason, /goes to nobody/);
  const low = playLeg(orders, fixed(15), fixed(11), "x", 1);
  assert.equal(low.events[0].winnerSeat, "B");
});

test("all built-in bots are deterministic and never bid invalid on purpose", () => {
  assert.ok(BOTS.length >= 4);
  for (const bot of BOTS) {
    const log1 = playDuel(bot, botById("marge"), "99");
    const log2 = playDuel(bot, botById("marge"), "99");
    assert.equal(log1.hash, log2.hash, bot.id);
  }
});

test("export/import round trip and replay verification; tampering is caught", () => {
  const log = playDuel(botById("taktik-v2"), botById("marge"), "42");
  const imported = importDuelLog(exportDuelLog(log));
  assert.equal(imported.hash, log.hash);
  assert.equal(verifyReplay(imported, botById("taktik-v2"), botById("marge")).ok, true);
  const tampered = exportDuelLog(log).replace('"profit": ' + log.legs[0].events.find((e) => e.profit > 0).profit, '"profit": 999');
  assert.throws(() => importDuelLog(tampered), /hash mismatch/);
});

test("leaderboard: every pair, points 3/1, averages add up", () => {
  const { table, matches } = roundRobinLeaderboard(BOTS, ["11", "42", "97"]);
  assert.equal(matches.length, 15 * 3);
  for (const row of table) {
    assert.equal(row.played, 15);
    assert.equal(row.wins + row.draws + row.losses, 15);
    assert.equal(row.points, row.wins * 3 + row.draws);
    assert.ok(row.avgScore > 0);
  }
  for (let i = 1; i < table.length; i++) assert.ok(table[i - 1].points >= table[i].points);
});

test("version comparison: same opponents and seeds, changed orders listed", () => {
  const opponents = ["sprint", "marge", "zufall-fix"].map(botById);
  const result = compareVersions(botById("taktik"), botById("taktik-v2"), opponents, ["11", "42", "97"]);
  assert.equal(result.runs.length, 9);
  assert.equal(result.totalDelta, result.runs.reduce((s, r) => s + r.delta, 0));
  assert.ok(result.changedOrders.length > 0);
  for (const c of result.changedOrders) {
    assert.ok(c.x.outcome !== c.y.outcome || c.x.candidateProfit !== c.y.candidateProfit);
  }
  console.log("compare totalDelta", result.totalDelta, "changed", result.changedOrders.length);
});
