package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/davidgrldo/alkitab-api/bible"
	"github.com/davidgrldo/alkitab-api/local"
)

func TestRateLimiterAndMetrics(t *testing.T) {
	limiter := newRateLimiter(2)
	now := time.Now()
	for i := 0; i < 4; i++ {
		if !limiter.allowAt(now) {
			t.Fatalf("burst rejected at %d", i)
		}
	}
	if limiter.allowAt(now) {
		t.Fatal("limit allowed exhausted bucket")
	}
	if !limiter.allowAt(now.Add(500 * time.Millisecond)) {
		t.Fatal("bucket did not refill")
	}

	s := newServer(t)
	s.SetRateLimit(1)
	h := s.Handler()
	for i := 0; i < 2; i++ {
		getJSON(t, h, "/v1/translations", http.StatusOK)
	}
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/v1/translations", nil))
	if rr.Code != http.StatusTooManyRequests || rr.Header().Get("Retry-After") != "1" {
		t.Fatalf("rate limit response: %d %q", rr.Code, rr.Header().Get("Retry-After"))
	}
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if rr.Code != http.StatusOK || !strings.Contains(rr.Body.String(), "alkitab_http_requests_total 3") || !strings.Contains(rr.Body.String(), "alkitab_http_rate_limited_total 1") {
		t.Fatalf("metrics: %d %s", rr.Code, rr.Body.String())
	}
	getJSON(t, h, "/readyz", http.StatusOK)
}

func TestConcurrentSearchRequests(t *testing.T) {
	h := newServer(t).Handler()
	var group sync.WaitGroup
	failures := make(chan int, 100)
	for i := 0; i < 100; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			rr := httptest.NewRecorder()
			h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/v1/search?version=kjv&q=love", nil))
			if rr.Code != http.StatusOK {
				failures <- rr.Code
			}
		}()
	}
	group.Wait()
	close(failures)
	for code := range failures {
		t.Fatalf("concurrent search returned %d", code)
	}
}

func BenchmarkSearch(b *testing.B) {
	loc, err := local.New("")
	if err != nil {
		b.Fatal(err)
	}
	h := New(bible.New(loc)).Handler()
	b.ReportAllocs()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			rr := httptest.NewRecorder()
			h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/v1/search?version=kjv&q=love", nil))
			if rr.Code != http.StatusOK {
				b.Fatalf("search returned %d", rr.Code)
			}
		}
	})
}
