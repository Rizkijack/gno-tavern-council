# Gnome Tavern — build evidence (2026-12-14)

Realm: `gno.land/r/g14ar9lagwnnq76cekxg27050ggsqys5nmrgkrjm/council`
Onyx testnet: `onyx-1`
Deploy tx hash: `oyh2ZU5U14ii3n318feLnZGfU2dqZU7vsqFDfyUz9us=`
GPAS verdict: **passed** @ 2026-12-14T13:50:33Z (before final GNOT batch cutoff 2026-12-16T01:00Z)

## Seed transactions
- Donate 5 GNOT  — tx `XbmVYcKBw4TSZlIKfWATiShv8UBTF4vrFvj6fVTMjI0=`
- Join 15 GNOT  — tx `214bb30Tnjy+ff6LYYpottoG/xWVmDXy+2pb4PT6KHk=`
- Propose #1 "Tavern website refresh" (bond 1 GNOT, asks 2 GNOT) — tx `0YKpbNz9OVGPIJTjjBXE4/vpvuBfWkwWg7UoRj41KyY=`

## On-chain state (read back from gnoweb, latest.testnets.gno.land)
- Treasury: 21 GNOT (5 + 15 + 1 bond — accounting invariant holds)
- Members: 1 (weight 10, capped)
- Proposals: 1 open, yes 0 / no 0

## Tests
- council: 17/17 `gno test` PASS
- tavern (escrow quest board, kept as library example): 9/9 PASS
