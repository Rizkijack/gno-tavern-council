# Gnome Tavern Governance

Three Gno.land governance realms deployed to the Onyx testnet (`onyx-1`). The final live packages in this repository are `hall`, `hall2`, and `civic`. `hall2` is the hardened successor to `hall`.

## Live realms

| Realm | Package | Purpose |
|---|---|---|
| Tavern Hall v2 | [`gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall2`](https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall2) | Hall with the solvency invariant (`spendable = treasury − staked − bonded`), a 24h execution delay, a guardian who can pause payouts (never move funds), and a guardian replaceable only by a passed proposal. 37 tests. |
| Tavern Hall | [`gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall`](https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall) | Token-weighted treasury governance, bonded proposals, delegation, and payouts. |
| Civic Hall | [`gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic`](https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic) | Tier-weighted governance (citizen/steward/founder = 1/3/9 votes), constitution, laws, and amendments. |

### Known Hall accounting shortfall — fixed in hall2

At the latest checked live state, Hall reported 4 GNOT in its treasury counter versus 5 GNOT of member stakes, with no bonds outstanding: a 1 GNOT shortfall. The deployed Hall code does not reserve member stakes before approving a spend.

`hall2` exists because of that gap: it refuses to open or execute a spend unless `treasury − staked − bonded` covers it, exposes `Spendable()` / `Shortfall()` so a UI must show the gap, and holds every passed payout for 28,800 blocks before it can fire. Hall's live state above is kept as an honest record of the earlier design.

Civic's live state at block 1866933: 3 seats, 13 total voting power, 14.000001 GNOT treasury, 1 law, 1 amendment, and 3 proposals. Hall at the same read had 3 seats and 1 executed proposal.

Deployment transactions, GPAS results, and transaction evidence are recorded in `BUILD-LOG.md` and `evidence.md`.

## Repository layout

- `hall2/` — source and tests for the deployed Hall v2 package (solvency + delay + guardian).
- `hall/` — source and tests for the deployed Hall package.
- `civic/` — source and tests for the deployed Civic package.
- `web/` — read-only local dashboard for both live realms; Node.js built-ins only, no `npm install` required.
- `council/` — earlier, superseded Hall implementation.
- `tavern/` — companion escrow quest-board reference build.

## Tests

Use the pinned Gno toolchain in WSL with `GNOROOT=/root/gno`:

```bash
export GNOROOT=/root/gno
export PATH=/root/.gno/bin:$PATH
cd /mnt/g/PROJECT/gnometavern/hall
gno test .
cd /mnt/g/PROJECT/gnometavern/hall2
gno test .
cd /mnt/g/PROJECT/gnometavern/civic
gno test .
```

Both deployed package suites pass. Add `-v` to print individual test results.

## Local dashboard

From WSL:

```bash
cd /mnt/g/PROJECT/gnometavern/web
node server.js
```

Open `http://localhost:5173` (use `?realm=civic` for Civic Hall). The server binds to `127.0.0.1` and reads public Onyx state over ABCI. `GNO_RPC`, `GNO_PKG`, `GNO_CIVIC`, and `PORT` override its defaults. It is read-only and does not require wallet credentials.

This repository snapshot represents testnet deployments only; it does not claim a mainnet deployment.
