package main

import (
	"sync"
	"time"
)

// Window는 최근 1분 동안의 횟수를 센다.
type Window struct {
	mu    sync.Mutex
	limit int
	hits  []time.Time
	pause time.Time // 공식 API가 알려 준 시각까지 멈춘다
	now   func() time.Time
}

func NewWindow(limit int, now func() time.Time) *Window { return &Window{limit: limit, now: now} }

// Take는 한 번 쓸 수 있으면 0을, 아니면 기다려야 할 시간을 준다.
func (w *Window) Take() time.Duration {
	w.mu.Lock()
	defer w.mu.Unlock()
	now := w.now()
	if wait := w.pause.Sub(now); wait > 0 {
		return wait
	}
	w.drop(now)
	if len(w.hits) >= w.limit {
		return w.hits[0].Add(time.Minute).Sub(now)
	}
	w.hits = append(w.hits, now)
	return 0
}

// PauseUntil은 한도를 다 썼다는 응답을 받았을 때 부른다. 잘못된 값에 오래 묶이지 않게 최대 1분으로 자른다.
func (w *Window) PauseUntil(t time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if latest := w.now().Add(time.Minute); t.After(latest) {
		t = latest
	}
	if t.After(w.pause) {
		w.pause = t
	}
}

func (w *Window) drop(now time.Time) {
	i := 0
	for i < len(w.hits) && now.Sub(w.hits[i]) >= time.Minute {
		i++
	}
	w.hits = w.hits[i:]
}

// Visitors는 한 방문자가 한도를 모두 쓰지 못하게 IP별로 따로 센다.
type Visitors struct {
	mu    sync.Mutex
	limit int
	by    map[string]*Window
	sweep time.Time
	now   func() time.Time
}

func NewVisitors(limit int, now func() time.Time) *Visitors {
	return &Visitors{limit: limit, by: map[string]*Window{}, now: now}
}

func (v *Visitors) Take(ip string) time.Duration {
	v.mu.Lock()
	now := v.now()
	if now.Sub(v.sweep) >= time.Minute {
		v.sweep = now
		for k, w := range v.by {
			w.mu.Lock()
			w.drop(now)
			idle := len(w.hits) == 0
			w.mu.Unlock()
			if idle {
				delete(v.by, k)
			}
		}
	}
	w, ok := v.by[ip]
	if !ok {
		w = NewWindow(v.limit, v.now)
		v.by[ip] = w
	}
	v.mu.Unlock()
	return w.Take()
}
