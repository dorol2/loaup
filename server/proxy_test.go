package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const site = "https://dorol2.github.io"

type fixture struct {
	t     *testing.T
	proxy *Proxy
	calls atomic.Int32
	mu    sync.Mutex
	now   time.Time
	reply http.HandlerFunc
	key   func(*http.Request) string // 이 요청에 붙어야 하는 키
}

func setup(t *testing.T) *fixture {
	f := &fixture{t: t, now: time.Unix(1_800_000_000, 0)}
	f.key = func(*http.Request) string { return "secret" }
	f.reply = func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, `{"path":"`+r.URL.Path+`"}`) }
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls.Add(1)
		if want := "bearer " + f.key(r); r.Header.Get("Authorization") != want {
			t.Errorf("키가 붙지 않았다: %q", r.Header.Get("Authorization"))
		}
		f.reply(w, r)
	}))
	t.Cleanup(up.Close)
	f.proxy = NewProxy(Config{Upstream: up.URL, Key: "secret", Origins: []string{site + "/"}, Now: func() time.Time {
		f.mu.Lock()
		defer f.mu.Unlock()
		return f.now
	}})
	return f
}

func (f *fixture) advance(d time.Duration) { f.mu.Lock(); f.now = f.now.Add(d); f.mu.Unlock() }

func (f *fixture) do(method, path, body string, edit ...func(*http.Request)) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Origin", site)
	for _, e := range edit {
		e(r)
	}
	w := httptest.NewRecorder()
	f.proxy.ServeHTTP(w, r)
	return w
}

func from(ip string) func(*http.Request) {
	return func(r *http.Request) { r.Header.Set("X-Forwarded-For", "9.9.9.9, "+ip) }
}

const hero = "/armories/characters/%ED%99%8D%EC%B0%A8/profiles"

func TestCharacterIsCached(t *testing.T) {
	f := setup(t)
	w := f.do("GET", hero, "")
	if w.Code != 200 || w.Body.String() != `{"path":"/armories/characters/홍차/profiles"}` || w.Header().Get("Access-Control-Allow-Origin") != site {
		t.Fatal(w.Code, w.Body.String(), w.Header())
	}
	f.do("GET", hero, "")
	if n := f.calls.Load(); n != 1 {
		t.Fatalf("캐시가 있는데 %d번 불렀다", n)
	}
	f.advance(characterTTL)
	f.do("GET", hero, "")
	if n := f.calls.Load(); n != 2 {
		t.Fatalf("만료 뒤 호출 수 %d", n)
	}
}

func TestSameRequestsShareOneCall(t *testing.T) {
	f := setup(t)
	gate := make(chan struct{})
	f.reply = func(w http.ResponseWriter, _ *http.Request) { <-gate; io.WriteString(w, `[]`) }
	var wg sync.WaitGroup
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if w := f.do("GET", hero, ""); w.Code != 200 {
				t.Error(w.Code)
			}
		}()
	}
	time.Sleep(50 * time.Millisecond)
	close(gate)
	wg.Wait()
	if n := f.calls.Load(); n != 1 {
		t.Fatalf("동시 요청이 %d번 나갔다", n)
	}
}

func TestOnlyAllowedRequestsPass(t *testing.T) {
	f := setup(t)
	other := func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }
	none := func(r *http.Request) { r.Header.Del("Origin") }
	good := `{"Sort":"GRADE","CategoryCode":5,"ItemName":"광휘","PageNo":1,"SortCondition":"DESC"}`
	for _, c := range []struct {
		method, path, body string
		edit               func(*http.Request)
		want               int
	}{
		{"GET", hero, "", other, 403},
		{"GET", hero, "", none, 403},
		{"GET", "/guilds/rankings", "", nil, 404},
		{"GET", "/armories/characters/a/avatars", "", nil, 404},
		{"GET", "/armories/characters/..%2F..%2Fnews/profiles", "", nil, 404},
		{"GET", "/characters/" + strings.Repeat("a", 21) + "/siblings", "", nil, 404},
		{"POST", "/markets/items", `{"Sort":"X"}`, nil, 400},
		{"GET", "/markets/items/abc", "", nil, 404},
		{"GET", "/markets/items/-1", "", nil, 404},
		{"GET", "/markets/items/1%2F..%2F2", "", nil, 404},
		{"POST", "/markets/items", strings.Replace(good, `:1,`, `:101,`, 1), nil, 400},
		{"DELETE", hero, "", nil, 405},
	} {
		edit := c.edit
		if edit == nil {
			edit = func(*http.Request) {}
		}
		if w := f.do(c.method, c.path, c.body, edit); w.Code != c.want {
			t.Errorf("%s %s: %d, 기대 %d", c.method, c.path, w.Code, c.want)
		}
	}
	if n := f.calls.Load(); n != 0 {
		t.Fatalf("막아야 할 요청이 %d번 나갔다", n)
	}
	var sent string
	f.reply = func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		sent = string(b)
		io.WriteString(w, `{}`)
	}
	if w := f.do("POST", "/markets/items", strings.Replace(good, "{", `{"Extra":1,`, 1)); w.Code != 200 || sent != good {
		t.Fatal(w.Code, sent)
	}
	if w := f.do("GET", "/markets/items/66102003", ""); w.Code != 200 {
		t.Fatal("물건 설명", w.Code)
	}
	if w := f.do("OPTIONS", "/markets/items", ""); w.Code != 204 || w.Header().Get("Access-Control-Allow-Headers") == "" {
		t.Fatal("사전 요청 실패", w.Code)
	}
}

func TestLimits(t *testing.T) {
	f := setup(t)
	path := func(i int) string {
		return "/characters/a" + strings.Repeat("b", i%10) + string(rune('A'+i/10)) + "/siblings"
	}
	for i := range visitorPerMinute {
		if w := f.do("GET", path(i), "", from("1.1.1.1")); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
	if w := f.do("GET", path(100), "", from("1.1.1.1")); w.Code != 429 || w.Header().Get("Retry-After") != "60" {
		t.Fatal("방문자 한도", w.Code, w.Header())
	}
	if w := f.do("GET", path(0), "", from("1.1.1.1")); w.Code != 200 {
		t.Fatal("캐시에 있는 값은 한도와 상관없이 줘야 한다", w.Code)
	}
	for i := visitorPerMinute; i < upstreamPerMinute; i++ {
		if w := f.do("GET", path(i), "", from("2.2.2.2")); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
	if w := f.do("GET", path(101), "", from("3.3.3.3")); w.Code != 429 {
		t.Fatal("전체 한도", w.Code)
	}
	if n := f.calls.Load(); n != upstreamPerMinute {
		t.Fatal(n)
	}
	f.advance(time.Minute)
	if w := f.do("GET", path(101), "", from("3.3.3.3")); w.Code != 200 {
		t.Fatal("1분 뒤에도 막혔다", w.Code)
	}
}

func TestUpstreamErrors(t *testing.T) {
	f := setup(t)
	status := 200
	f.reply = func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status); io.WriteString(w, `null`) }
	f.do("GET", hero, "")
	f.advance(characterTTL)
	status = 503
	if w := f.do("GET", hero, ""); w.Code != 200 || w.Body.String() != "null" || w.Header().Get("Warning") == "" {
		t.Fatal("점검 중에는 예전 값을 줘야 한다", w.Code)
	}
	for in, want := range map[int]int{401: 502, 403: 502, 404: 404, 500: 502, 503: 503} {
		status = in
		if w := f.do("GET", "/markets/options", ""); w.Code != want {
			t.Errorf("%d → %d, 기대 %d", in, w.Code, want)
		}
	}
	status = 429
	before := f.calls.Load()
	if w := f.do("GET", "/markets/options", ""); w.Code != 429 || w.Header().Get("Retry-After") != "20" {
		t.Fatal(w.Code, w.Header())
	}
	f.do("GET", "/characters/a/siblings", "")
	if n := f.calls.Load() - before; n != 1 {
		t.Fatalf("한도를 넘었다는데도 %d번 불렀다", n)
	}
}

func TestCacheStaysSmall(t *testing.T) {
	c := NewCache(10, time.Now)
	load := func(n int) func() (Entry, error) {
		return func() (Entry, error) { return Entry{Body: make([]byte, n), Expires: time.Now().Add(time.Hour)}, nil }
	}
	for _, k := range []string{"a", "b", "a", "c"} {
		c.Get(t.Context(), k, load(4))
	}
	c.Get(t.Context(), "big", load(11))
	if _, ok := c.items["b"]; ok || len(c.items) != 2 || c.bytes != 8 {
		t.Fatal("가장 오래 안 쓴 것을 지워야 한다", len(c.items), c.bytes)
	}
}
