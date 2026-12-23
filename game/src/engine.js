// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// 30 orders, size 1-5, ceiling 8-28, cost 3 per unit, 24 capacity each.
// Lowest valid bid wins, equal bids go to seat A (fixed, shown in the UI).
// The same 30 orders are played twice with the seats swapped; totals decide.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = "A";

export function hashSeed(seed) {
  const text = String(seed);
  let h1 = 1779033703;
  let h2 = 3144134277;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 3432918353);
    h1 = (h1 << 13) | (h1 >>> 19);
    h2 = Math.imul(h2 ^ ch, 461845907);
    h2 = (h2 << 15) | (h2 >>> 17);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4294967296 + (h1 >>> 0);
}

export function mulberry32(seedNumber) {
  let a = seedNumber >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = mulberry32(hashSeed(seed) % 4294967296);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const cost = COST_PER_UNIT * size;
    // Ceiling stays inside 8..28 and usually leaves some room over cost,
    // but a big order can still land with a ceiling no bid can beat.
    const ceiling = Math.min(28, Math.max(8, cost + 1 + Math.floor(rng() * 13)));
    orders.push({ index: i + 1, size, ceiling, cost });
  }
  return orders;
}

export function validateBid(bid, order, capacity) {
  if (bid === null || bid === undefined) return { valid: false, why: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, why: "not an integer" };
  if (capacity < order.size) return { valid: false, why: "not enough capacity" };
  if (bid <= order.cost) return { valid: false, why: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, why: `bid ${bid} is over ceiling ${order.ceiling}` };
  return { valid: true, why: "valid" };
}

function visibleState(seed, leg, order, seat, capacity) {
  return {
    seed,
    leg,
    orderIndex: order.index,
    ordersLeft: ORDERS_PER_DUEL - order.index + 1,
    seat,
    order: { size: order.size, ceiling: order.ceiling },
    cost: order.cost,
    capacity,
  };
}

export function playLeg(orders, seatABot, seatBBot, seed, leg) {
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const events = [];
  for (const order of orders) {
    const bidA = seatABot.bid(visibleState(seed, leg, order, "A", capacity.A));
    const bidB = seatBBot.bid(visibleState(seed, leg, order, "B", capacity.B));
    const checkA = validateBid(bidA, order, capacity.A);
    const checkB = validateBid(bidB, order, capacity.B);
    let winnerSeat = null;
    let reason;
    if (checkA.valid && checkB.valid) {
      if (bidA < bidB) {
        winnerSeat = "A";
        reason = `${seatABot.name} undercut ${seatBBot.name}, ${bidA} against ${bidB}`;
      } else if (bidB < bidA) {
        winnerSeat = "B";
        reason = `${seatBBot.name} undercut ${seatABot.name}, ${bidB} against ${bidA}`;
      } else {
        winnerSeat = SEAT_PRIORITY;
        reason = `equal bids at ${bidA}, seat ${SEAT_PRIORITY} has priority`;
      }
    } else if (checkA.valid) {
      winnerSeat = "A";
      reason = `only ${seatABot.name} bid valid (${seatBBot.name} ${checkB.why})`;
    } else if (checkB.valid) {
      winnerSeat = "B";
      reason = `only ${seatBBot.name} bid valid (${seatABot.name} ${checkA.why})`;
    } else {
      reason = `no valid bid (${seatABot.name} ${checkA.why}, ${seatBBot.name} ${checkB.why}), order goes to nobody`;
    }
    let profit = 0;
    if (winnerSeat) {
      const winningBid = winnerSeat === "A" ? bidA : bidB;
      profit = winningBid - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    events.push({
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seatABot: seatABot.id,
      seatBBot: seatBBot.id,
      bidA: bidA ?? null,
      bidB: bidB ?? null,
      validA: checkA.valid,
      validB: checkB.valid,
      winnerSeat,
      winnerBot: winnerSeat === "A" ? seatABot.id : winnerSeat === "B" ? seatBBot.id : null,
      profit,
      reason,
      capacityAfter: { ...capacity },
      scoreAfter: { ...score },
    });
  }
  return { leg, seatABot: seatABot.id, seatBBot: seatBBot.id, events, score: { ...score }, capacityLeft: { ...capacity } };
}

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export function hashDuelLog(logWithoutHash) {
  const text = canonicalJson(logWithoutHash);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  return hex.slice(0, 12);
}

export function playDuel(botX, botY, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botX, botY, seed, 1);
  const leg2 = playLeg(orders, botY, botX, seed, 2); // same orders, seats swapped
  const totals = {
    [botX.id]: leg1.score.A + leg2.score.B,
    [botY.id]: leg1.score.B + leg2.score.A,
  };
  const winner =
    totals[botX.id] === totals[botY.id] ? null : totals[botX.id] > totals[botY.id] ? botX.id : botY.id;
  const log = {
    format: "botarena-duel/v1",
    seed: String(seed),
    bots: [botX.id, botY.id],
    seatPriority: SEAT_PRIORITY,
    ordersPerLeg: ORDERS_PER_DUEL,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    orders,
    legs: [leg1, leg2],
    totals,
    winner,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLog(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== "botarena-duel/v1") throw new Error("not a botarena-duel/v1 log");
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("log needs exactly 2 legs");
  for (const leg of log.legs) {
    if (!Array.isArray(leg.events) || leg.events.length !== ORDERS_PER_DUEL) {
      throw new Error(`leg ${leg.leg} needs ${ORDERS_PER_DUEL} events`);
    }
  }
  const { hash, ...rest } = log;
  const recomputed = hashDuelLog(rest);
  if (hash !== recomputed) throw new Error(`hash mismatch: log says ${hash}, recomputed ${recomputed}`);
  return log;
}

export function verifyReplay(log, botX, botY) {
  const fresh = playDuel(botX, botY, log.seed);
  return { ok: fresh.hash === log.hash, freshHash: fresh.hash, logHash: log.hash };
}

export function roundRobinLeaderboard(bots, seeds) {
  const rows = new Map(
    bots.map((b) => [b.id, { id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 }]),
  );
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        // One duel already plays both seat orders: 30 orders, then swapped.
        const log = playDuel(bots[i], bots[j], seed);
        matches.push({ a: bots[i].id, b: bots[j].id, seed: String(seed), totals: log.totals, winner: log.winner, hash: log.hash });
        for (const bot of [bots[i], bots[j]]) {
          const row = rows.get(bot.id);
          row.played += 1;
          row.scoreSum += log.totals[bot.id];
          if (log.winner === null) {
            row.draws += 1;
            row.points += 1;
          } else if (log.winner === bot.id) {
            row.wins += 1;
            row.points += 3;
          } else {
            row.losses += 1;
          }
        }
      }
    }
  }
  const table = [...rows.values()]
    .map((r) => ({ ...r, avgScore: r.played ? Math.round((r.scoreSum / r.played) * 10) / 10 : 0 }))
    .sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || a.name.localeCompare(b.name));
  return { table, matches };
}

function candidateEvents(log, candidateId) {
  // Flatten to one row per order from the candidate's point of view.
  const rows = [];
  for (const leg of log.legs) {
    for (const e of leg.events) {
      const candidateSeat = e.seatABot === candidateId ? "A" : "B";
      rows.push({
        leg: e.leg,
        index: e.index,
        size: e.size,
        ceiling: e.ceiling,
        candidateBid: candidateSeat === "A" ? e.bidA : e.bidB,
        opponentBid: candidateSeat === "A" ? e.bidB : e.bidA,
        outcome: e.winnerBot === null ? "nobody" : e.winnerBot === candidateId ? "candidate" : "opponent",
        candidateProfit: e.winnerBot === candidateId ? e.profit : 0,
      });
    }
  }
  return rows;
}

export function compareVersions(versionX, versionY, opponents, seeds) {
  const runs = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = playDuel(versionX, opponent, seed);
      const logY = playDuel(versionY, opponent, seed);
      const diffX = logX.totals[versionX.id] - logX.totals[opponent.id];
      const diffY = logY.totals[versionY.id] - logY.totals[opponent.id];
      runs.push({
        opponent: opponent.id,
        opponentName: opponent.name,
        seed: String(seed),
        xScore: logX.totals[versionX.id],
        xOpponentScore: logX.totals[opponent.id],
        yScore: logY.totals[versionY.id],
        yOpponentScore: logY.totals[opponent.id],
        diffX,
        diffY,
        delta: diffY - diffX,
        hashX: logX.hash,
        hashY: logY.hash,
      });
      const rowsX = candidateEvents(logX, versionX.id);
      const rowsY = candidateEvents(logY, versionY.id);
      for (let k = 0; k < rowsX.length; k++) {
        const a = rowsX[k];
        const b = rowsY[k];
        if (a.outcome !== b.outcome || a.candidateProfit !== b.candidateProfit) {
          changedOrders.push({ opponent: opponent.id, opponentName: opponent.name, seed: String(seed), x: a, y: b });
        }
      }
    }
  }
  const totalDelta = runs.reduce((sum, r) => sum + r.delta, 0);
  return { runs, changedOrders, totalDelta };
}
