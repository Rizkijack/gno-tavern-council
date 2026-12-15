// Tavern/Civic Hall review UI. Two realms, one page.
// SECURITY: every string that reaches innerHTML comes from the chain and is
// attacker-controlled (any member can set a title, a reason, a recipient), so
// all of it passes through escapeHtml first.

const REALM = new URLSearchParams(location.search).get("realm") === "civic" ? "civic" : "hall";

// Emoji are surrogate pairs in JS: a bare character class splits them and every
// proposal would parse as "unknown". The server normalises the glyph already.
const STATUS = {
  "🟡": ["open", "voting now"],
  "✅": ["passed", "passed"],
  "📜": ["executed", "in force"],
  "💸": ["executed", "paid out"],
  "❌": ["rejected", "rejected"],
  "↩︎": ["cancelled", "withdrawn"],
  "↩": ["cancelled", "withdrawn"],
};

const ARTICLES = [
  ["A1", "Voting power comes from tier, never from stake or balance"],
  ["A2", "Treasury money only moves under an enacted law"],
  ["A3", "One address holds one seat"],
];

const TIER_ORDER = [
  ["citizen", "🟢 Citizen"],
  ["steward", "🔵 Steward"],
  ["founder", "🟣 Founder"],
];

const addr = (a) => (a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-4) : a || "—");

const gnot = (ugnot) => {
  if (!ugnot) return "0";
  const whole = Math.floor(ugnot / 1e6);
  const frac = ugnot % 1e6;
  if (!frac) return String(whole);
  return (whole + frac / 1e6).toFixed(2).replace(/\.?0+$/, "");
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// --- strongbox panels --------------------------------------------------

function renderHallBox(t) {
  const free = t.treasury - t.staked;
  const short = free < 0;
  const cells = [
    ["treasury", gnot(t.treasury), "spendable", true, false],
    ["owed", gnot(t.staked), "members can withdraw", false, false],
    ["free", gnot(Math.abs(free)), short ? "short" : "unencumbered", false, short],
    ["donated", gnot(t.donated), "gifts in", false, false],
    ["bonded", gnot(t.bonded), "at risk", false, false],
  ];
  return (
    cells
      .map(
        ([k, v, u, hero, neg]) => `
      <div class="cell${hero ? " hero-cell" : ""}">
        <div class="k">${k}</div>
        <div class="v${neg ? " neg" : ""}">${v}</div>
        <div class="u">${u}</div>
      </div>`
      )
      .join("") +
    (short
      ? `<div class="cell span">
           <div class="k" style="color:var(--red)">heads up</div>
           <div style="font-size:12.5px;color:#f0b3b3;margin-top:3px;line-height:1.5">
             Seat deposits have already been paid out, so the pot is
             <b>${gnot(Math.abs(free))} GNOT short</b> of what members could withdraw.
             Donations close the gap; a proposal can never spend money the realm does not hold.
           </div>
         </div>`
      : "")
  );
}

function renderCivicBox(t) {
  const cells = [
    ["seats", String(t.seats), "members", false, false],
    ["total power", String(t.power), "votes in the room", true, false],
    ["treasury", gnot(t.treasury), "spendable", false, false],
    ["laws", String(t.laws), "in force", false, false],
    ["amendments", String(t.amendments), "articles changed", false, false],
  ];
  return cells
    .map(
      ([k, v, u, hero]) => `
      <div class="cell${hero ? " hero-cell" : ""}">
        <div class="k">${k}</div>
        <div class="v">${v}</div>
        <div class="u">${u}</div>
      </div>`
    )
    .join("");
}

// --- civic: tiers + constitution ---------------------------------------

function renderLadder(state) {
  const counts = {};
  for (const m of state.members) counts[m.tier] = (counts[m.tier] || 0) + 1;
  const maxPower = Math.max(...TIER_ORDER.map(([k]) => (state.tiers[k] || {}).power || 0), 1);

  const rungs = TIER_ORDER.map(([key, label], i) => {
    const t = state.tiers[key];
    if (!t) return "";
    const w = Math.round((t.power / maxPower) * 100);
    return `
      <div class="rung c${i + 1}">
        <span class="tcount">${counts[key] || 0} seated</span>
        <div class="tname">${label}</div>
        <div class="tpower">${t.power}</div>
        <div class="tunit">vote${t.power === 1 ? "" : "s"} each</div>
        <div class="tbar" role="progressbar" aria-valuemin="0" aria-valuemax="${maxPower}"
             aria-valuenow="${t.power}" aria-label="${label.replace(/^\S+\s/, "")} carries ${t.power} of ${maxPower} votes">
          <i style="width:${w}%"></i>
        </div>
        <div class="tscale">${t.power} of ${maxPower} votes</div>
        <div class="tstake">stake to sit: <b>${gnot(t.stake)} GNOT</b></div>
      </div>`;
  }).join("");

  return `
    <div class="seats-head"><h2>The tiers</h2><span class="tagline">power is a property of the seat</span></div>
    <div class="ladder">${rungs}</div>
    <p class="note" style="margin:0 0 20px">
      A founder stakes <b>5×</b> what a steward stakes and carries <b>3×</b> the votes — not 5×.
      Stake is a refundable deposit that qualifies a seat for a tier; it never becomes weight.
    </p>`;
}

function renderConstitution() {
  const articles = ARTICLES.map(
    ([id, text]) => `
    <div class="article">
      <div class="aid">${id}</div>
      <div class="atext">${escapeHtml(text)}</div>
    </div>`
  ).join("");

  return `
    <div class="seats-head"><h2>Constitution</h2><span class="tagline">binds every law</span></div>
    <div class="panel-block">
      ${articles}
      <div class="threshold">
        <div>amend needs<b>66.6%</b>of weight cast</div>
        <div>plus<b>1</b>founder in favour</div>
        <div>turnout floor<b>30%</b>of total power</div>
      </div>
      <p class="note" style="margin:11px 0 0">
        A proposal whose text asserts <code>weight = stake</code> is refused by
        <code>ProposeLaw</code> before it can reach a ballot — the check lives in the
        realm, not in this page.
      </p>
    </div>`;
}

// --- seats -------------------------------------------------------------

function renderHallSeats(members) {
  if (!members.length) {
    return `<div class="empty">No seats taken yet. A <code>Join()</code> call with at least 1 GNOT sits you down.</div>`;
  }
  const maxPower = Math.max(...members.map((m) => m.effective), 1);
  return members
    .map((m) => {
      const delegating = Boolean(m.delegate);
      const pct = Math.round((m.effective / maxPower) * 100);
      return `
      <div class="seat${delegating ? " delegated" : ""}">
        ${delegating ? `<span class="badge">delegating</span>` : ""}
        <div class="who">${escapeHtml(addr(m.addr))}</div>
        <div class="stake">${gnot(m.stake)} <span class="u" style="font-size:12px;color:var(--dim);font-weight:500">GNOT</span></div>
        <div class="meta">
          <span>own <b>${m.own}</b></span>
          <span>commands <b>${m.effective}</b></span>
          <span>voted <b>${m.votes}</b></span>
          ${m.delegate ? `<span>→ <b>${escapeHtml(addr(m.delegate))}</b></span>` : ""}
        </div>
        <div class="power"><i style="width:${pct}%"></i></div>
      </div>`;
    })
    .join("");
}

function renderCivicSeats(members) {
  if (!members.length) return `<div class="empty">No seats taken.</div>`;
  const maxPower = Math.max(...members.map((m) => m.power), 1);
  return members
    .map((m) => {
      const pct = Math.round((m.power / maxPower) * 100);
      return `
      <div class="seat">
        <div class="who">${escapeHtml(addr(m.addr))}</div>
        <div class="stake">${m.power} <span class="u" style="font-size:12px;color:var(--dim);font-weight:500">vote${m.power === 1 ? "" : "s"}</span></div>
        <div class="meta">
          <span>tier <b>${escapeHtml(m.tier)}</b></span>
          <span>stake <b>${gnot(m.stake)}</b></span>
          <span>voted <b>${m.votes}</b></span>
        </div>
        <div class="power"><i style="width:${pct}%"></i></div>
      </div>`;
    })
    .join("");
}

// --- proposals ---------------------------------------------------------

function renderHallProposal(p) {
  const [cls, label] = STATUS[p.status] || ["open", "voting now"];
  const total = p.yes + p.no;
  const yesPct = total ? Math.round((p.yes / total) * 100) : 0;

  // A settled proposal has already paid out and the realm zeroes its escrow
  // field on Execute. "0 GNOT" would read as a bug, so say what happened.
  const settled = (p.status === "💸" || p.status === "📜") && p.amount === 0;
  const flowLeft = settled
    ? `<span class="amt" style="color:var(--dim)">escrow settled</span>
       <span class="arrow">→</span>
       <span class="addr">${escapeHtml(addr(p.recipient))} was paid</span>`
    : `<span class="amt">${gnot(p.amount)} GNOT</span>
       <span class="arrow">→</span>
       <span class="addr">${escapeHtml(addr(p.recipient))}</span>`;

  const ballots = (p.ballots || [])
    .map(
      (b) => `
      <div class="ballot">
        <span class="v ${b.inFavor ? "y" : "n"}">${b.inFavor ? "for" : "against"}</span>
        <span class="w">${b.weight}×</span>
        <span style="font-family:ui-monospace,monospace;font-size:11.5px">${escapeHtml(addr(b.seat))}</span>
        <span class="r">“${escapeHtml(b.reason || "no reason given")}”</span>
      </div>`
    )
    .join("");

  return `
  <div class="prop">
    <div class="prop-top">
      <span class="pill ${cls}">${label}</span>
      <span class="num">#${p.id}</span>
      <h3>${escapeHtml(p.title)}</h3>
    </div>
    <div class="flow">
      ${flowLeft}
      <span class="arrow">·</span>
      <span class="tagline">bond ${gnot(p.bond)} GNOT from <span class="addr">${escapeHtml(addr(p.proposer))}</span></span>
    </div>
    <div class="bars">
      <div class="bar"><i class="y" style="width:${yesPct}%"></i><i class="n" style="width:${100 - yesPct}%"></i></div>
      <span class="pct">${p.yes} : ${p.no}</span>
    </div>
    ${ballots ? `<div class="ballots">${ballots}</div>` : ""}
  </div>`;
}

// A tally bar reads as "how far along" unless you show where the rule sits.
// Law: simple majority at 50%. Amendment: 66.6% of the weight cast. The mark
// is drawn where the realm will actually decide, so the bar is honest.
function barMark(kind) {
  const at = kind === "amendment" ? 66.6 : 50;
  return `<span class="mark" style="left:calc(${at}% - 1px)" title="${at}% needed"></span>`;
}

function renderCivicProposal(p) {
  const [cls, label] = STATUS[p.status] || ["open", "voting now"];
  const total = p.yes + p.no;
  const yesPct = total ? Math.round((p.yes / total) * 100) : 0;

  // live payloads carry the real tallies; the preview carried a `note`
  const bits = [];
  if (p.article) bits.push(`amends <b style="color:var(--gold)">${escapeHtml(p.article)}</b>`);
  if (p.amount) bits.push(`pays <b>${gnot(p.amount)} GNOT</b> to <span class="addr">${escapeHtml(addr(p.recipient))}</span>`);
  if (typeof p.turnout === "number") bits.push(`turnout ${p.turnout}%`);

  return `
  <div class="prop">
    <div class="prop-top">
      <span class="pill ${cls}">${label}</span>
      <span class="kind-tag ${escapeHtml(p.kind)}">${escapeHtml(p.kind)}</span>
      <span class="num">#${p.id}</span>
      <h3>${escapeHtml(p.title)}</h3>
    </div>
    <div class="flow">
      <span class="tagline">${bits.join(' <span class="arrow">·</span> ') || escapeHtml(p.note || "")}</span>
    </div>
    <div class="bars">
      <div class="bar"><i class="y" style="width:${yesPct}%"></i><i class="n" style="width:${100 - yesPct}%"></i>${barMark(p.kind)}</div>
      <span class="pct">${p.yes} : ${p.no}</span>
    </div>
  </div>`;
}

// --- page assembly -----------------------------------------------------

function paintHall(state) {
  document.getElementById("lede").innerHTML =
    `Members stake GNOT for a seat and one vote per GNOT. They can hand that weight to ` +
    `someone sharper — delegation is liquid and transitive. Every proposal costs its author ` +
    `a bond: refunded if it carries, kept by the house if it fails. No admin key.`;
  document.getElementById("boxnote").innerHTML =
    `<code>treasury</code> is the spendable pot; <code>owed</code> is what seats can withdraw ` +
    `with <code>Leave()</code>. When the pot is smaller than the deposits the difference shows ` +
    `as <code>free</code> going short.`;
  document.getElementById("civic-block").innerHTML = "";
  document.getElementById("strongbox").innerHTML = renderHallBox(state.totals);
  document.getElementById("seats-title").textContent = "Seating chart";
  document.getElementById("board-title").textContent = "The board";
  document.getElementById("seats").innerHTML = renderHallSeats(state.members);
  document.getElementById("seats-count").textContent =
    `${state.members.length} seat${state.members.length === 1 ? "" : "s"}`;
  document.getElementById("proposals").innerHTML = state.proposals.length
    ? state.proposals.map(renderHallProposal).join("")
    : `<div class="empty">The board is empty. A member opens one with <code>Propose()</code> plus a bond.</div>`;
  document.getElementById("board-count").textContent =
    `${state.proposals.length} proposal${state.proposals.length === 1 ? "" : "s"}`;
}

function paintCivic(state) {
  document.getElementById("lede").innerHTML =
    `<b>Power comes from your tier, not your balance.</b> A citizen, a steward and a founder ` +
    `each hold one seat and carry 1, 3 or 9 votes. Ordinary laws pass on a simple majority; ` +
    `the constitution only moves on a two-thirds supermajority with a founder behind it.`;
  document.getElementById("boxnote").innerHTML =
    `Stake is a refundable deposit against a tier — it never converts into voting weight.`;
  document.getElementById("strongbox").innerHTML = renderCivicBox(state.totals);
  document.getElementById("civic-block").innerHTML = renderLadder(state) + renderConstitution();
  document.getElementById("seats-title").textContent = "The chamber";
  document.getElementById("board-title").textContent = "Laws & amendments";
  document.getElementById("seats").innerHTML = renderCivicSeats(state.members);
  document.getElementById("seats-count").textContent =
    `${state.members.length} seat${state.members.length === 1 ? "" : "s"} · ${state.totals.power} votes`;
  document.getElementById("proposals").innerHTML = state.proposals.length
    ? state.proposals.map(renderCivicProposal).join("")
    : `<div class="empty">Nothing on the board.</div>`;
  document.getElementById("board-count").textContent =
    `${state.proposals.length} item${state.proposals.length === 1 ? "" : "s"}`;
}

function paint(state) {
  const civic = REALM === "civic";

  document.getElementById("tab-hall").className = "realm-tab" + (civic ? "" : " active");
  document.getElementById("tab-civic").className = "realm-tab" + (civic ? " active" : "");
  document.getElementById("sigil").textContent = civic ? "⚖️" : "🍺";
  document.getElementById("title").textContent = civic ? "Civic Hall" : "Tavern Hall";
  document.getElementById("tagline").textContent = civic
    ? "Votes follow the tier, not the wallet"
    : "A GNOT treasury that only moves when the room agrees";

  // A preview must never be mistaken for chain state.
  const existing = document.getElementById("preview-banner");
  if (state.mode === "preview") {
    const div = existing || document.createElement("div");
    div.id = "preview-banner";
    div.className = "preview-banner";
    div.innerHTML = `<b>Preview, not chain state.</b> ${escapeHtml(state.note || "")}`;
    if (!existing) document.getElementById("hero").before(div);
  } else if (existing) {
    existing.remove();
  }

  document.getElementById("c-mode").textContent = state.mode === "preview" ? "preview" : "live chain";
  document.getElementById("c-height").textContent =
    state.mode === "preview" ? "not deployed" : `block ${Number(state.height).toLocaleString()}`;
  document.getElementById("c-pkg").textContent = state.pkg.split("/").pop();
  document.getElementById("c-updated").textContent = new Date(state.fetchedAt).toLocaleTimeString();
  document.getElementById("f-link").href = `https://gno.land/r/${state.pkg.replace("gno.land/r/", "")}`;

  if (civic) paintCivic(state);
  else paintHall(state);
}

async function load() {
  try {
    const res = await fetch(`/api/state?realm=${REALM}`, { cache: "no-store" });
    const state = await res.json();
    if (!state.ok) throw new Error(state.error || "chain read failed");
    paint(state);
  } catch (err) {
    document.getElementById("proposals").innerHTML =
      `<div class="err">Could not read the chain: ${escapeHtml(err.message)}. Is the RPC reachable?</div>`;
  }
}

load();
setInterval(load, 20000);
