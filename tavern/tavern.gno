// Package tavern implements a GNOT-escrowed quest board, the on-chain
// heart of the Gnome Tavern.
//
// A poster locks a real GNOT bounty in the realm account and writes the
// quest on the board. A hunter claims it, ships the work, and the poster
// releases the escrow to the hunter. Nobody custodies the money in
// between: the realm does, and the rules below are the only way out.
package tavern

import (
	"errors"
	"strconv"
	"strings"

	"chain"
	"chain/banker"
	"chain/runtime/unsafe"
)

// Quest lifecycle. A quest moves forward only; the transitions allowed
// from each state are the ones implemented by the exported functions.
const (
	StatusOpen      = 0 // posted, escrowed, waiting for a hunter
	StatusClaimed   = 1 // a hunter took it and is working
	StatusCompleted = 2 // paid out, terminal
	StatusCancelled = 3 // refunded, terminal
)

const (
	denomUgnot = "ugnot"
	maxTitle   = 80
	maxDetail  = 700
	maxProof   = 240
	maxQuests  = 1000
	maxReward  = 1_000_000_000 // 1000 GNOT, a sane ceiling per quest
)

var (
	ErrNotUser      = errors.New("tavern: only direct user calls are accepted")
	ErrNoReward     = errors.New("tavern: post a quest with a ugnot reward attached")
	ErrBadTitle     = errors.New("tavern: title must be 1-80 characters")
	ErrBadDetail    = errors.New("tavern: detail is longer than 700 characters")
	ErrBadProof     = errors.New("tavern: proof is longer than 240 characters")
	ErrRewardCap    = errors.New("tavern: reward exceeds the per-quest ceiling")
	ErrBoardFull    = errors.New("tavern: the board is full")
	ErrQuestMissing = errors.New("tavern: no such quest")
	ErrNotPoster    = errors.New("tavern: caller is not the quest poster")
	ErrNotHunter    = errors.New("tavern: caller is not the quest hunter")
	ErrBadStatus    = errors.New("tavern: quest is not in the required state")
	ErrSelfClaim    = errors.New("tavern: the poster cannot hunt their own quest")
)

// Quest is one entry on the board. Reward is the amount still held in
// escrow by the realm, in ugnot; it is zeroed on payout or refund.
type Quest struct {
	ID     int64
	Poster address
	Title  string
	Detail string
	Reward int64
	Hunter address
	Proof  string
	Status int
	Tips   int64 // number of separate top-ups, for the board display
}

var (
	quests []*Quest
	nextID int64 = 1
)

// PostQuest writes a new quest on the board and locks the attached
// ugnot in the realm account as the bounty. Returns the new quest id.
func PostQuest(cur realm, title, detail string) int64 {
	assertUserCall(cur)

	title = strings.TrimSpace(title)
	detail = strings.TrimSpace(detail)
	if n := len(title); n == 0 || n > maxTitle {
		panic(ErrBadTitle)
	}
	if len(detail) > maxDetail {
		panic(ErrBadDetail)
	}
	if len(quests) >= maxQuests {
		panic(ErrBoardFull)
	}

	reward := unsafe.OriginSend().AmountOf(denomUgnot)
	if reward <= 0 {
		panic(ErrNoReward)
	}
	if reward > maxReward {
		panic(ErrRewardCap)
	}

	id := nextID
	nextID++

	q := &Quest{
		ID:     id,
		Poster: cur.Previous().Address(),
		Title:  title,
		Detail: detail,
		Reward: reward,
		Status: StatusOpen,
	}
	quests = append(quests, q)

	chain.Emit("QuestPosted",
		"id", strconv.FormatInt(id, 10),
		"poster", q.Poster.String(),
		"reward", strconv.FormatInt(reward, 10),
	)
	return id
}

// TipQuest adds ugnot to an open or already-claimed quest, raising the
// bounty for whoever ends up completing it. Anyone may tip.
func TipQuest(cur realm, id int64) int64 {
	assertUserCall(cur)

	q := mustQuest(id)
	if q.Status == StatusCompleted || q.Status == StatusCancelled {
		panic(ErrBadStatus)
	}

	amount := unsafe.OriginSend().AmountOf(denomUgnot)
	if amount <= 0 {
		panic(ErrNoReward)
	}
	if q.Reward+amount > maxReward {
		panic(ErrRewardCap)
	}

	q.Reward += amount
	q.Tips++

	chain.Emit("QuestTipped",
		"id", strconv.FormatInt(id, 10),
		"amount", strconv.FormatInt(amount, 10),
		"reward", strconv.FormatInt(q.Reward, 10),
	)
	return q.Reward
}

// ClaimQuest assigns an open quest to the caller. The escrow stays with
// the realm; claiming moves no money.
func ClaimQuest(cur realm, id int64) {
	assertUserCall(cur)

	q := mustQuest(id)
	if q.Status != StatusOpen {
		panic(ErrBadStatus)
	}

	caller := cur.Previous().Address()
	if q.Poster == caller {
		panic(ErrSelfClaim)
	}

	q.Hunter = caller
	q.Status = StatusClaimed

	chain.Emit("QuestClaimed", "id", strconv.FormatInt(id, 10), "hunter", caller.String())
}

// AbandonQuest puts a claimed quest back on the board. Only the hunter
// may abandon, and the bounty stays escrowed.
func AbandonQuest(cur realm, id int64) {
	assertUserCall(cur)

	q := mustQuest(id)
	if q.Status != StatusClaimed {
		panic(ErrBadStatus)
	}
	if q.Hunter != cur.Previous().Address() {
		panic(ErrNotHunter)
	}

	q.Hunter = address("")
	q.Status = StatusOpen

	chain.Emit("QuestAbandoned", "id", strconv.FormatInt(id, 10))
}

// CompleteQuest is the payout: the poster accepts the delivered work and
// the realm sends the escrowed bounty to the hunter.
func CompleteQuest(cur realm, id int64, proof string) {
	assertUserCall(cur)

	q := mustQuest(id)
	if q.Poster != cur.Previous().Address() {
		panic(ErrNotPoster)
	}
	if q.Status != StatusClaimed {
		panic(ErrBadStatus)
	}

	proof = strings.TrimSpace(proof)
	if len(proof) > maxProof {
		panic(ErrBadProof)
	}

	banker_ := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	reward := q.Reward
	if reward > 0 {
		if got := banker_.GetCoin(cur.Address(), denomUgnot); got < reward {
			panic("tavern: escrow underfunded, refusing to pay")
		}
		banker_.SendCoins(cur.Address(), q.Hunter, chain.NewCoins(chain.NewCoin(denomUgnot, reward)))
	}

	q.Reward = 0
	q.Proof = proof
	q.Status = StatusCompleted

	chain.Emit("QuestCompleted",
		"id", strconv.FormatInt(id, 10),
		"hunter", q.Hunter.String(),
		"paid", strconv.FormatInt(reward, 10),
	)
}

// CancelQuest refunds an unclaimed quest to its poster.
func CancelQuest(cur realm, id int64) {
	assertUserCall(cur)

	q := mustQuest(id)
	if q.Poster != cur.Previous().Address() {
		panic(ErrNotPoster)
	}
	if q.Status != StatusOpen {
		panic(ErrBadStatus)
	}

	banker_ := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	reward := q.Reward
	if reward > 0 {
		banker_.SendCoins(cur.Address(), q.Poster, chain.NewCoins(chain.NewCoin(denomUgnot, reward)))
	}

	q.Reward = 0
	q.Status = StatusCancelled

	chain.Emit("QuestCancelled", "id", strconv.FormatInt(id, 10), "refunded", strconv.FormatInt(reward, 10))
}

// --- views -------------------------------------------------------------

// GetQuest returns a copy of a quest, safe to read from other realms.
func GetQuest(id int64) (Quest, bool) {
	if id < 1 || id > int64(len(quests)) {
		return Quest{}, false
	}
	return *quests[id-1], true
}

// QuestCount returns how many quests have ever been posted.
func QuestCount() int64 { return int64(len(quests)) }

// OpenBounty returns the total ugnot still locked in escrow.
func OpenBounty() int64 {
	var total int64
	for _, q := range quests {
		total += q.Reward
	}
	return total
}

// --- internals ---------------------------------------------------------

func assertUserCall(cur realm) {
	if !cur.Previous().IsUserCall() {
		panic(ErrNotUser)
	}
}

func mustQuest(id int64) *Quest {
	if id < 1 || id > int64(len(quests)) {
		panic(ErrQuestMissing)
	}
	return quests[id-1]
}
