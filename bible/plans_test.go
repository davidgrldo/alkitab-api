package bible

import "testing"

func TestReadingPlansCoverCanonExactlyOnce(t *testing.T) {
	for _, plan := range ReadingPlans() {
		seen := map[Reading]bool{}
		for day := 1; day <= plan.Days; day++ {
			assignment, err := ReadingPlanDay(plan.ID, day)
			if err != nil {
				t.Fatal(err)
			}
			if len(assignment.Readings) == 0 {
				t.Fatalf("%s day %d is empty", plan.ID, day)
			}
			for _, chapter := range assignment.Readings {
				if seen[chapter] {
					t.Fatalf("%s repeats %+v", plan.ID, chapter)
				}
				seen[chapter] = true
			}
		}
		if len(seen) != plan.Chapters {
			t.Fatalf("%s has %d chapters, want %d", plan.ID, len(seen), plan.Chapters)
		}
	}
}

func TestReadingPlanBadInput(t *testing.T) {
	if _, err := ReadingPlanDay("missing", 1); err != ErrNotFound {
		t.Fatalf("unknown plan: %v", err)
	}
	if _, err := ReadingPlanDay("bible-365", 366); err != ErrInvalidRef {
		t.Fatalf("bad day: %v", err)
	}
}
