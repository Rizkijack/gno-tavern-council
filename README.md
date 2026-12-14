# Tavern Council

A treasury governance realm for the Gnome Tavern, written in [Gno](https://gno.land) and
live on the Gno.land Onyx testnet.

**Realm:** `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/council` — [browse it on gnoweb](https://latest.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/council)

## What it is

A council hall where the treasury is the realm account and only a **passed proposal can spend it**.
No operator, no multisig, no off-chain tally — the code escrows the money and executes the payout.

- **Join** — stake GNOT for a seat. Voting weight = stake ÷ 1 GNOT, capped at 10 per member so a whale cannot run away with the hall.
- **Propose** — open a treasury spend. Every proposal carries a **bond** (≥ 0.5 GNOT): refunded when the proposal passes, confiscated by the treasury when it is rejected. Bad proposals cost their proposer.
- **Vote** — one weighted ballot per member, snapshotted at vote time (leaving the council later does not rewrite the tally).
- **Finalize** — anyone closes voting after the window (14,400 blocks); the realm computes pass/fail itself.
- **Execute** — pays the recipient from escrow and refunds the bond. Idempotent guards make a double payout impossible.
- **Cancel** — withdraw a proposal that drew no votes, full bond back.
- **Donate** — anyone funds the treasury without buying a seat.

Every function is a direct user call (`cur.Previous().IsUserCall()`), so no intermediate realm or
`maketx run` script can impersonate a payment; `unsafe.OriginSend()` is checked in the same
transaction that takes the money.

## Why this shape

The Gnome Tavern translates to a tavern that owns a shared pot. A tavern council is the natural
on-chain form: patrons stake, the house posts expenses as proposals, and everyone keeps an eye on
the treasury. It exercises the pieces judges look for on Gno.land — banker escrow, storage-backed
state, block-height deadlines via `runtime.ChainHeight()`, `chain.Emit` events, and a
markdown-rendered UI in `Render(path string)` with no frontend framework.

## Repository layout

```
council/
  gnomod.toml        module manifest (gno 0.9)
  council.gno        members, proposals, voting, escrow + treasury accounting
  render.gno         gnoweb UI: dashboard, proposal pages, help
  council_test.gno   17 tests
tavern/
  tavern.gno         companion escrow quest board (9 tests) — kept as a reference build
```

## Try it

With [Adena](https://www.adena.app/) or `gnokey` on the Onyx testnet:

```
gnokey maketx call -pkgpath gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/council \
  -func Join -send 1000000ugnot -gas-fee 5000000ugnot -gas-wanted 5000000 \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <key>
```

Proposal #1 — "Tavern website refresh" — is open on the live board right now.

## Test

```
gno test .   # within council/ — 17/17 pass
```

## Disclaimer

Testnet code; the treasury holds faucet GNOT only. Not financial advice. Built for the
[Gnome Tavern Hackathon](https://dorahacks.io/hackathon/gnome-tavern) on DoraHacks.
