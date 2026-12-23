// Bot interface: a bot is { id, name, blurb, bid(state) }.
// state = { seed, leg, orderIndex, ordersLeft, seat, order: { size, ceiling },
//           cost, capacity }  -- only what that bot may see on this order.
// bid(state) returns one hidden integer bid, or null to pass.
// A bid counts only when cost < bid <= ceiling and capacity >= order.size.

export function seededFraction(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function canBid(state) {
  return state.capacity >= state.order.size && state.order.ceiling > state.cost;
}

function clampBid(state, bid) {
  if (!canBid(state)) return null;
  return Math.max(state.cost + 1, Math.min(state.order.ceiling, Math.round(bid)));
}

export const BOTS = [
  {
    id: "sprint",
    name: "Sprint",
    blurb: "Bids cost + 1. Wins volume, keeps almost nothing per order.",
    bid(state) {
      return clampBid(state, state.cost + 1);
    },
  },
  {
    id: "marge",
    name: "Marge",
    blurb: "Bids for margin: about two thirds of the way to the ceiling.",
    bid(state) {
      const room = state.order.ceiling - state.cost;
      return clampBid(state, state.cost + Math.ceil(room * 0.65));
    },
  },
  {
    id: "taktik",
    name: "Taktik",
    blurb: "Adapts to capacity left and orders left. Protects capacity early, spends it late.",
    bid(state) {
      if (!canBid(state)) return null;
      const room = state.order.ceiling - state.cost;
      const pressure = state.capacity / Math.max(1, state.ordersLeft); // capacity per order left
      let fraction;
      if (state.ordersLeft <= 5) fraction = 0.18; // late: use it or lose it
      else if (pressure < 0.55) fraction = 0.62; // scarce: only worth it at a price
      else if (pressure < 0.9) fraction = 0.42;
      else fraction = 0.3;
      if (pressure < 0.45 && room <= 3 && state.ordersLeft > 8) return null; // save room for better pay
      return clampBid(state, state.cost + Math.max(1, Math.ceil(room * fraction)));
    },
  },
  {
    id: "taktik-v2",
    name: "Taktik v2",
    blurb: "Taktik, retuned: sharper late, pickier about big cheap orders early.",
    bid(state) {
      if (!canBid(state)) return null;
      const room = state.order.ceiling - state.cost;
      const perUnit = room / state.order.size;
      const pressure = state.capacity / Math.max(1, state.ordersLeft);
      if (state.ordersLeft > 10 && perUnit < 1.1 && state.order.size >= 4) return null;
      let fraction;
      if (state.ordersLeft <= 4) fraction = 0.1;
      else if (state.ordersLeft <= 9) fraction = 0.24;
      else if (pressure < 0.55) fraction = 0.55;
      else if (pressure < 0.9) fraction = 0.36;
      else fraction = 0.26;
      return clampBid(state, state.cost + Math.max(1, Math.ceil(room * fraction)));
    },
  },
  {
    id: "zufall-fix",
    name: "Zufall-fix",
    blurb: "Seeded pseudo-random. Same seed, same bids, every time.",
    bid(state) {
      if (!canBid(state)) return null;
      const roll = seededFraction(
        `${state.seed}|${state.leg}|${state.orderIndex}|${state.seat}|zufall`,
      );
      if (roll < 0.14) return null;
      const room = state.order.ceiling - state.cost;
      return clampBid(state, state.cost + 1 + Math.floor(roll * room));
    },
  },
  {
    id: "sparfuchs",
    name: "Sparfuchs",
    blurb: "Only chases orders that pay well per capacity unit. Passes the rest.",
    bid(state) {
      if (!canBid(state)) return null;
      const room = state.order.ceiling - state.cost;
      if (room / state.order.size < 1.6 && state.ordersLeft > 6) return null;
      return clampBid(state, state.cost + Math.max(1, Math.ceil(room * 0.45)));
    },
  },
];

export function botById(id) {
  const bot = BOTS.find((b) => b.id === id);
  if (!bot) throw new Error(`unknown bot: ${id}`);
  return bot;
}
