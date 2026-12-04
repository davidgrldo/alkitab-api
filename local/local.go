// Package local is a bible.Source backed by JSON files: a small embedded
// public-domain sample (KJV: 3 John, Philemon) plus any translations dropped
// into a data directory (BYOD). It implements bible.Corpus, so it powers
// search, daily, and random.
package local

import (
	"embed"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/davidgrldo/alkitab-api/bible"
)

//go:embed data/*.json
var embedded embed.FS

type fileData struct {
	Translation bible.Translation `json:"translation"`
	Books       []struct {
		bible.Book
		ChapterData []struct {
			Number int           `json:"number"`
			Verses []bible.Verse `json:"verses"`
		} `json:"chapter_data"`
	} `json:"books"`
}

type translationData struct {
	Translation bible.Translation
	Books       []bible.Book
	// Chapters holds *Chapter values that are treated as immutable after store;
	// callers must not mutate them. Key: book:chapter.
	Chapters map[string]*bible.Chapter
}

// Local is a bible.Source backed by JSON files (embedded + optional data dir).
type Local struct {
	data map[string]*translationData
}

var translationID = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]*$`)

func New(dataDir string) (*Local, error) {
	l := &Local{data: map[string]*translationData{}}

	// embedded defaults
	entries, err := embedded.ReadDir("data")
	if err != nil {
		return nil, fmt.Errorf("local: read embed: %w", err)
	}
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
			continue
		}
		b, err := embedded.ReadFile(filepath.Join("data", e.Name()))
		if err != nil {
			return nil, err
		}
		if err := l.load(b); err != nil {
			return nil, fmt.Errorf("local: parse %s: %w", e.Name(), err)
		}
	}

	// runtime overrides
	if dataDir != "" {
		des, err := os.ReadDir(dataDir)
		if err != nil {
			return nil, fmt.Errorf("local: read data dir %q: %w", dataDir, err)
		}
		for _, e := range des {
			if e.IsDir() || filepath.Ext(e.Name()) != ".json" {
				continue
			}
			b, err := os.ReadFile(filepath.Join(dataDir, e.Name()))
			if err != nil {
				return nil, err
			}
			if err := l.load(b); err != nil {
				return nil, fmt.Errorf("local: parse %s: %w", e.Name(), err)
			}
		}
	}
	return l, nil
}

func (l *Local) load(raw []byte) error {
	var fd fileData
	if err := json.Unmarshal(raw, &fd); err != nil {
		return err
	}
	if err := validateFile(&fd); err != nil {
		return err
	}
	td := &translationData{
		Translation: fd.Translation,
		Chapters:    map[string]*bible.Chapter{},
	}
	for _, bk := range fd.Books {
		b := bk.Book
		td.Books = append(td.Books, b)
		for _, ch := range bk.ChapterData {
			td.Chapters[fmt.Sprintf("%s:%d", b.ID, ch.Number)] = &bible.Chapter{
				Translation: fd.Translation.ID,
				Book:        b.ID,
				Number:      ch.Number,
				Verses:      ch.Verses,
			}
		}
	}
	l.data[fd.Translation.ID] = td // later load with same id overrides earlier
	return nil
}

// validateFile rejects malformed corpora before they can overwrite a working
// translation. A translation may contain a subset of books, but each listed
// book must contain all chapters it declares.
func validateFile(fd *fileData) error {
	t := fd.Translation
	if !translationID.MatchString(t.ID) || strings.TrimSpace(t.Name) == "" || strings.TrimSpace(t.Language) == "" {
		return fmt.Errorf("invalid translation metadata")
	}
	if len(fd.Books) == 0 {
		return fmt.Errorf("translation %s has no books", t.ID)
	}
	seenBooks := map[string]bool{}
	for _, b := range fd.Books {
		id := b.ID
		resolved, err := bible.ResolveBookID(id)
		if err != nil || resolved != id || seenBooks[id] {
			return fmt.Errorf("invalid or duplicate book %q", id)
		}
		seenBooks[id] = true
		if b.Chapters < 1 || len(b.ChapterData) != b.Chapters {
			return fmt.Errorf("book %s: declared %d chapters, got %d", id, b.Chapters, len(b.ChapterData))
		}
		seenChapters := map[int]bool{}
		for _, ch := range b.ChapterData {
			if ch.Number < 1 || ch.Number > b.Chapters || seenChapters[ch.Number] {
				return fmt.Errorf("book %s: invalid or duplicate chapter %d", id, ch.Number)
			}
			seenChapters[ch.Number] = true
			if len(ch.Verses) == 0 {
				return fmt.Errorf("book %s chapter %d: no verses", id, ch.Number)
			}
			seenVerses := map[int]bool{}
			for _, v := range ch.Verses {
				if v.Number < 1 || strings.TrimSpace(v.Content) == "" {
					return fmt.Errorf("book %s chapter %d: invalid verse %d", id, ch.Number, v.Number)
				}
				if v.Type != "" && v.Type != "content" && v.Type != "title" && v.Type != "note" {
					return fmt.Errorf("book %s chapter %d: invalid verse type %q", id, ch.Number, v.Type)
				}
				if v.To != 0 && (v.To < v.Number || v.To-v.Number > 20) {
					return fmt.Errorf("book %s chapter %d: invalid verse bridge %d-%d", id, ch.Number, v.Number, v.To)
				}
				if v.AliasOf != nil && (v.AliasOf.Book == "" || v.AliasOf.Chapter < 1 || v.AliasOf.Verse < 1) {
					return fmt.Errorf("book %s chapter %d: invalid alias at verse %d", id, ch.Number, v.Number)
				}
				if v.Type == "" || v.Type == "content" {
					last := v.Number
					if v.To > last {
						last = v.To
					}
					for n := v.Number; n <= last; n++ {
						if seenVerses[n] {
							return fmt.Errorf("book %s chapter %d: duplicate content verse %d", id, ch.Number, n)
						}
						seenVerses[n] = true
					}
				}
			}
		}
	}
	return nil
}

func (l *Local) Translations() []bible.Translation {
	out := make([]bible.Translation, 0, len(l.data))
	for _, td := range l.data {
		out = append(out, td.Translation)
	}
	return out
}

func (l *Local) Books(version string) ([]bible.Book, error) {
	td, ok := l.data[version]
	if !ok {
		return nil, bible.ErrUnsupportedVersion
	}
	return td.Books, nil
}

func (l *Local) Chapter(version, book string, chapter int) (*bible.Chapter, error) {
	td, ok := l.data[version]
	if !ok {
		return nil, bible.ErrUnsupportedVersion
	}
	c, ok := td.Chapters[fmt.Sprintf("%s:%d", book, chapter)]
	if !ok {
		return nil, bible.ErrNotFound
	}
	return c, nil
}

// AllVerses flattens a translation's corpus into VerseHit order.
// Books are emitted in the order they appear in the JSON; within a chapter,
// verses are emitted in stored order.
func (l *Local) AllVerses(version string) ([]bible.VerseHit, error) {
	td, ok := l.data[version]
	if !ok {
		return nil, bible.ErrUnsupportedVersion
	}
	var out []bible.VerseHit
	for _, b := range td.Books {
		for ch := 1; ch <= b.Chapters; ch++ {
			c, ok := td.Chapters[fmt.Sprintf("%s:%d", b.ID, ch)]
			if !ok {
				continue
			}
			for _, v := range c.Verses {
				if v.AliasOf != nil {
					continue
				}
				out = append(out, bible.VerseHit{
					Translation: version, Book: b.ID, Chapter: ch, Verse: v,
				})
			}
		}
	}
	return out, nil
}

func (l *Local) Coverage(version string) (bible.Coverage, error) {
	td, ok := l.data[version]
	if !ok {
		return bible.Coverage{}, bible.ErrUnsupportedVersion
	}
	out := bible.Coverage{Version: version, Known: true, Origin: "local", Books: make([]bible.BookCoverage, 0, len(td.Books))}
	for _, b := range td.Books {
		entry := bible.BookCoverage{Book: b.ID}
		for ch := 1; ch <= b.Chapters; ch++ {
			c, ok := td.Chapters[fmt.Sprintf("%s:%d", b.ID, ch)]
			if !ok {
				continue
			}
			entry.Chapters = append(entry.Chapters, ch)
			out.ChapterCount++
			for _, v := range c.Verses {
				if v.Type == "" || v.Type == "content" {
					count := 1
					if v.To > v.Number {
						count = v.To - v.Number + 1
					}
					entry.Verses += count
					out.VerseCount += count
				}
			}
		}
		out.Books = append(out.Books, entry)
	}
	return out, nil
}
