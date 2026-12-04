package server

import (
	"sync"
	"time"
)

// rateLimiter is a process-wide token bucket; it does not trust forwarded IP headers.
type rateLimiter struct {
	mu       sync.Mutex
	rate     float64
	capacity float64
	tokens   float64
	last     time.Time
}

func newRateLimiter(rps int) *rateLimiter {
	capacity := float64(rps * 2)
	return &rateLimiter{rate: float64(rps), capacity: capacity, tokens: capacity}
}

func (l *rateLimiter) allowAt(now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.last.IsZero() {
		elapsed := now.Sub(l.last).Seconds()
		if elapsed > 0 {
			l.tokens = min(l.capacity, l.tokens+elapsed*l.rate)
		}
	}
	l.last = now
	if l.tokens < 1 {
		return false
	}
	l.tokens--
	return true
}
