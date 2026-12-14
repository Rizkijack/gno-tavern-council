package tavern

import (
	"strconv"
	"strings"
)

// Render draws the board. Path "" shows the board; "quest/<id>" shows one
// quest in full.
func Render(path string) string {
	path = strings.Trim(path, "/")

	if path == "" {
		return renderBoard()
	}
	if strings.HasPrefix(path, "quest/") {
		id, err := strconv.ParseInt(strings.TrimPrefix(path, "quest/"), 10, 64)
		if err != nil {
			return "# Tavern\n\nNo such quest.\n"
		}
		return renderQuest(id)
	}
	if path == "help" {
		return renderHelp()
	}
	return "# Tavern\n\nUnknown page: " + esc(path) + "\n"
}

func renderBoard() string {
	var b strings.Builder

	b.WriteString("# 🍺 The Gnome Tavern — Quest Board\n\n")
	b.WriteString("Bounties are locked in GNOT by the realm itself. ")
	b.WriteString("A poster escrows, a hunter delivers, the realm pays.\n\n")

	b.WriteString("| total quests | escrowed | open | claimed | done |\n")
	b.WriteString("|---|---|---|---|---|\n")

	var open, claimed, done int
	for _, q := range quests {
		switch q.Status {
		case StatusOpen:
			open++
		case StatusClaimed:
			claimed++
		case StatusCompleted:
			done++
		}
	}
	b.WriteString("| " + strconv.Itoa(len(quests)) +
		" | " + gnot(OpenBounty()) +
		" | " + strconv.Itoa(open) +
		" | " + strconv.Itoa(claimed) +
		" | " + strconv.Itoa(done) + " |\n\n")

	if len(quests) == 0 {
		b.WriteString("_The board is empty. Post the first quest and put a bounty behind it._\n")
		return b.String()
	}

	b.WriteString("## Open bounties\n\n")
	b.WriteString("| id | quest | reward | status | hunter |\n")
	b.WriteString("|---|---|---|---|---|\n")

	// newest first, deterministic order
	for i := len(quests) - 1; i >= 0; i-- {
		q := quests[i]
		b.WriteString("| [" + strconv.FormatInt(q.ID, 10) + "](/r/" + pkgPathHint + "/quest/" + strconv.FormatInt(q.ID, 10) + ")")
		b.WriteString(" | " + esc(q.Title))
		b.WriteString(" | " + gnot(q.Reward))
		b.WriteString(" | " + statusLabel(q.Status))
		b.WriteString(" | " + hunterLabel(q))
		b.WriteString(" |\n")
	}

	b.WriteString("\n## How it works\n\n")
	b.WriteString("1. `PostQuest(title, detail)` with GNOT attached — the bounty is escrowed by this realm.\n")
	b.WriteString("2. `ClaimQuest(id)` — a hunter takes the work.\n")
	b.WriteString("3. `CompleteQuest(id, proof)` — the poster releases the escrow to the hunter.\n")
	b.WriteString("4. `CancelQuest(id)` — refund an unclaimed quest; `AbandonQuest(id)` — hand it back.\n\n")
	b.WriteString("Anyone can raise a bounty with `TipQuest(id)`. ")
	b.WriteString("See [/help](/r/" + pkgPathHint + "/help) for the full command list.\n")
	return b.String()
}

func renderQuest(id int64) string {
	q, ok := GetQuest(id)
	if !ok {
		return "# Tavern\n\nNo such quest.\n"
	}

	var b strings.Builder
	b.WriteString("# Quest #" + strconv.FormatInt(q.ID, 10) + " — " + esc(q.Title) + "\n\n")
	b.WriteString("**Reward:** " + gnot(q.Reward) + "  \n")
	b.WriteString("**Status:** " + statusLabel(q.Status) + "  \n")
	b.WriteString("**Poster:** `" + q.Poster.String() + "`  \n")
	if q.Hunter != address("") {
		b.WriteString("**Hunter:** `" + q.Hunter.String() + "`  \n")
	}
	if q.Tips > 0 {
		b.WriteString("**Top-ups:** " + strconv.FormatInt(q.Tips, 10) + "  \n")
	}
	b.WriteString("\n## Brief\n\n")
	if q.Detail == "" {
		b.WriteString("_No brief attached._\n")
	} else {
		b.WriteString(esc(q.Detail) + "\n")
	}
	if q.Proof != "" {
		b.WriteString("\n## Delivered proof\n\n")
		b.WriteString(esc(q.Proof) + "\n")
	}
	b.WriteString("\n---\n\n[← back to the board](/r/" + pkgPathHint + ")\n")
	return b.String()
}

func renderHelp() string {
	var b strings.Builder
	b.WriteString("# 🍺 Tavern — commands\n\n")
	b.WriteString("| function | send | what it does |\n|---|---|---|\n")
	b.WriteString("| `PostQuest(title, detail)` | GNOT | posts a quest and escrows the bounty |\n")
	b.WriteString("| `TipQuest(id)` | GNOT | raises the bounty on a live quest |\n")
	b.WriteString("| `ClaimQuest(id)` | — | a hunter takes the quest |\n")
	b.WriteString("| `AbandonQuest(id)` | — | hunter returns it to the board |\n")
	b.WriteString("| `CompleteQuest(id, proof)` | — | poster pays the hunter from escrow |\n")
	b.WriteString("| `CancelQuest(id)` | — | poster refunds an unclaimed quest |\n\n")
	b.WriteString("Read-only: `GetQuest(id)`, `QuestCount()`, `OpenBounty()`.\n\n")
	b.WriteString("Escrow never leaves this realm except through `CompleteQuest` or `CancelQuest`.\n")
	return b.String()
}

// --- formatting helpers ------------------------------------------------

// pkgPathHint is filled by init from the realm's own path so links work
// both on testnet and mainnet without editing the source.
var pkgPathHint = ""

func gnot(ugnot int64) string {
	if ugnot <= 0 {
		return "—"
	}
	whole := ugnot / 1_000_000
	frac := ugnot % 1_000_000
	if frac == 0 {
		return strconv.FormatInt(whole, 10) + " GNOT"
	}
	s := strconv.FormatInt(frac+1_000_000, 10)[1:]
	s = strings.TrimRight(s, "0")
	return strconv.FormatInt(whole, 10) + "." + s + " GNOT"
}

func statusLabel(s int) string {
	switch s {
	case StatusOpen:
		return "🟢 open"
	case StatusClaimed:
		return "🛠 claimed"
	case StatusCompleted:
		return "✅ paid"
	case StatusCancelled:
		return "↩︎ refunded"
	}
	return "?"
}

func hunterLabel(q *Quest) string {
	if q.Hunter == address("") {
		return "—"
	}
	s := q.Hunter.String()
	if len(s) > 12 {
		return "`" + s[:6] + "…" + s[len(s)-4:] + "`"
	}
	return "`" + s + "`"
}

// esc neutralises markdown control characters in user-supplied text so a
// quest cannot inject tables, links or headings into the board.
func esc(s string) string {
	replacer := strings.NewReplacer(
		"\\", "\\\\",
		"|", "\\|",
		"[", "\\[",
		"]", "\\]",
		"*", "\\*",
		"_", "\\_",
		"`", "\\`",
		"<", "&lt;",
		">", "&gt;",
		"\r", " ",
	)
	out := replacer.Replace(s)
	if len(out) > 400 {
		out = out[:400] + "…"
	}
	return out
}
