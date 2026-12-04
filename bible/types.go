// Package bible is the core of alkitab-api: domain types, the Source and
// Corpus contracts, a caching Engine, and a fallback Chain for composing
// sources. Pair it with an adapter such as local (embedded/BYOD JSON) or
// scrape (runtime proxy) — dependencies always point inward.
package bible

import "errors"

type Verse struct {
	Number  int    `json:"verse"`
	Content string `json:"content"`
	Type    string `json:"type"`
	Order   int    `json:"order"`
	To      int    `json:"to,omitempty"`
	Holds   []Ref  `json:"holds,omitempty"`
	AliasOf *Ref   `json:"alias_of,omitempty"`
}

type Chapter struct {
	Translation string  `json:"version"`
	Book        string  `json:"book"`
	Number      int     `json:"chapter"`
	Verses      []Verse `json:"verses"`
	Prev        *Ref    `json:"prev,omitempty"`
	Next        *Ref    `json:"next,omitempty"`
}

// Ref is a book/chapter/verse pointer for prev/next navigation.
type Ref struct {
	Book    string `json:"book"`
	Chapter int    `json:"chapter"`
	Verse   int    `json:"verse"`
}

type Book struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Abbreviation string `json:"abbr"`
	Testament    string `json:"testament"`
	Chapters     int    `json:"chapters"`
}

type Translation struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	Language     string         `json:"language"`
	Edition      string         `json:"edition,omitempty"`
	SourceURL    string         `json:"source_url,omitempty"`
	License      string         `json:"license,omitempty"`
	ReviewStatus string         `json:"review_status,omitempty"`
	ReviewCounts map[string]int `json:"review_counts,omitempty"`
	GeneratedAt  string         `json:"generated_at,omitempty"`
	SourceCommit string         `json:"source_commit,omitempty"`
	Origin       string         `json:"origin,omitempty"`
	Capabilities []string       `json:"capabilities,omitempty"`
}

type BookCoverage struct {
	Book     string `json:"book"`
	Chapters []int  `json:"chapters"`
	Verses   int    `json:"verses"`
}

type Coverage struct {
	Version      string         `json:"version"`
	Known        bool           `json:"known"`
	Origin       string         `json:"origin"`
	Books        []BookCoverage `json:"books,omitempty"`
	ChapterCount int            `json:"chapter_count"`
	VerseCount   int            `json:"verse_count"`
}

// CoverageSource reports chapters actually stored by an adapter.
type CoverageSource interface {
	Coverage(version string) (Coverage, error)
}

// SearchFilter narrows Search. Empty fields mean "any".
type SearchFilter struct {
	Book      string
	Testament string
	WholeWord bool
}

// SampleFilter narrows DailyVerse and RandomVerse to content verses.
type SampleFilter struct {
	Book      string
	Testament string
	Seed      *int64
}

type VerseHit struct {
	Translation string `json:"version"`
	Book        string `json:"book"`
	Chapter     int    `json:"chapter"`
	Verse       Verse  `json:"verse"`
	Snippet     string `json:"snippet,omitempty"`
	Score       int    `json:"score,omitempty"`
}

var (
	ErrNotFound           = errors.New("bible: not found")
	ErrUnsupportedVersion = errors.New("bible: unsupported version")
	ErrUnsupportedFeature = errors.New("bible: feature not supported by active source")
	ErrInvalidRef         = errors.New("bible: invalid reference")
	ErrUpstream           = errors.New("bible: upstream error")
)

// Source is the mandatory contract every adapter implements.
type Source interface {
	Translations() []Translation
	Books(version string) ([]Book, error)
	Chapter(version, book string, chapter int) (*Chapter, error)
}

// Corpus is an optional capability for adapters with a fully loaded in-memory
// corpus. The Engine uses it to power Search, DailyVerse, and RandomVerse.
// Network-only adapters (scrape) do not implement it.
type Corpus interface {
	AllVerses(version string) ([]VerseHit, error)
}
