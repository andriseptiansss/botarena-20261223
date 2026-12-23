// BotArena screens: arena (live duel), replay, leaderboard, version
// comparison and the developer page. Every number on screen comes from
// engine.js running the real duel; nothing here is hard-coded results.
import { BOTS, botById } from "./bots.js";
import {
  playDuel, roundRobinLeaderboard, compareVersions,
  exportDuelLog, importDuelLog, verifyReplay,
} from "./engine.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("shot") || "arena",
  botA: params.get("a") || "taktik-v2",
  botB: params.get("b") || "marge",
  seed: params.get("seed") || "42",
  cursor: Number(params.get("step") || 17), // events revealed, 0..60
  playing: false,
  timer: null,
  log: null,
  compareX: "taktik",
  compareY: "taktik-v2",
  importMsg: "",
};
if (!["arena", "replay", "leaderboard", "compare", "developer"].includes(state.screen)) state.screen = "arena";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botName = (id) => botById(id).name;
const bidText = (bid, valid) => (bid === null ? "pass" : valid ? String(bid) : `${bid} (invalid)`);

function newDuel() {
  state.log = playDuel(botById(state.botA), botById(state.botB), state.seed);
  state.cursor = Math.max(0, Math.min(60, state.cursor));
}
function flatEvents() {
  return state.log.legs.flatMap((leg) => leg.events);
}
function botOptions(selected) {
  return BOTS.map((b) => `<option value="${b.id}"${b.id === selected ? " selected" : ""}>${esc(b.name)}</option>`).join("");
}
function seedHash(huge = false) {
  return `<div class="seedhash${huge ? " huge" : ""}">
    <div class="lbl">seed</div><div class="big">${esc(state.log.seed)}</div>
    <div class="lbl">duel log hash</div><div class="big">#${state.log.hash}</div></div>`;
}
function controlsHTML(prefix) {
  return `<div class="controls">
    <label>Bot A<select id="${prefix}-a">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="${prefix}-b">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="${prefix}-seed" value="${esc(state.seed)}" size="8"></label>
    <button class="primary" id="${prefix}-load">${prefix === "replay" ? "Open replay" : "New duel"}</button>
    ${seedHash(prefix === "replay")}
  </div>`;
}
function wireControls(prefix) {
  $(`${prefix}-load`).onclick = () => {
    state.botA = $(`${prefix}-a`).value;
    state.botB = $(`${prefix}-b`).value;
    state.seed = $(`${prefix}-seed`).value.trim() || "42";
    state.cursor = prefix === "replay" ? 60 : 0;
    stopPlay();
    newDuel();
    render();
  };
}

// Running totals after `cursor` events, per bot id (both legs so far).
function runningTotals(cursor) {
  const totals = { [state.botA]: 0, [state.botB]: 0 };
  const capacity = { [state.botA]: 24, [state.botB]: 24 };
  flatEvents().slice(0, cursor).forEach((e) => {
    if (e.winnerBot) totals[e.winnerBot] += e.profit;
    capacity[e.seatABot] = e.capacityAfter.A;
    capacity[e.seatBBot] = e.capacityAfter.B;
  });
  return { totals, capacity };
}

function duelViewHTML(mode) {
  const events = flatEvents();
  const cursor = state.cursor;
  const current = cursor > 0 ? events[cursor - 1] : null;
  const next = cursor < 60 ? events[cursor] : null;
  const shown = current || next;
  const { totals, capacity } = runningTotals(cursor);
  const leg = shown ? shown.leg : 2;
  const seatA = leg === 1 ? state.botA : state.botB;
  const seatB = leg === 1 ? state.botB : state.botA;
  const finished = cursor >= 60;
  const winnerText = state.log.winner
    ? `${botName(state.log.winner)} wins ${state.log.totals[state.log.winner]} to ${state.log.totals[state.log.winner === state.botA ? state.botB : state.botA]}`
    : `draw, ${state.log.totals[state.botA]} all`;
  const card = (botId, seat) => {
    const bot = botById(botId);
    const bid = current ? (seat === "A" ? current.bidA : current.bidB) : null;
    const valid = current ? (seat === "A" ? current.validA : current.validB) : false;
    const isWinner = current && current.winnerBot === botId;
    return `<div class="card${isWinner ? " winner" : ""}">
      <div class="seat">Seat ${seat}${seat === "A" ? " - wins ties" : ""}</div>
      <h2>${esc(bot.name)}</h2><p class="blurb">${esc(bot.blurb)}</p>
      <div class="bignum">${totals[botId]} <small>points so far</small></div>
      <div class="bar${seat === "B" ? " amber" : ""}"><div style="width:${(capacity[botId] / 24) * 100}%"></div></div>
      <div>capacity left: <b>${capacity[botId]} / 24</b></div>
      <div class="bid">bid on this order: <b>${current ? bidText(bid, valid) : "sealed"}</b>${isWinner ? ` <span class="pos">+${current.profit} profit</span>` : ""}</div>
    </div>`;
  };
  const rows = events.slice(0, Math.max(cursor, 1)).map((e, i) => `
    <tr class="${i === cursor - 1 ? "current" : ""}">
      <td>leg ${e.leg} #${e.index}</td><td class="num">${e.size}</td><td class="num">${e.ceiling}</td>
      <td>${esc(botName(e.seatABot))}: ${bidText(e.bidA, e.validA)}</td>
      <td>${esc(botName(e.seatBBot))}: ${bidText(e.bidB, e.validB)}</td>
      <td>${e.winnerBot ? `${esc(botName(e.winnerBot))} +${e.profit}` : "nobody"}</td>
      <td class="num">${e.capacityAfter.A} / ${e.capacityAfter.B}</td>
    </tr>`).join("");
  return `
    ${controlsHTML(mode)}
    <div class="controls">
      <button id="${mode}-back">&larr; step back</button>
      <button class="primary" id="${mode}-play">${state.playing ? "Pause" : "Play"}</button>
      <button id="${mode}-fwd">step forward &rarr;</button>
      <input type="range" id="${mode}-range" min="0" max="60" value="${cursor}">
      <b>order ${cursor} / 60</b><span>leg ${leg} of 2${leg === 2 ? " (seats swapped)" : ""}</span>
      ${finished ? `<b class="pos">Final: ${esc(winnerText)}</b>` : ""}
    </div>
    <div class="progress"><div style="width:${(cursor / 60) * 100}%"></div></div>
    <div class="duelgrid">
      ${card(seatA, "A")}
      <div class="card ordercard">
        <div class="seat">Delivery order ${shown ? shown.index : 30} / 30 - leg ${leg}</div>
        <div class="bignum">${shown ? shown.size : "-"} <small>capacity units</small></div>
        <p>price ceiling <b>${shown ? shown.ceiling : "-"}</b> points<br>
        cost <b>${shown ? shown.cost : "-"}</b> (3 per unit)<br>
        a bid must beat the cost and stay under the ceiling</p>
        <p>${finished ? esc(winnerText) : current ? "both bids are open now" : "bids are still sealed"}</p>
      </div>
      ${card(seatB, "B")}
    </div>
    <div class="reason">${current ? `Why: ${esc(current.reason)}.` : "Press play or step forward. Both bots bid blind, then the bids open."}</div>
    <div class="scroll"><table>
      <tr><th>order</th><th class="num">size</th><th class="num">ceiling</th><th>seat A bid</th><th>seat B bid</th><th>winner</th><th class="num">capacity A/B</th></tr>
      ${rows}
    </table></div>`;
}

function wireDuel(mode) {
  wireControls(mode);
  $(`${mode}-back`).onclick = () => { stopPlay(); state.cursor = Math.max(0, state.cursor - 1); render(); };
  $(`${mode}-fwd`).onclick = () => { stopPlay(); state.cursor = Math.min(60, state.cursor + 1); render(); };
  $(`${mode}-range`).oninput = (e) => { stopPlay(); state.cursor = Number(e.target.value); render(); };
  $(`${mode}-play`).onclick = () => (state.playing ? stopPlay() : startPlay());
}
function startPlay() {
  if (state.cursor >= 60) state.cursor = 0;
  state.playing = true;
  state.timer = setInterval(() => {
    state.cursor += 1;
    if (state.cursor >= 60) stopPlay();
    render();
  }, 650);
  render();
}
function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function renderArena() {
  $("screen-arena").innerHTML = `
    <h2 class="screen-title">Arena - live duel</h2>
    <p class="sub">Pick two bots and a seed. The 30 orders play once, then again with the seats swapped.</p>
    ${duelViewHTML("arena")}`;
  wireDuel("arena");
}

function renderReplay() {
  const check = verifyReplay(state.log, botById(state.botA), botById(state.botB));
  $("screen-replay").innerHTML = `
    <h2 class="screen-title">Replay - step through a finished duel</h2>
    <p class="sub">Same seed and same two bots always rebuild the same log.
    Rebuilt hash <b>#${check.freshHash}</b> ${check.ok ? '<span class="ok">matches the log hash</span>' : '<span class="err">does not match</span>'}.</p>
    ${duelViewHTML("replay")}`;
  wireDuel("replay");
}

function renderLeaderboard() {
  const seeds = ["11", "42", "97"];
  const { table, matches } = roundRobinLeaderboard(BOTS, seeds);
  const rows = table.map((r, i) => `
    <tr class="${i === 0 ? "top" : ""}"><td>${i + 1}</td><td><b>${esc(r.name)}</b></td>
    <td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td>
    <td class="num">${r.losses}</td><td class="num"><b>${r.points}</b></td><td class="num">${r.avgScore}</td></tr>`).join("");
  const matchRows = matches.map((m) => `
    <tr><td>${esc(botName(m.a))} vs ${esc(botName(m.b))}</td><td>${esc(m.seed)}</td>
    <td class="num">${m.totals[m.a]} - ${m.totals[m.b]}</td>
    <td>${m.winner ? esc(botName(m.winner)) : "draw"}</td><td>#${m.hash}</td></tr>`).join("");
  $("screen-leaderboard").innerHTML = `
    <h2 class="screen-title">Leaderboard - round robin</h2>
    <p class="sub">Every pair of built-in bots, seeds ${seeds.join(", ")}. Each duel plays both seat orders
    (30 orders, then swapped). 3 league points per win, 1 per draw.</p>
    <table><tr><th>#</th><th>bot</th><th class="num">played</th><th class="num">wins</th><th class="num">draws</th>
    <th class="num">losses</th><th class="num">league points</th><th class="num">avg score</th></tr>${rows}</table>
    <h3>Every match</h3>
    <div class="scroll tall"><table>
      <tr><th>pair</th><th>seed</th><th class="num">score</th><th>winner</th><th>log hash</th></tr>${matchRows}
    </table></div>`;
}

function renderCompare() {
  const opponents = ["sprint", "marge", "zufall-fix"].map(botById);
  const seeds = ["11", "42", "97"];
  const result = compareVersions(botById(state.compareX), botById(state.compareY), opponents, seeds);
  const xName = botName(state.compareX);
  const yName = botName(state.compareY);
  const runRows = result.runs.map((r) => `
    <tr><td>${esc(r.opponentName)}</td><td>${esc(r.seed)}</td>
    <td class="num">${r.xScore} - ${r.xOpponentScore} (${r.diffX >= 0 ? "+" : ""}${r.diffX})</td>
    <td class="num">${r.yScore} - ${r.yOpponentScore} (${r.diffY >= 0 ? "+" : ""}${r.diffY})</td>
    <td class="num ${r.delta >= 0 ? "pos" : "neg"}">${r.delta >= 0 ? "+" : ""}${r.delta}</td></tr>`).join("");
  const changedRows = result.changedOrders.slice(0, 40).map((c) => `
    <tr><td>${esc(c.opponentName)}</td><td>${esc(c.seed)}</td><td>leg ${c.x.leg} #${c.x.index}</td>
    <td class="num">${c.x.size} / ${c.x.ceiling}</td>
    <td>${esc(xName)} bid ${c.x.candidateBid ?? "pass"}, ${c.x.outcome === "candidate" ? `won +${c.x.candidateProfit}` : c.x.outcome}</td>
    <td>${esc(yName)} bid ${c.y.candidateBid ?? "pass"}, ${c.y.outcome === "candidate" ? `won +${c.y.candidateProfit}` : c.y.outcome}</td></tr>`).join("");
  $("screen-compare").innerHTML = `
    <h2 class="screen-title">Compare two versions of your bot</h2>
    <p class="sub">Version X and version Y face the same three opponents on the same seeds.
    Only the bot under test changes, so every difference is the retune.</p>
    <div class="controls">
      <label>Version X<select id="cmp-x">${botOptions(state.compareX)}</select></label>
      <label>Version Y<select id="cmp-y">${botOptions(state.compareY)}</select></label>
      <button class="primary" id="cmp-run">Run comparison</button>
      <div class="seedhash"><div class="lbl">total swing, Y minus X</div>
      <div class="big">${result.totalDelta >= 0 ? "+" : ""}${result.totalDelta}</div></div>
    </div>
    <table><tr><th>opponent</th><th>seed</th><th class="num">${esc(xName)} (diff)</th>
    <th class="num">${esc(yName)} (diff)</th><th class="num">swing</th></tr>${runRows}</table>
    <h3>Orders where the result changed (${result.changedOrders.length} of 540, first 40 shown)</h3>
    <div class="scroll"><table>
      <tr><th>opponent</th><th>seed</th><th>order</th><th class="num">size / ceiling</th><th>${esc(xName)}</th><th>${esc(yName)}</th></tr>
      ${changedRows}
    </table></div>`;
  $("cmp-run").onclick = () => {
    state.compareX = $("cmp-x").value;
    state.compareY = $("cmp-y").value;
    render();
  };
}

function renderDeveloper() {
  $("screen-developer").innerHTML = `
    <h2 class="screen-title">Developer - write a bot, move a duel log</h2>
    <p class="sub">A bot is one JavaScript function. It sees the order and its own capacity, nothing else,
    and returns a hidden integer bid or null to pass.</p>
    <div class="grid2">
      <div>
        <h3>Bot interface (game/src/bots.js)</h3>
        <pre>// state = {
//   seed, leg, orderIndex, ordersLeft, seat,
//   order: { size, ceiling },  // size 1-5, ceiling 8-28
//   cost,                      // 3 * size
//   capacity,                  // your units left, starts at 24
// }
// Return an integer bid, or null to pass.
// Valid only when cost &lt; bid &lt;= ceiling
// and capacity &gt;= order.size.

export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "Bids cost + 2, passes late if broke.",
  bid(state) {
    if (state.capacity &lt; state.order.size) return null;
    const bid = state.cost + 2;
    return bid &lt;= state.order.ceiling ? bid : null;
  },
};</pre>
        <p>Add it to the <code>BOTS</code> list in <code>game/src/bots.js</code> and it shows up
        in every picker, the leaderboard and the comparison. Keep it deterministic:
        derive any randomness from <code>state.seed</code>, like Zufall-fix does,
        or the replay hash will not reproduce.</p>
      </div>
      <div>
        <h3>Export this duel log (JSON)</h3>
        <textarea id="dev-export" readonly>${esc(exportDuelLog(state.log))}</textarea>
        <div class="controls">
          <button class="primary" id="dev-download">Download duel log</button>
          <span>seed <b>${esc(state.log.seed)}</b>, hash <b>#${state.log.hash}</b></span>
        </div>
        <h3>Import a duel log</h3>
        <textarea id="dev-import" placeholder="Paste a botarena-duel/v1 JSON log here"></textarea>
        <div class="controls">
          <button id="dev-import-btn">Import and verify hash</button>
          <span id="dev-msg">${state.importMsg}</span>
        </div>
      </div>
    </div>`;
  $("dev-download").onclick = () => {
    const blob = new Blob([exportDuelLog(state.log)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-seed-${state.log.seed}-${state.log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $("dev-import-btn").onclick = () => {
    try {
      const log = importDuelLog($("dev-import").value);
      state.log = log;
      state.botA = log.bots[0];
      state.botB = log.bots[1];
      state.seed = log.seed;
      state.cursor = 60;
      state.importMsg = `<span class="ok">imported, hash #${log.hash} verified. Open Replay to step through it.</span>`;
    } catch (err) {
      state.importMsg = `<span class="err">${esc(err.message)}</span>`;
    }
    render();
  };
}

function render() {
  document.querySelectorAll("#tabs button").forEach((b) => {
    b.classList.toggle("active", b.dataset.screen === state.screen);
  });
  document.querySelectorAll(".screen").forEach((s) => {
    s.classList.toggle("active", s.id === `screen-${state.screen}`);
  });
  if (state.screen === "arena") renderArena();
  else if (state.screen === "replay") renderReplay();
  else if (state.screen === "leaderboard") renderLeaderboard();
  else if (state.screen === "compare") renderCompare();
  else renderDeveloper();
}

document.querySelectorAll("#tabs button").forEach((b) => {
  b.onclick = () => { stopPlay(); state.screen = b.dataset.screen; render(); };
});

newDuel();
render();
