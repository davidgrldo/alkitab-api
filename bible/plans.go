package bible

// Reading is one assigned chapter in a stateless reading plan.
type Reading struct {
	Book    string `json:"book"`
	Chapter int    `json:"chapter"`
}

type PlanInfo struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Days     int    `json:"days"`
	Scope    string `json:"scope"`
	Chapters int    `json:"chapters"`
}

type PlanDay struct {
	Plan      string    `json:"plan"`
	Day       int       `json:"day"`
	Days      int       `json:"days"`
	Readings  []Reading `json:"readings"`
	Date      string    `json:"date,omitempty"`
	StartDate string    `json:"start_date,omitempty"`
}

var plans = []PlanInfo{
	{ID: "bible-365", Name: "Whole Bible in 365 days", Days: 365, Scope: "all", Chapters: 1189},
	{ID: "bible-90", Name: "Whole Bible in 90 days", Days: 90, Scope: "all", Chapters: 1189},
	{ID: "nt-30", Name: "New Testament in 30 days", Days: 30, Scope: "NT", Chapters: 260},
}

func ReadingPlans() []PlanInfo {
	return append([]PlanInfo(nil), plans...)
}

func ReadingPlanDay(id string, day int) (PlanDay, error) {
	var plan *PlanInfo
	for i := range plans {
		if plans[i].ID == id {
			plan = &plans[i]
			break
		}
	}
	if plan == nil {
		return PlanDay{}, ErrNotFound
	}
	if day < 1 || day > plan.Days {
		return PlanDay{}, ErrInvalidRef
	}
	var chapters []Reading
	for _, book := range CanonicalBooks() {
		if plan.Scope == "NT" && book.Testament != "NT" {
			continue
		}
		for chapter := 1; chapter <= book.Chapters; chapter++ {
			chapters = append(chapters, Reading{Book: book.ID, Chapter: chapter})
		}
	}
	start := (day - 1) * len(chapters) / plan.Days
	end := day * len(chapters) / plan.Days
	return PlanDay{Plan: id, Day: day, Days: plan.Days, Readings: chapters[start:end]}, nil
}
