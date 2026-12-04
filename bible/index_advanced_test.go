package bible

import "testing"

func TestAdvancedSearchRanksPhraseAndNormalizesOldSpelling(t *testing.T) {
	ix := buildIndex([]VerseHit{
		{Book: "john", Verse: Verse{Content: "Kasih setia selamanya", Type: "content"}},
		{Book: "john", Verse: Verse{Content: "Setia dalam kasih", Type: "content"}},
		{Book: "john", Verse: Verse{Content: "Oesaha yang baik", Type: "content"}},
	})
	all := ix.lookupAdvanced("kasih setia", SearchFilter{}, "all", false)
	if len(all) != 2 || all[0].Verse.Content != "Kasih setia selamanya" || all[0].Score <= all[1].Score {
		t.Fatalf("all ranked results: %+v", all)
	}
	phrase := ix.lookupAdvanced("kasih setia", SearchFilter{}, "phrase", false)
	if len(phrase) != 1 || phrase[0].Score < 10 {
		t.Fatalf("phrase results: %+v", phrase)
	}
	old := ix.lookupAdvanced("usaha", SearchFilter{}, "all", true)
	if len(old) != 1 || old[0].Verse.Content != "Oesaha yang baik" {
		t.Fatalf("old spelling: %+v", old)
	}
}
