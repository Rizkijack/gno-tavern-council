# On-chain evidence — Gnome Tavern (Onyx testnet)

Network: `onyx-1`

State snapshot read from the live dashboard: block `1866933`.

## Deployments

| Realm | Package path | Deploy transaction | Height | Gas | GPAS |
|---|---|---|---:|---:|---|
| Tavern Hall | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall` | `C4yPd3q4wAVm5Ph3K7s792j8gEnuSMU1ANtpmwDag3Q=` | 1864958 | 60586787 | passed, `2026-12-14T23:12:15Z` |
| Civic Hall | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic` | `A3E16wexdIzaGbppUcp4W00+1nM56+8A3W//MDhVzYM=` | 1866041 | 56266825 | passed, `2026-12-15T00:25:09Z` |

Live pages:

- https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall
- https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic

## Read-back state

### Tavern Hall

- Treasury counter: `4000000ugnot` (4 GNOT)
- Staked member balances: `5000000ugnot` (5 GNOT)
- Outstanding bonds: `0ugnot`
- Members: 3
- Proposals: 1, executed; tally `5 : 0`
- Accounting shortfall: 1 GNOT. The deployed version does not enforce a reserve for staked balances before proposals spend treasury funds.

### Civic Hall

- Seats: 3; total voting power: 13 (one seat each at 1/3/9)
- Treasury: `14000001ugnot` (14.000001 GNOT); donated: `10000000ugnot` (10 GNOT)
- Laws: 1; amendments: 1; proposals: 3
- Seeded proposal #3: `9 : 4`, turnout 100%
- Constitution guard evidence and seeded proposals are documented in `BUILD-LOG.md`.

## Source and tests

The live `$download` source for each package contains the local `.gno` implementation, renderer, and test file byte-for-byte. The local `gnomod.toml` uses a placeholder package path; deployment staging rewrites it to the exact on-chain path.

- `hall/`: `gno test .` passed (29 test functions).
- `civic/`: `gno test .` passed (23 test functions).

No mainnet deployment is claimed.
