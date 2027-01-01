package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	upstreamPerMinute = 90 // 공식 한도 100회에서 여유를 둔다
	visitorPerMinute  = 60
	cacheBytes        = 64 << 20
	maxResponse       = 8 << 20
	maxRequest        = 4 << 10
	marketPages       = 100 // 한 쪽에 10개라 분류마다 1,000개까지
)

// 자료 종류별로 다시 쓰는 시간
const (
	characterTTL = 3 * time.Minute
	rosterTTL    = 30 * time.Minute
	marketTTL    = 10 * time.Minute
	optionsTTL   = 24 * time.Hour
	tooltipTTL   = 24 * time.Hour
)

var (
	errAborted   = errors.New("불러오기가 중단됐습니다")
	characterRe  = regexp.MustCompile(`^[0-9A-Za-z가-힣]+$`)
	armoryParts  = []string{"equipment", "profiles", "engravings", "combat-skills", "arkgrid"}
	marketSorts  = []string{"GRADE", "YDAY_AVG_PRICE", "RECENT_PRICE", "CURRENT_MIN_PRICE"}
	marketOrders = []string{"ASC", "DESC"}
)

type Config struct {
	Upstream string
	Key      string
	Origins  []string
	Client   *http.Client
	Now      func() time.Time
	// 둘 다 있어야 시세를 모은다. 없으면 중계만 한다
	Store        Store
	CollectToken string
	CollectKey   string // 시세 수집에만 쓰는 API 키. 비어 있으면 Key를 한도까지 함께 쓴다
}

// account는 API 키 하나와 그 키의 1분 한도다.
type account struct {
	key    string
	budget *Window
}

type Proxy struct {
	cfg      Config
	mux      *http.ServeMux
	cache    *Cache
	visitor  account
	visitors *Visitors
	prices   *Collector
}

// httpError는 방문자에게 그대로 돌려줄 상태 코드다.
type httpError struct {
	status int
	wait   time.Duration
}

func (e *httpError) Error() string { return fmt.Sprintf("HTTP %d", e.status) }

func NewProxy(cfg Config) *Proxy {
	if cfg.Client == nil {
		cfg.Client = &http.Client{Timeout: 10 * time.Second}
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	for i, o := range cfg.Origins {
		cfg.Origins[i] = strings.TrimSuffix(strings.TrimSpace(o), "/")
	}
	p := &Proxy{
		cfg: cfg, mux: http.NewServeMux(), cache: NewCache(cacheBytes, cfg.Now),
		visitor: account{cfg.Key, NewWindow(upstreamPerMinute, cfg.Now)}, visitors: NewVisitors(visitorPerMinute, cfg.Now),
	}
	// 사이트가 쓰는 주소만 연다. 나머지는 404
	p.mux.HandleFunc("GET /armories/characters/{name}/{part}", p.armory)
	p.mux.HandleFunc("GET /characters/{name}/siblings", p.siblings)
	p.mux.HandleFunc("GET /markets/options", p.marketOptions)
	p.mux.HandleFunc("POST /markets/items", p.marketItems)
	p.mux.HandleFunc("GET /markets/items/{id}", p.marketItem)
	if cfg.Store != nil && cfg.CollectToken != "" {
		collector := p.visitor
		if cfg.CollectKey != "" && cfg.CollectKey != cfg.Key {
			collector = account{cfg.CollectKey, NewWindow(upstreamPerMinute, cfg.Now)}
		}
		p.prices = &Collector{store: cfg.Store, now: cfg.Now, call: func(ctx context.Context, path string, body []byte) ([]byte, error) {
			return p.callUpstream(ctx, collector, path, body)
		}}
		p.mux.HandleFunc("GET /prices", p.priceList)
		p.mux.HandleFunc("GET /prices/{name}", p.priceHistory)
	}
	return p
}

func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/health" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.URL.Path == "/collect" { // 브라우저가 아니라 Cloud Scheduler가 부른다
		p.collect(w, r)
		return
	}
	h := w.Header()
	h.Set("Vary", "Origin")
	h.Set("X-Content-Type-Options", "nosniff")
	origin := r.Header.Get("Origin")
	if !slices.Contains(p.cfg.Origins, origin) {
		http.Error(w, "허용되지 않은 주소입니다.", http.StatusForbidden)
		return
	}
	h.Set("Access-Control-Allow-Origin", origin)
	h.Set("Access-Control-Expose-Headers", "Retry-After")
	if r.Method == http.MethodOptions {
		h.Set("Access-Control-Allow-Methods", "GET, POST")
		h.Set("Access-Control-Allow-Headers", "Content-Type")
		h.Set("Access-Control-Max-Age", "86400")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	p.mux.ServeHTTP(w, r)
}

func characterName(r *http.Request) (string, bool) {
	name := r.PathValue("name")
	return url.PathEscape(name), utf8.RuneCountInString(name) <= 20 && characterRe.MatchString(name)
}

func (p *Proxy) armory(w http.ResponseWriter, r *http.Request) {
	name, ok := characterName(r)
	part := r.PathValue("part")
	if !ok || !slices.Contains(armoryParts, part) {
		http.NotFound(w, r)
		return
	}
	p.serve(w, r, "/armories/characters/"+name+"/"+part, nil, characterTTL)
}

func (p *Proxy) siblings(w http.ResponseWriter, r *http.Request) {
	name, ok := characterName(r)
	if !ok {
		http.NotFound(w, r)
		return
	}
	p.serve(w, r, "/characters/"+name+"/siblings", nil, rosterTTL)
}

func (p *Proxy) marketOptions(w http.ResponseWriter, r *http.Request) {
	p.serve(w, r, "/markets/options", nil, optionsTTL)
}

// marketItem은 물건 설명을 준다. 함께 오는 일별 시세는 하루 늦을 수 있어 사이트에서 쓰지 않는다.
func (p *Proxy) marketItem(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		http.NotFound(w, r)
		return
	}
	p.serve(w, r, fmt.Sprintf("/markets/items/%d", id), nil, tooltipTTL)
}

type marketQuery struct {
	Sort          string
	CategoryCode  int
	ItemName      string
	PageNo        int
	SortCondition string
}

func (p *Proxy) marketItems(w http.ResponseWriter, r *http.Request) {
	var q marketQuery
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRequest)).Decode(&q)
	if err != nil || !slices.Contains(marketSorts, q.Sort) || !slices.Contains(marketOrders, q.SortCondition) ||
		q.CategoryCode <= 0 || q.PageNo < 1 || q.PageNo > marketPages || utf8.RuneCountInString(q.ItemName) > 30 {
		http.Error(w, "잘못된 요청입니다.", http.StatusBadRequest)
		return
	}
	body, _ := json.Marshal(q) // 정해진 항목만 다시 써서 보낸다. 캐시 키로도 쓴다
	p.respond(w, r, "/markets/items "+string(body), marketTTL, func(ctx context.Context) ([]byte, error) {
		raw, err := p.callUpstream(ctx, p.visitor, "/markets/items", body)
		if err == nil && p.prices != nil {
			p.prices.Note(raw)
		}
		return raw, err
	})
}

func (p *Proxy) serve(w http.ResponseWriter, r *http.Request, path string, body []byte, ttl time.Duration) {
	p.respond(w, r, path+" "+string(body), ttl, func(ctx context.Context) ([]byte, error) { return p.callUpstream(ctx, p.visitor, path, body) })
}

// callUpstream은 그 키의 한도를 지키며 공식 API를 부른다.
func (p *Proxy) callUpstream(ctx context.Context, a account, path string, body []byte) ([]byte, error) {
	if wait := a.budget.Take(); wait > 0 {
		return nil, &httpError{http.StatusTooManyRequests, wait}
	}
	return p.fetch(ctx, a, path, body)
}

// respond는 캐시에 있으면 그 값을, 없으면 load로 불러온 JSON을 준다.
func (p *Proxy) respond(w http.ResponseWriter, r *http.Request, key string, ttl time.Duration, load func(context.Context) ([]byte, error)) {
	ip := clientIP(r)
	// 먼저 끊은 방문자 때문에 같이 기다리던 사람까지 실패하지 않도록 요청 취소와 떼어 놓는다
	ctx := context.WithoutCancel(r.Context())
	entry, stale, err := p.cache.Get(r.Context(), key, func() (Entry, error) {
		if wait := p.visitors.Take(ip); wait > 0 {
			return Entry{}, &httpError{http.StatusTooManyRequests, wait}
		}
		raw, err := load(ctx)
		if err != nil {
			return Entry{}, err
		}
		var out bytes.Buffer
		zw := gzip.NewWriter(&out)
		zw.Write(raw)
		if err := zw.Close(); err != nil {
			return Entry{}, err
		}
		return Entry{Body: out.Bytes(), Expires: p.cfg.Now().Add(ttl)}, nil
	})
	if err != nil {
		p.fail(w, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store") // 다시 불러오기는 서버 캐시가 정한다
	h.Add("Vary", "Accept-Encoding")
	if stale {
		h.Set("Warning", `110 - "stale"`)
	}
	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		w.Write(entry.Body)
		return
	}
	zr, err := gzip.NewReader(bytes.NewReader(entry.Body))
	if err != nil {
		p.fail(w, err)
		return
	}
	io.Copy(w, zr)
}

func (p *Proxy) fail(w http.ResponseWriter, err error) {
	var he *httpError
	if !errors.As(err, &he) {
		he = &httpError{status: http.StatusBadGateway}
	}
	if he.wait > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(he.wait.Seconds()))))
	}
	http.Error(w, http.StatusText(he.status), he.status)
}

// fetch는 공식 API를 한 번 부르고 JSON 응답을 준다.
func (p *Proxy) fetch(ctx context.Context, a account, path string, body []byte) ([]byte, error) {
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, p.cfg.Upstream+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "bearer "+a.key)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := p.cfg.Client.Do(req)
	if err != nil {
		slog.Error("공식 API에 연결하지 못했습니다", "error", err)
		return nil, &httpError{status: http.StatusBadGateway}
	}
	defer res.Body.Close()
	if res.Header.Get("X-RateLimit-Remaining") == "0" || res.StatusCode == http.StatusTooManyRequests {
		a.budget.PauseUntil(resetTime(res.Header, p.cfg.Now()))
	}

	switch res.StatusCode {
	case http.StatusOK:
	case http.StatusTooManyRequests:
		return nil, &httpError{http.StatusTooManyRequests, resetTime(res.Header, p.cfg.Now()).Sub(p.cfg.Now())}
	case http.StatusUnauthorized, http.StatusForbidden:
		// 서버 키 문제다. 방문자가 자기 키가 틀렸다고 오해하지 않게 502로 바꾼다
		slog.Error("API 키가 거부됐습니다", "status", res.StatusCode)
		return nil, &httpError{status: http.StatusBadGateway}
	case http.StatusNotFound, http.StatusServiceUnavailable:
		return nil, &httpError{status: res.StatusCode}
	default:
		slog.Warn("공식 API 오류", "status", res.StatusCode)
		return nil, &httpError{status: http.StatusBadGateway}
	}

	raw, err := io.ReadAll(io.LimitReader(res.Body, maxResponse+1))
	if err != nil || len(raw) > maxResponse || !json.Valid(raw) {
		slog.Error("응답을 읽지 못했습니다", "bytes", len(raw), "error", err)
		return nil, &httpError{status: http.StatusBadGateway}
	}
	return raw, nil
}

func resetTime(h http.Header, now time.Time) time.Time {
	if sec, err := strconv.ParseInt(h.Get("X-RateLimit-Reset"), 10, 64); err == nil && time.Unix(sec, 0).After(now) {
		return time.Unix(sec, 0)
	}
	return now.Add(20 * time.Second)
}

// clientIP는 Cloud Run이 X-Forwarded-For 맨 뒤에 붙인 주소를 쓴다. 앞쪽 값은 방문자가 꾸밀 수 있다.
func clientIP(r *http.Request) string {
	list := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
	if ip := strings.TrimSpace(list[len(list)-1]); ip != "" {
		return ip
	}
	return r.RemoteAddr
}
