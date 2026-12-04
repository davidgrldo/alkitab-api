package local

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/davidgrldo/alkitab-api/bible"
)

func TestLocalLoadsEmbedded(t *testing.T) {
	l, err := New("")
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	trans := l.Translations()
	if len(trans) != 1 || trans[0].ID != "kjv" {
		t.Fatalf("translations = %+v", trans)
	}
}

func TestLocalBooks(t *testing.T) {
	l, _ := New("")
	books, err := l.Books("kjv")
	if err != nil {
		t.Fatalf("Books: %v", err)
	}
	if len(books) != 2 {
		t.Fatalf("want 2 books in sample, got %d", len(books))
	}
	if _, err := l.Books("nope"); !errors.Is(err, bible.ErrUnsupportedVersion) {
		t.Errorf("unknown version want ErrUnsupportedVersion, got %v", err)
	}
}

func TestLocalChapter(t *testing.T) {
	l, _ := New("")
	c, err := l.Chapter("kjv", "3john", 1)
	if err != nil {
		t.Fatalf("Chapter: %v", err)
	}
	if len(c.Verses) != 14 {
		t.Errorf("3john has %d verses, want 14", len(c.Verses))
	}
	if _, err := l.Chapter("kjv", "3john", 9); !errors.Is(err, bible.ErrNotFound) {
		t.Errorf("missing chapter want ErrNotFound, got %v", err)
	}
}

func TestLocalRuntimeDirOverrides(t *testing.T) {
	dir := t.TempDir()
	custom := `{"translation":{"id":"kjv","name":"Custom","language":"en"},"books":[{"id":"phlm","name":"Philemon","testament":"NT","chapters":1,"chapter_data":[{"number":1,"verses":[{"verse":1,"content":"Custom verse","type":"content"}]}]}]}`
	if err := os.WriteFile(filepath.Join(dir, "kjv.json"), []byte(custom), 0o644); err != nil {
		t.Fatal(err)
	}
	l, err := New(dir)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	trans := l.Translations()
	if trans[0].Name != "Custom" {
		t.Errorf("runtime override failed: %+v", trans)
	}
}

func TestRejectMalformedBYOD(t *testing.T) {
	base := `{"translation":{"id":"test","name":"Test","language":"en"},"books":[{"id":"phlm","chapters":1,"chapter_data":[{"number":1,"verses":[{"verse":1,"content":"one","type":"content"}]}]}]}`
	cases := map[string]string{
		"empty id":          strings.Replace(base, `"id":"test"`, `"id":""`, 1),
		"no books":          strings.Replace(base, `"books":[{"id":"phlm","chapters":1,"chapter_data":[{"number":1,"verses":[{"verse":1,"content":"one","type":"content"}]}]}]`, `"books":[]`, 1),
		"missing chapter":   strings.Replace(base, `"chapters":1`, `"chapters":2`, 1),
		"duplicate chapter": strings.Replace(base, `"chapter_data":[{"number":1,"verses":[{"verse":1,"content":"one","type":"content"}]}]`, `"chapter_data":[{"number":1,"verses":[{"verse":1,"content":"one","type":"content"}]},{"number":1,"verses":[{"verse":2,"content":"two","type":"content"}]}]`, 1),
		"duplicate verse":   strings.Replace(base, `{"verse":1,"content":"one","type":"content"}`, `{"verse":1,"content":"one","type":"content"},{"verse":1,"content":"two","type":"content"}`, 1),
		"empty content":     strings.Replace(base, `"content":"one"`, `"content":" "`, 1),
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			l := &Local{data: map[string]*translationData{}}
			if err := l.load([]byte(raw)); err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}

func TestLocalAllVerses(t *testing.T) {
	l, _ := New("")
	all, err := l.AllVerses("kjv")
	if err != nil {
		t.Fatalf("AllVerses: %v", err)
	}
	// 3 John (14) + Philemon (25) = 39
	if len(all) != 39 {
		t.Errorf("want 39 verses in sample corpus, got %d", len(all))
	}
	for _, h := range all {
		if h.Translation != "kjv" {
			t.Errorf("hit translation = %q", h.Translation)
		}
	}
}

func TestLocalCoverage(t *testing.T) {
	l, err := New("")
	if err != nil {
		t.Fatal(err)
	}
	c, err := l.Coverage("kjv")
	if err != nil {
		t.Fatal(err)
	}
	if !c.Known || c.ChapterCount != 2 || c.VerseCount != 39 || len(c.Books) != 2 {
		t.Fatalf("coverage: %+v", c)
	}
}

func TestInstalledOWB(t *testing.T) {
	dir := os.Getenv("ALKITAB_OWB_CHECK_DIR")
	if dir == "" {
		t.Skip("set ALKITAB_OWB_CHECK_DIR to check a downloaded OWB corpus")
	}
	l, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, version := range []string{"owb-id-l", "owb-id-b", "owb-id-r"} {
		c, err := l.Coverage(version)
		if err != nil {
			t.Fatal(err)
		}
		if len(c.Books) != 66 || c.ChapterCount != 1189 || c.VerseCount < 30000 {
			t.Fatalf("incomplete OWB corpus %s: %+v", version, c)
		}
	}
}

func TestBridgedVersesAreAddressableWithoutDuplicateSearchHits(t *testing.T) {
	dir := t.TempDir()
	data := `{"translation":{"id":"bridge","name":"Bridge","language":"en"},"books":[{"id":"phlm","chapters":1,"chapter_data":[{"number":1,"verses":[{"verse":1,"to":2,"type":"content","content":"shared text"},{"verse":3,"type":"content","content":"shared text","alias_of":{"book":"phlm","chapter":1,"verse":1}},{"verse":4,"type":"content","content":"different text"}]}]}]}`
	if err := os.WriteFile(filepath.Join(dir, "bridge.json"), []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
	l, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	c, err := l.Chapter("bridge", "phlm", 1)
	if err != nil {
		t.Fatal(err)
	}
	selected := bible.FilterVerses(c.Verses, bible.VerseSpec{From: 2, To: 2})
	if len(selected) != 1 || selected[0].Number != 1 || selected[0].To != 2 {
		t.Fatalf("bridge selection: %+v", selected)
	}
	coverage, err := l.Coverage("bridge")
	if err != nil {
		t.Fatal(err)
	}
	if coverage.VerseCount != 4 {
		t.Fatalf("addressable verses = %d", coverage.VerseCount)
	}
	hits, err := bible.New(l).Search("bridge", "shared text")
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 1 {
		t.Fatalf("duplicate search hits: %+v", hits)
	}
}
