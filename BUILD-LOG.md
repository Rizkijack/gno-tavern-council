# Tavern Hall — build log

Gnome Tavern Hackathon · Gno.land · deadline 2026-12-18 01:00 UTC

## Live realm (testnet onyx)

| item | value |
|---|---|
| package path | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall` |
| deploy tx | `C4yPd3q4wAVm5Ph3K7s792j8gEnuSMU1ANtpmwDag3Q=` |
| deploy height | `1864958` |
| gas used | `60586787` |
| GPAS | **passed** `2026-12-14T23:12:15Z` |
| local UI | `http://localhost:5173` (reads chain over ABCI) |

Earlier realm, superseded: `.../council` — deploy tx `oyh2ZU5U14ii3n318feLnZGfU2dqZU7vsqFDfyUz9us=`, GPAS passed `2026-12-14T13:50:33Z`.

## Deploy notes (learned the hard way)

- Prebuilt `gno` binaries bake `GNOROOT=/__w/gno/gno` from CI; must set `GNOROOT=/root/gno` against a real checkout or stdlib is not found.
- Gas: first `addpkg` attempt with `-gas-wanted 20000000` ran out (needed ~40.4M). Deploy needs ~60M.
- `gnomod.toml` must declare the **exact** package path being deployed. A mismatch is rejected as `vm.InvalidPkgPathError` ("invalid package path"), which looks like a bad name but is really a manifest mismatch.
- Gas price on onyx: `auth/gasprice` → `{"gas":"1000","price":"1ugnot"}`.
- Each `addpkg` charges a storage deposit (measured 4.69 GNOT for a ~19KB realm) on top of the fee.

## Live on-chain evidence

| action | tx hash |
|---|---|
| gnome2 joins (1 GNOT) | `aperLTzVv65s0kAF/caCL2/SoFp4j4thoaB4GAounBw=` |
| main seat delegates → gnome2 | `x1hLws/2j5YktkisOrQp9K41ntS/BHjHgsZPOh1YubA=` |
| gnome2 proposes "Pay the bard" | `blsigaSvPi7Q1j5f8J5FOBlc/VgFxLELeb8wYMFin+Y=` |
| gnome2 votes (carries 5 weight) | `J7R8VvkwNH6E+sXZ+xttBunzww1qN936JOidtV+RS2g=` |
| finalize → passed | `jJlNAFryyBc+wS4tek796Hxs3UDPkYd4mfrIuzvtOg8=` |
| execute → paid the recipient | `r9kRUo3isPQ7tqVZOc3Lzy+B0Q1bE+SDXOlm0o4NkDQ=` |

Payout verified: recipient balance 623100 → 1223100 ugnot (+1 GNOT exactly).

## State after the demo

- seats: 3 (3 + 1 + 1 GNOT stakes)
- weight: two seats delegate to one, so a single ballot carried **5 votes**
- proposal #1: executed, 5 : 0, ballot reason "A quiet tavern is a dead tavern"
- treasury counter 4 GNOT vs 5 GNOT owed to members → shown in the UI as
  `free` going **1 GNOT short**. This is a real accounting gap created by the
  demo spending staked money, and it is surfaced rather than hidden.

## Realm parameters

| param | value |
|---|---|
| min seat stake | 1 GNOT |
| min proposal bond | 0.5 GNOT |
| voting window | 14400 blocks (~14h at onyx's measured 3.6s/block) |
| weight | 1 per GNOT, capped at 10 per seat |
| delegation | liquid, transitive, cycles refused |
| max title / detail / reason | 80 / 700 / 120 chars |

## Tests

`gno test .` green. Coverage includes delegation transitivity, cycle refusal,
delegator-cannot-also-vote, early finalize when every seat has voted, bond
slash on reject, double-execute rejection, and markdown injection escaping.

---

# civic — tiered membership + on-chain constitution

Second realm: `G:\PROJECT\gnometavern\civic`. **Deployed to onyx testnet.**

| item | value |
|---|---|
| package path | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/civic` |
| deploy tx | `A3E16wexdIzaGbppUcp4W00+1nM56+8A3W//MDhVzYM=` |
| deploy height | `1866041` |
| gas used | `56266825` |
| GPAS | **passed** `2026-12-15T00:25:09Z` |
| tests | **23 passing** |

## Why it exists

The `hall` realm is token-weighted, so a rich seat outvotes the room. `civic`
answers that: power is a property of the seat's **tier**, and stake is only a
refundable deposit that qualifies a seat for that tier.

| tier | votes each | stake to sit | note |
|---|--:|--:|---|
| citizen | 1 | 0 GNOT | |
| steward | 3 | 1 GNOT | |
| founder | 9 | 5 GNOT | 5× the stake of a steward, 3× the votes — not 5× |

Invariants enforced in code, not just in prose:

- `Join(tier)` refuses an address that already holds a seat → one address, one seat.
- Sending extra GNOT with `Join(tier=1)` does not raise the tier or the weight.
- Weight is derived from `tier`, never from `Stake` or balance.

## Constitution

Three articles, checked **inside `Propose*` before the ballot exists**:

- `A1` voting power comes from tier, never from stake or balance
- `A2` treasury money only moves under an enacted law
- `A3` one address holds one seat

Amendments need 66.6% of weight cast **plus** at least one founder in favour,
with a 30% turnout floor on total power.

## Live on-chain proof

Both constitutional guards demonstrated against the real chain, not in tests:

| claim | tx result |
|---|---|
| law asserting `weight = stake` is refused before the ballot | `civic: this law violates the constitution and can never be enacted` |
| overpaying to buy a second, heavier seat is refused | `civic: one address, one seat` |

Seeded state, all verifiable via `vm/qrender`:

| proposal | kind | outcome | tally |
|---|---|---|---|
| #1 Buy candles for the hall | law | 📜 in force | 12 : 0, turnout 92% |
| #2 Founders carry twelve votes | amendment | 📜 in force | 9 : 3, turnout 92%, 1 founder |
| #3 Fix the leaking roof | law | ✅ passed | 9 : 4, turnout 100% |

Tier ladder producing the real split: founder 9 + steward 3 + citizen 1 = 13
total power across 3 seats.

## Deploy notes specific to civic

- `gnokey` rejects `-send 0ugnot` (`parseCoins: non-positive coin amount`), so a
  zero-stake tier must be seated with `-send 1ugnot`. The realm accepts it; the
  registry then shows `0.000001 GNOT` for that seat.
- Source is 42 KB → 56.3 M gas and ~10 GNOT of storage deposit.

## Explicitly NOT built (do not claim these)

- Sub-DAO templates with their own budgets under a parent charter.
- Implementation registry / rollback to a previous realm version, the way
  `r/gov/dao.UpdateImpl` + `AllowedDAOs` works.
- AI summary of on-chain realm source.
- Monthly per-tier reward distribution.

`r/gov/dao` reference API confirmed available in GNOROOT for a future
escalation path: `MustCreateProposal`, `MustVoteOnProposalSimple`,
`ExecuteProposal`, `UpdateImpl`, `AllowedDAOs`, `NewProposalRequest`.

## What is NOT done (project-wide)


- No BUIDL submission yet.
- No public repo push yet (remote configured: `Rizkijack/gno-tavern-council`).
- No demo video.
- Not deployed to mainnet; needs the GNOT grant from the final batch
  (cutoff 2026-12-16 01:00 UTC) or self-funded.

---

# hall2 — solvency, delay, and a revocable guardian

Third Hall generation, deployed 2026-12-15, closing the accounting gap that the
deployed `hall` shows in its live state.

| item | value |
|---|---|
| package path | `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/hall2` |
| deploy tx | `eFu5NkWpl0i1V8X+2AZjjjXxGloWHtmO3jwvnyyFwFk=` |
| deploy height | `1868207` |
| gas used | `76863060` |
| GPAS | **passed** `2026-12-15T02:49:48Z` (before the final GNOT batch cutoff) |
| tests | **37 passing** |

## What changed against `hall`

Three properties are now enforced by code, not by prose:

1. **Solvency.** `Spendable() = treasury − StakedTotal() − bonded`. A spend that
   does not fit inside free money is refused at `Propose()` and checked again at
   `Execute()`. `Shortfall()` is exposed so a UI must show an under-funded
   ledger instead of clamping it to zero.
2. **Delay.** A carried proposal sets `Eta = now + 28_800` blocks (~24h) and
   `Execute()` refuses before it, so the room gets a window to react.
3. **Break glass.** `SetGuardian()` seeds a guardian exactly once; afterwards the
   seat moves only through `ProposeGuardianChange()` + a passed vote + `Execute()`.
   `Pause()` / `Unpause()` stop payouts and nothing else — the guardian cannot
   move funds or edit rules.

New tests cover guardian bootstrap-only, pause enforcement on `Execute`, guardian
rotation through the proposal lifecycle, same-guardian refusal, solvency views,
spend-beyond-free-money refusal, and the execution-delay gate.

## Live demo state (all `OK!`)

| action | tx hash | height |
|---|---|---:|
| `SetGuardian(gnome2)` | `Pb0A2VYxc7Nq6XVpQgxiH1UAgtIpkujVXfWFxIHHt1k=` | 1868345 |
| `Join()` 1 GNOT | `sLoH4w0HG16IOcaDfuMDn1y6vPw0IRtmGeHeHRXhseE=` | 1868346 |
| `Donate()` 2 GNOT | `o1a9jJAYSuE6ozsIJKTp+u8IswoLJ1LKDbTCVMWJ6Go=` | 1868347 |
| `Propose` #1, bond 1 GNOT | `XjGdwI/eoy0tsioeWA19elaK5Nd1M80nlSfJAuIRpW4=` | 1868348 |
| `Vote(1, true)` | `8qrZZNxb0rkbQLioZ3wUvJONIViX6piLKejIYpjHx4s=` | 1868349 |
| `Finalize(1)` → passed | `rCzUrc7gRxWTmzRvtgDDvoAW0NRlW8iVREVnDw/EzGY=` | 1868350 |

State after the seed: treasury 4 GNOT (1 staked + 2 donated + 1 bond),
`Spendable()` 2 GNOT, `Shortfall()` 0, 1 seat, proposal #1 passed with a
`1 : 0` tally. `Execute(1)` opens at block `1897150` (~2026-12-16 07:50 UTC);
that payout is deliberately pending, which is the delay doing its job.

## Deploy notes specific to hall2

- 58 KB of source+tests → 76.9 M gas (worst so far) and a corresponding storage
  deposit; `-gas-wanted 300000000` left comfortable headroom.
- The package clause must match the new path segment: the directory is `hall2`,
  so `package hall2` and `module = "gno.land/r/gnome/hall2"` in the repo, with
  the staging copy rewriting `gnomod.toml` to the exact deploy path.
- Landing tests required re-funding: several tests written for `hall` propose
  spend out of staked money, which `hall2` now refuses. Each now donates first.
  Anything asserting an exact treasury figure was updated for that donation.

