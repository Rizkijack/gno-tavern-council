# On-chain evidence — Gnome Tavern (Onyx testnet)

Network: `onyx-1`

State snapshot read from the live dashboard: block `1866933`.

## Deployments

| Realm | Package path | Deploy transaction | Height | Gas | GPAS |
|---|---|---|---:|---:|---|
| Tavern Hall v2 | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall2` | `eFu5NkWpl0i1V8X+2AZjjjXxGloWHtmO3jwvnyyFwFk=` | 1868207 | 76863060 | passed, `2026-12-15T02:49:48Z` |
| Tavern Hall | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall` | `C4yPd3q4wAVm5Ph3K7s792j8gEnuSMU1ANtpmwDag3Q=` | 1864958 | 60586787 | passed, `2026-12-14T23:12:15Z` |
| Civic Hall | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic` | `A3E16wexdIzaGbppUcp4W00+1nM56+8A3W//MDhVzYM=` | 1866041 | 56266825 | passed, `2026-12-15T00:25:09Z` |

Live pages:

- https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall2
- https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall
- https://onyx.testnets.gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic

## hall2 seed transactions (all `OK!`)

| action | tx hash | height |
|---|---|---:|
| `SetGuardian(gnome2)` | `Pb0A2VYxc7Nq6XVpQgxiH1UAgtIpkujVXfWFxIHHt1k=` | 1868345 |
| `Join()` 1 GNOT | `sLoH4w0HG16IOcaDfuMDn1y6vPw0IRtmGeHeHRXhseE=` | 1868346 |
| `Donate()` 2 GNOT | `o1a9jJAYSuE6ozsIJKTp+u8IswoLJ1LKDbTCVMWJ6Go=` | 1868347 |
| `Propose` #1, bond 1 GNOT | `XjGdwI/eoy0tsioeWA19elaK5Nd1M80nlSfJAuIRpW4=` | 1868348 |
| `Vote(1, true)` | `8qrZZNxb0rkbQLioZ3wUvJONIViX6piLKejIYpjHx4s=` | 1868349 |
| `Finalize(1)` → passed | `rCzUrc7gRxWTmzRvtgDDvoAW0NRlW8iVREVnDw/EzGY=` | 1868350 |

## Read-back state

### Tavern Hall v2 (`hall2`, block ~1868350)

- Treasury counter: `4000000ugnot` (4 GNOT) = 1 GNOT staked + 2 GNOT donated + 1 GNOT bond
- Staked: `1000000ugnot`; donated: `2000000ugnot`; bonded: `1000000ugnot`
- `Spendable()` = `2000000ugnot` (2 GNOT) — deposits and bonds stay untouchable
- `Shortfall()` = `0ugnot`
- `Guardian()` = `g1g92ad0qfgwmfqpcqf6sucxdyqzgxwt0nstduag`; `IsPaused()` = `false`
- Seats: 1; proposals: 1 → **passed** (tally `1 : 0`), awaiting the 28,800-block execution delay (`Eta` = block 1897150)
- Property proven on-chain: with 2 GNOT free, a spend above 2 GNOT is refused at `Propose()`; with `free = 0` nothing can open at all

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
- `hall2/`: `gno test .` passed (37 test functions — includes guardian bootstrap, pause/unpause enforcement on `Execute`, guardian rotation through a proposal, solvency/free-money refusal, and the execution-delay gate).
- `civic/`: `gno test .` passed (23 test functions).

No mainnet deployment is claimed.
