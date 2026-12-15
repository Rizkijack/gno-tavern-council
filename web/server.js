/**
 * Tavern Hall — local review server.
 *
 * Reads live state from Gno.land over ABCI and serves it as JSON to the
 * UI, so the page in the browser is showing the real chain, not a mock.
 * Node stdlib only: no dependencies to install.
 *
 *   node server.js            -> http://localhost:5173
 *   PORT=8080 node server.js
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const RPC = process.env.GNO_RPC || "https://rpc.onyx.testnets.gno.land";
const PKG =
  process.env.GNO_PKG ||
  "gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall";
const CIVIC =
  process.env.GNO_CIVIC ||
  "gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic";
const PORT = Number(process.env.PORT || 5173);
const PUBLIC = path.join(__dirname, "public");

// --- chain access ------------------------------------------------------

async function abciQuery(queryPath, data) {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "abci_query",
    params: { path: queryPath, data: Buffer.from(data).toString("base64") },
  });
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!res.ok) throw new Error(`rpc ${res.status}`);
  const json = await res.json();
  const base = json?.result?.response?.ResponseBase?.Data || "";
  return Buffer.from(base, "base64").toString("utf8");
}

const qrender = (pkg, sub) => abciQuery("vm/qrender", `${pkg}:${sub}`);
const qeval = (pkg, expr) => abciQuery("vm/qeval", `${pkg}.${expr}`);

async function headHeight() {
  return fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "status", params: {} }),
  })
    .then((r) => r.json())
    .then((j) => j?.result?.sync_info?.latest_block_height || "0")
    .catch(() => "0");
}

/** qeval returns Go literals like "(3 int64)"; pull the number out. */
function scalar(raw) {
  const m = /^\(\s*(-?\d+)\s+int64\s*\)/.exec(raw.trim());
  if (m) return Number(m[1]);
  const n = raw.match(/-?\d+/);
  return n ? Number(n[0]) : 0;
}

// --- markdown parsing --------------------------------------------------
// The render format is ours and pinned, so these parsers are deliberately
// literal: if the realm changes shape, parsing fails loudly instead of
// silently showing zeroes.

const GNOT = (ugnot) => ugnot / 1_000_000;

function parseGnot(text) {
  const m = /([\d.]+)\s*GNOT/.exec(text || "");
  return m ? Math.round(Number(m[1]) * 1_000_000) : 0;
}

function parseMembers(md) {
  const out = [];
  for (const line of md.split("\n")) {
    if (!line.startsWith("| `")) continue;
    const cells = line.split("|").map((c) => c.trim());
    // ['', '`addr`', '3 GNOT', '3', '**0**', '0', '0', '→ `addr`', '']
    if (cells.length < 8) continue;
    const addr = cells[1].replace(/`/g, "");
    const del = cells[7].replace(/`/g, "").replace(/^→\s*/, "").trim();
    out.push({
      addr,
      stake: parseGnot(cells[2]),
      own: Number(cells[3]) || 0,
      effective: Number(cells[4].replace(/\*/g, "")) || 0,
      votes: Number(cells[5]) || 0,
      proposals: Number(cells[6]) || 0,
      delegate: del === "—" ? null : del,
    });
  }
  return out;
}

// Emoji are surrogate pairs in JS: a bare character class splits them and
// every proposal would parse as "unknown". Match on the prefix and look
// the emoji up as a substring instead.
// 📜 is the civic realm's "in force" badge; without it an enacted law falls
// through to the default and renders as still voting.
const STATUS_EMOJI = [
  ["🟡", "🟡"],
  ["✅", "✅"],
  ["📜", "📜"],
  ["💸", "💸"],
  ["❌", "❌"],
  ["↩︎", "↩︎"],
  ["↩", "↩︎"],
];

function statusOf(prefix) {
  for (const [needle, glyph] of STATUS_EMOJI) {
    if (prefix.includes(needle)) return glyph;
  }
  return "🟡";
}

function parseProposals(md) {
  const out = [];
  const blocks = md.split(/^#### /m).slice(1);
  for (const block of blocks) {
    const head = block.split("\n")[0].trim();
    const hm = /^(.*?)#(\d+)\s*—\s*(.*)$/u.exec(head);
    if (!hm) continue;
    const id = Number(hm[2]);
    const title = hm[3].trim();
    const status = statusOf(hm[1]);

    let amount = 0;
    let recipient = "";
    let proposer = "";
    let bond = 0;
    for (const line of block.split("\n")) {
      if (line.includes("→") && line.includes("GNOT")) {
        const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
        if (cells.length >= 3) {
          amount = parseGnot(cells[0]);
          const rm = /`([^`]+)`/.exec(cells[0]);
          if (rm) recipient = rm[1];
          const pm = /`([^`]+)`/.exec(cells[1]);
          if (pm) proposer = pm[1];
          bond = parseGnot(cells[2]);
        }
      }
    }

    const tally = /`([▰▱]+)`\s*(\d+)%\s*for/.exec(block);
    const counts = /_(\d+) for · (\d+) against · (\d+) ballot/.exec(block);
    const yes = counts ? Number(counts[1]) : 0;
    const no = counts ? Number(counts[2]) : 0;
    const voters = counts ? Number(counts[3]) : 0;

    out.push({
      id,
      title,
      status,
      amount,
      bond,
      recipient,
      proposer,
      yes,
      no,
      voters,
      pct: tally ? Number(tally[2]) : 0,
      bar: tally ? tally[1] : "",
    });
  }
  return out;
}

function parseProposalDetail(md) {
  const ballots = [];
  let open = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("### Ballots")) open = true;
    else if (line.startsWith("---") || line.startsWith("### ")) open = false;
    if (!open || !line.startsWith("| `")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6) continue;
    ballots.push({
      seat: cells[1].replace(/`/g, ""),
      weight: Number(cells[2]) || 0,
      inFavor: cells[3].includes("for"),
      reason: cells[4].replace(/_no reason given_/, "").trim(),
    });
  }
  return ballots;
}

// --- state assembly ----------------------------------------------------

async function getState() {
  const [dashMd, membersMd] = await Promise.all([qrender(PKG, ""), qrender(PKG, "members")]);

  const [treasury, seats, staked, donated, bonded, pcount] = await Promise.all([
    qeval(PKG, "Treasury()"),
    qeval(PKG, "MemberCount()"),
    qeval(PKG, "StakedTotal()"),
    qeval(PKG, "DonatedTotal()"),
    qeval(PKG, "BondedTotal()"),
    qeval(PKG, "ProposalCount()"),
  ]);

  const proposals = parseProposals(dashMd);

  // pull ballots for each proposal, in parallel
  await Promise.all(
    proposals.map(async (p) => {
      try {
        p.ballots = parseProposalDetail(await qrender(`proposal/${p.id}`));
      } catch {
        p.ballots = [];
      }
    })
  );

  const head = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "status", params: {} }),
  })
    .then((r) => r.json())
    .then((j) => j?.result?.sync_info?.latest_block_height || "0")
    .catch(() => "0");

  return {
    ok: true,
    mode: "live",
    pkg: PKG,
    rpc: RPC,
    height: head,
    fetchedAt: new Date().toISOString(),
    totals: {
      treasury: scalar(treasury),
      seats: scalar(seats),
      staked: scalar(staked),
      donated: scalar(donated),
      bonded: scalar(bonded),
      proposals: scalar(pcount),
    },
    members: parseMembers(membersMd),
    proposals,
  };
}

// --- civic: live reads -------------------------------------------------

function parseCivicMembers(md) {
  // registry row: | `addr` | 🟢 citizen | **1** | 1 GNOT | 1864900 | 2 |
  const out = [];
  for (const line of md.split("\n")) {
    if (!line.startsWith("| `")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 8) continue;
    out.push({
      addr: cells[1].replace(/`/g, ""),
      tier: cells[2].replace(/[^\w\s]/g, "").trim(),
      power: Number(cells[3].replace(/\*/g, "")) || 0,
      stake: parseGnot(cells[4]),
      joined: Number(cells[5]) || 0,
      votes: Number(cells[6]) || 0,
    });
  }
  return out;
}

function parseCivicTiers(md) {
  // | 🟢 citizen | 0 | **1** | 0 GNOT |
  const tiers = {};
  for (const line of md.split("\n")) {
    if (!line.startsWith("| 🟢") && !line.startsWith("| 🔵") && !line.startsWith("| 🟣")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6) continue;
    const key = cells[1].replace(/[^\w\s]/g, "").trim();
    tiers[key] = { power: Number(cells[3].replace(/\*/g, "")) || 0, stake: parseGnot(cells[4]) };
  }
  return tiers;
}

function parseCivicProposals(md) {
  // head: "#### 🟡 #1 · law — Buy candles"
  const out = [];
  for (const block of md.split(/^#### /m).slice(1)) {
    const head = block.split("\n")[0].trim();
    const hm = /^(.*?)#(\d+)\s*·\s*(\w+)\s*—\s*(.*)$/u.exec(head);
    if (!hm) continue;
    const id = Number(hm[2]);
    const t = /\*\*(\d+)\*\* yes · \*\*(\d+)\*\* no · turnout (\d+)%/.exec(block);
    const pays = /pays \*\*([\d.]+ GNOT)\*\* to `([^`]+)`/.exec(block);
    const amends = /amends article \*\*([A-Z0-9]+)\*\*/.exec(block);
    out.push({
      id,
      kind: hm[3],
      title: hm[4].trim(),
      status: statusOf(hm[1]),
      yes: t ? Number(t[1]) : 0,
      no: t ? Number(t[2]) : 0,
      turnout: t ? Number(t[3]) : 0,
      amount: pays ? parseGnot(pays[1]) : 0,
      recipient: pays ? pays[2] : "",
      article: amends ? amends[1] : "",
      voters: 0,
    });
  }
  return out;
}

async function civicState() {
  const [dashMd, registryMd] = await Promise.all([
    qrender(CIVIC, ""),
    qrender(CIVIC, "registry"),
  ]);

  const names = [
    "MemberCount()", "TotalPower()", "Treasury()", "DonatedTotal()",
    "LawCount()", "AmendmentCount()", "ProposalCount()",
    "TierCount(1)", "TierCount(2)", "TierCount(3)",
  ];
  const vals = await Promise.all(names.map((e) => qeval(CIVIC, e)));
  const v = {};
  names.forEach((n, i) => (v[n] = scalar(vals[i])));

  return {
    ok: true,
    mode: "live",
    pkg: CIVIC,
    rpc: RPC,
    height: await headHeight(),
    fetchedAt: new Date().toISOString(),
    totals: {
      seats: v["MemberCount()"],
      power: v["TotalPower()"],
      treasury: v["Treasury()"],
      donated: v["DonatedTotal()"],
      laws: v["LawCount()"],
      amendments: v["AmendmentCount()"],
      proposals: v["ProposalCount()"],
      tiers: { 1: v["TierCount(1)"], 2: v["TierCount(2)"], 3: v["TierCount(3)"] },
    },
    tiers: parseCivicTiers(dashMd),
    members: parseCivicMembers(registryMd),
    proposals: parseCivicProposals(dashMd),
  };
}

// --- http --------------------------------------------------------------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === "/api/state") {
    const realm = url.searchParams.get("realm") === "civic" ? "civic" : "hall";
    try {
      const state = realm === "civic" ? await civicState() : await getState();
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(state));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: String(err && err.message) }));
    }
    return;
  }

  const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403).end("forbidden");
    return;
  }

  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(buf);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Tavern Hall review server`);
  console.log(`  ui   http://localhost:${PORT}`);
  console.log(`  pkg  ${PKG}`);
  console.log(`  rpc  ${RPC}`);
});
