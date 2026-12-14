package tavern

import (
	"strings"
	"testing"

	"chain"
)

// asUser switches the realm to a user call (EOA) by caller, attaches
// ugnot if any, then runs fn as a cross-realm call. `cur` must be the
// realm the test runner passed in: Gno only accepts a bare realm
// identifier as the first argument to a crossing call.
func asUser(cur realm, caller address, ugnot int64, fn func(cur realm)) {
	testing.SetRealm(testing.NewUserRealm(caller))
	if ugnot > 0 {
		coins := chain.NewCoins(chain.NewCoin("ugnot", ugnot))
		testing.SetOriginSend(coins)
		// In a real tx the banker credits the realm account; the test
		// harness has no bank, so fund the package realm explicitly or
		// every payout aborts on the escrow-underfunded guard. Note cur
		// tracks the *current* realm, which SetRealm just changed to the
		// caller — so derive the escrow account from the package path.
		testing.IssueCoins(pkgAddr(), coins)
	}
	fn(cross(cur))
}

func reset() {
	quests = nil
	nextID = 1
}

// abortsUser is asUser but returns the abort value instead of letting it
// escape. Gno aborts raised while crossing a realm are NOT catchable with
// recover(); revive() is the builtin that captures them.
func abortsUser(cur realm, caller address, ugnot int64, fn func(cur realm)) any {
	testing.SetRealm(testing.NewUserRealm(caller))
	if ugnot > 0 {
		coins := chain.NewCoins(chain.NewCoin("ugnot", ugnot))
		testing.SetOriginSend(coins)
		testing.IssueCoins(pkgAddr(), coins)
	}
	return revive(func() { fn(cross(cur)) })
}

// pkgAddr is the address the escrow sits at: the realm's own account.
func pkgAddr() address {
	return testing.NewCodeRealm("gno.land/r/gnome/tavern").Address()
}

func TestPostQuestEscrowsReward(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")

	asUser(cur, poster, 5000000, func(cur realm) {
		id := PostQuest(cur, "Write a Gno tutorial", "Explain realms in 10 minutes")
		if id != 1 {
			t.Fatalf("first quest id = %d, want 1", id)
		}
	})

	q, ok := GetQuest(1)
	if !ok {
		t.Fatal("quest 1 missing")
	}
	if q.Reward != 5000000 {
		t.Fatalf("reward = %d, want 5000000", q.Reward)
	}
	if q.Status != StatusOpen {
		t.Fatalf("status = %d, want open", q.Status)
	}
	if q.Poster != poster {
		t.Fatalf("poster = %s, want %s", q.Poster, poster)
	}
}

func TestPostQuestRequiresReward(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")

	v := abortsUser(cur, poster, 0, func(cur realm) {
		PostQuest(cur, "Free work", "no bounty")
	})
	if v == nil {
		t.Fatal("expected an abort when posting without a reward")
	}
	if QuestCount() != 0 {
		t.Fatalf("quest count = %d, want 0 after a rejected post", QuestCount())
	}
}

func TestClaimRejectsSelfClaim(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")

	asUser(cur, poster, 2000000, func(cur realm) {
		PostQuest(cur, "Own quest", "self claim should fail")
	})

	v := abortsUser(cur, poster, 0, func(cur realm) {
		ClaimQuest(cur, 1)
	})
	if v == nil {
		t.Fatal("expected an abort on self claim")
	}
	q, _ := GetQuest(1)
	if q.Status != StatusOpen {
		t.Fatalf("status = %d, want still open", q.Status)
	}
}

func TestFullLifecyclePaysHunter(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")
	hunter := address("g1hunter0000000000000000000000000000")

	asUser(cur, poster, 7000000, func(cur realm) {
		PostQuest(cur, "Ship the tavern", "deliver realm + tests")
	})
	asUser(cur, hunter, 0, func(cur realm) {
		ClaimQuest(cur, 1)
	})
	asUser(cur, poster, 0, func(cur realm) {
		CompleteQuest(cur, 1, "realm deployed, tests green")
	})

	q, _ := GetQuest(1)
	if q.Status != StatusCompleted {
		t.Fatalf("status = %d, want completed", q.Status)
	}
	if q.Reward != 0 {
		t.Fatalf("reward after payout = %d, want 0", q.Reward)
	}
	if q.Hunter != hunter {
		t.Fatalf("hunter = %s, want %s", q.Hunter, hunter)
	}
	if OpenBounty() != 0 {
		t.Fatalf("open bounty after payout = %d, want 0", OpenBounty())
	}
	if q.Proof == "" {
		t.Fatal("proof not stored")
	}
}

func TestCancelRefundsPoster(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")

	asUser(cur, poster, 3000000, func(cur realm) {
		PostQuest(cur, "Never mind", "cancelling this one")
	})
	asUser(cur, poster, 0, func(cur realm) {
		CancelQuest(cur, 1)
	})

	q, _ := GetQuest(1)
	if q.Status != StatusCancelled {
		t.Fatalf("status = %d, want cancelled", q.Status)
	}
	if q.Reward != 0 {
		t.Fatalf("reward after refund = %d, want 0", q.Reward)
	}
	if OpenBounty() != 0 {
		t.Fatalf("open bounty after refund = %d, want 0", OpenBounty())
	}
}

func TestTipRaisesBounty(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")
	tipper := address("g1tipper0000000000000000000000000000")

	asUser(cur, poster, 1000000, func(cur realm) {
		PostQuest(cur, "Tip me", "someone raise this")
	})
	asUser(cur, tipper, 2500000, func(cur realm) {
		TipQuest(cur, 1)
	})

	q, _ := GetQuest(1)
	if q.Reward != 3500000 {
		t.Fatalf("reward after tip = %d, want 3500000", q.Reward)
	}
	if q.Tips != 1 {
		t.Fatalf("tips = %d, want 1", q.Tips)
	}
}

func TestNonPosterCannotComplete(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")
	hunter := address("g1hunter0000000000000000000000000000")

	asUser(cur, poster, 4000000, func(cur realm) {
		PostQuest(cur, "Guarded payout", "only poster releases")
	})
	asUser(cur, hunter, 0, func(cur realm) {
		ClaimQuest(cur, 1)
	})

	v := abortsUser(cur, hunter, 0, func(cur realm) {
		CompleteQuest(cur, 1, "paid myself")
	})
	if v == nil {
		t.Fatal("expected an abort when the hunter tries to release the escrow")
	}
	q, _ := GetQuest(1)
	if q.Status != StatusClaimed {
		t.Fatalf("status = %d, want still claimed", q.Status)
	}
	if q.Reward != 4000000 {
		t.Fatalf("reward = %d, want the 4000000 still escrowed", q.Reward)
	}
}

func TestRenderBoard(cur realm, t *testing.T) {
	reset()

	out := Render("")
	if !strings.Contains(out, "Quest Board") {
		t.Fatal("board render missing title")
	}

	poster := address("g1poster0000000000000000000000000000")
	asUser(cur, poster, 1000000, func(cur realm) {
		PostQuest(cur, "Rendered quest", "should show on the board")
	})

	out = Render("")
	if !strings.Contains(out, "Rendered quest") {
		t.Fatal("board render missing the quest title")
	}
	if !strings.Contains(out, "1 GNOT") {
		t.Fatal("board render missing the reward")
	}

	one := Render("quest/1")
	if !strings.Contains(one, "Rendered quest") {
		t.Fatal("quest page missing the title")
	}
	if !strings.Contains(one, "1 GNOT") {
		t.Fatal("quest page missing the reward")
	}
}

// A quest title must not be able to break out of the markdown table.
func TestRenderEscapesTableBreakout(cur realm, t *testing.T) {
	reset()
	poster := address("g1poster0000000000000000000000000000")

	asUser(cur, poster, 1000000, func(cur realm) {
		PostQuest(cur, "evil | title | injection", "body")
	})

	out := Render("")
	if strings.Contains(out, "| evil | title | injection |") {
		t.Fatal("title was not escaped: table breakout possible")
	}
	if !strings.Contains(out, `evil \| title`) {
		t.Fatal("expected escaped pipes in the rendered title")
	}
}
