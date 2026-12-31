package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

/*
시세 기록. Cloud Scheduler가 10분마다 /collect를 부른다.

	market_items/tracked            10분마다 모으는 물건 목록(JSON)
	market_items/searched           방문자가 검색해서 기록이 남은 물건 목록(JSON)
	market_prices/{이름}_{날짜}     그날의 10분 단위 최저가 min.t0930, 최근 거래가 recent.t0930
	market_daily/{이름}_{연도}      날짜별 평균 거래가 avg.d0131

방문자가 거래소를 검색하면 그 결과도 메모리에 모아 뒀다가 다음 수집 때 함께 저장한다.
응답이 느려지지 않고, 하루에 쓰는 양도 정해 둘 수 있다. 서버가 그 전에 꺼지면 사라진다.

물건별·날짜별로 묶어 두어 7일치 그래프를 문서 10개 안쪽으로 읽는다.
*/

const (
	slotEvery   = 10 * time.Minute
	hourlyDays  = 7
	fillPerRun  = 3  // 과거 시세 채우기는 한 번에 몇 개씩만 해서 방문자 몫을 남긴다
	notePerRun  = 30 // 검색 결과는 한 번에 이만큼만 저장한다. 누가 검색을 반복해도 하루 4,320번이다
	maxNotes    = 300
	maxSeen     = 500
	seenDoc     = "market_items/searched"
	maxItems    = 90               // 하루 쓰기가 Firestore 무료 한도(2만 번)를 넘지 않게 막는다
	priceTTL    = 10 * time.Minute // 새 기록이 쌓이는 간격. 한 물건을 읽을 때 문서 10개를 읽는다
	listTTL     = 5 * time.Minute
	itemsDoc    = "market_items/tracked"
	pageSize    = 10
	collectTime = 25 * time.Second
)

var kst = time.FixedZone("KST", 9*60*60)

// watch는 저장할 물건을 찾는 검색이다. 늘리려면 여기에 더한다.
type watch struct {
	group    string
	category *regexp.Regexp // 거래소 분류 이름
	search   string
	name     *regexp.Regexp // 검색 결과 중 저장할 이름
	floor    float64        // 실제 거래가가 이 골드 이상인 것만 모은다. 한 번 넘으면 그 뒤로 싸져도 계속 모은다
}

var watches = []watch{
	{"마력핵", regexp.MustCompile(`^성장 ?재료`), "마력핵", regexp.MustCompile(`^(장신구|보구) 마력핵$`), 0},
	{"재련 재료", regexp.MustCompile(`^성장 ?재료`), "생명의", regexp.MustCompile(`^생명의 (파괴석|수호석)$`), 0},
	{"재련 재료", regexp.MustCompile(`^성장 ?재료`), "위대한", regexp.MustCompile(`^위대한 (불씨|바늘)$`), 0},
	{"재련 재료", regexp.MustCompile(`^성장 ?재료`), "루멘테르", regexp.MustCompile(`^루멘테르 융화 재료$`), 0},
	{"에스더", regexp.MustCompile(`^성장 ?재료`), "에스더의 기운", regexp.MustCompile(`^에스더의 기운$`), 0},
	{"주문서", regexp.MustCompile(`^주문서`), "마력 주입 주문서", regexp.MustCompile(`^\d등급 \S+ 마력 주입 주문서$`), 0},
	{"보석", regexp.MustCompile(`^보석`), "", regexp.MustCompile(`^\d+레벨 \S+의 보석$`), 0},
	{"각인서", regexp.MustCompile(`각인서`), "", regexp.MustCompile(`^유물 .+ 각인서$`), 5000},
}

// Item은 저장 중인 물건이다. 이름이 곧 식별자다. 거래소는 남은 거래 횟수마다 같은 물건을 따로 보여 주기 때문이다.
type Item struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Group  string `json:"group"`
	Grade  string `json:"grade"`
	Icon   string `json:"icon"`
	Bundle int    `json:"bundle"`
	Filled bool   `json:"filled"` // 과거 일별 시세를 채워 봤는지
}

type quote struct {
	Item
	min, recent, avg float64
	cheap            bool // 새로 모으기에는 싼 물건
}

type Collector struct {
	store Store
	now   func() time.Time
	call  func(ctx context.Context, path string, body []byte) ([]byte, error)

	mu   sync.Mutex
	done time.Time // 마지막으로 끝낸 시각 칸

	noteMu sync.Mutex
	notes  map[string]note // 방문자가 검색한 물건의 마지막 값
	auto   map[string]bool // 10분마다 모으고 있는 물건

	listMu    sync.Mutex
	list      []Item // 기록이 있는 물건 전체
	listUntil time.Time
}

type note struct {
	quote
	slot time.Time
}

type report struct {
	Slot   string `json:"slot"`
	Saved  int    `json:"saved"`
	Filled int    `json:"filled"`
	Noted  int    `json:"noted"` // 방문자가 검색한 물건 중 저장한 수
	Skip   bool   `json:"skip,omitempty"`
}

func slotKey(t time.Time) string { return t.Format("t1504") }
func dayKey(t time.Time) string  { return t.Format("d0102") }
func pricePath(name string, day time.Time) string {
	return "market_prices/" + name + "_" + day.Format("20060102")
}
func dailyPath(name string, year int) string { return fmt.Sprintf("market_daily/%s_%d", name, year) }

// Run은 지금 시각 칸의 시세를 모아 저장한다. 같은 칸을 다시 부르면 아무것도 하지 않는다.
// 일부만 읽었으면 읽은 것은 저장하고 오류를 돌려줘 스케줄러가 다시 부르게 한다.
func (c *Collector) Run(ctx context.Context) (report, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	slot := c.now().In(kst).Truncate(slotEvery)
	r := report{Slot: slot.Format("2006-01-02 15:04")}
	if slot.Equal(c.done) {
		r.Skip = true
		return r, nil
	}
	items, err := c.Items(ctx)
	if err != nil {
		return r, err // 목록을 모르는 채로 저장하면 예전 목록을 지울 수 있다
	}
	quotes, readErr := c.read(ctx)
	if len(quotes) == 0 {
		return r, errors.Join(errors.New("읽은 시세가 없습니다"), readErr)
	}

	docs := map[string]Doc{}
	changed := false
	auto := map[string]bool{}
	for _, q := range quotes {
		i := slices.IndexFunc(items, func(x Item) bool { return x.Name == q.Name })
		if i < 0 {
			if q.cheap {
				continue
			}
			if len(items) >= maxItems {
				slog.Warn("저장할 물건이 너무 많아 건너뜁니다", "name", q.Name)
				continue
			}
			items = append(items, q.Item)
			i, changed = len(items)-1, true
		}
		auto[q.Name] = true
		q.Filled = items[i].Filled
		q.ID = items[i].ID // 남은 거래 횟수마다 ID가 다를 수 있어 처음 것을 쓴다
		if items[i] != q.Item {
			items[i], changed = q.Item, true
		}
		if addSlot(docs, q, slot) {
			r.Saved++
		}
		// 전일 평균은 하루에 한 번만 바뀐다. 쓰기를 아끼려고 매시 정각에만 덮어쓴다
		if q.avg > 0 && slot.Minute() == 0 {
			addDaily(docs, q.Name, slot.AddDate(0, 0, -1), q.avg)
		}
	}
	if readErr == nil {
		for i := range items {
			if items[i].Filled || r.Filled >= fillPerRun {
				continue
			}
			if err := c.fill(ctx, items[i], slot, docs); err != nil {
				slog.Warn("과거 시세를 읽지 못했습니다", "name", items[i].Name, "error", err)
				break
			}
			items[i].Filled, changed = true, true
			r.Filled++
		}
	}
	if changed {
		text, _ := json.Marshal(items)
		docs[itemsDoc] = Doc{Text: string(text)}
	}
	c.noteMu.Lock()
	c.auto = auto
	c.noteMu.Unlock()
	noted, saved, err := c.addNotes(ctx, docs)
	if err != nil {
		slog.Warn("검색 기록은 다음에 저장합니다", "error", err)
	}
	if err := c.store.Merge(ctx, docs); err != nil {
		return r, err
	}
	r.Noted = saved
	c.forget(noted)
	if readErr == nil {
		c.done = slot
	}
	return r, readErr
}

func addSlot(docs map[string]Doc, q quote, slot time.Time) bool {
	num := map[string]map[string]float64{}
	if q.min > 0 {
		num["min"] = map[string]float64{slotKey(slot): q.min}
	}
	if q.recent > 0 {
		num["recent"] = map[string]float64{slotKey(slot): q.recent}
	}
	if len(num) == 0 {
		return false
	}
	docs[pricePath(q.Name, slot)] = Doc{Num: num}
	return true
}

// Note는 방문자가 검색해서 공식 API에서 막 받은 결과를 기억해 둔다. 10분마다 모으는 물건은 이미 기록이 있어 뺀다.
func (c *Collector) Note(raw []byte) {
	var res marketPage
	if json.Unmarshal(raw, &res) != nil {
		return
	}
	slot := c.now().In(kst).Truncate(slotEvery)
	c.noteMu.Lock()
	defer c.noteMu.Unlock()
	if c.notes == nil {
		c.notes = map[string]note{}
	}
	for _, q := range res.quotes("검색") {
		if q.min <= 0 || c.auto[q.Name] {
			continue
		}
		if _, ok := c.notes[q.Name]; ok || len(c.notes) < maxNotes {
			c.notes[q.Name] = note{q, slot}
		}
	}
}

// addNotes는 기억해 둔 검색 결과를 저장할 문서에 더한다. 저장에 성공하면 forget으로 지운다.
func (c *Collector) addNotes(ctx context.Context, docs map[string]Doc) (handled []note, saved int, err error) {
	c.noteMu.Lock()
	var pick []note
	for _, n := range c.notes {
		if len(pick) == notePerRun {
			break
		}
		pick = append(pick, n)
	}
	c.noteMu.Unlock()
	if len(pick) == 0 {
		return nil, 0, nil
	}
	seen, err := c.load(ctx, seenDoc)
	if err != nil {
		return nil, 0, err
	}
	changed := false
	for _, n := range pick {
		if c.auto[n.Name] { // 서버가 막 켜져 아직 모르던 사이에 검색된 물건
			handled = append(handled, n)
			continue
		}
		i := slices.IndexFunc(seen, func(x Item) bool { return x.Name == n.Name })
		if i < 0 && len(seen) < maxSeen {
			seen, changed = append(seen, n.Item), true
			i = len(seen) - 1
		}
		if i >= 0 {
			addSlot(docs, n.quote, n.slot)
			saved++
		}
		handled = append(handled, n) // 목록이 꽉 차 저장하지 못한 것도 잊는다
	}
	if changed {
		text, _ := json.Marshal(seen)
		docs[seenDoc] = Doc{Text: string(text)}
	}
	return handled, saved, nil
}

func (c *Collector) forget(saved []note) {
	c.noteMu.Lock()
	defer c.noteMu.Unlock()
	for _, n := range saved {
		if c.notes[n.Name] == n { // 그사이 새로 검색한 값은 남긴다
			delete(c.notes, n.Name)
		}
	}
}

func addDaily(docs map[string]Doc, name string, day time.Time, avg float64) {
	path := dailyPath(name, day.Year())
	if docs[path].Num == nil {
		docs[path] = Doc{Num: map[string]map[string]float64{"avg": {}}}
	}
	docs[path].Num["avg"][dayKey(day)] = avg
}

// Items는 10분마다 모으는 물건 목록이다.
func (c *Collector) Items(ctx context.Context) ([]Item, error) { return c.load(ctx, itemsDoc) }

// All은 기록이 있는 물건 전체다. 아무 이름이나 물어봐도 저장소를 읽지 않도록 잠시 기억해 둔다.
func (c *Collector) All(ctx context.Context) ([]Item, error) {
	c.listMu.Lock()
	defer c.listMu.Unlock()
	if c.now().Before(c.listUntil) {
		return c.list, nil
	}
	items, err := c.load(ctx, itemsDoc)
	if err != nil {
		return nil, err
	}
	seen, err := c.load(ctx, seenDoc)
	if err != nil {
		return nil, err
	}
	c.list, c.listUntil = append(items, seen...), c.now().Add(listTTL)
	return c.list, nil
}

func (c *Collector) load(ctx context.Context, path string) ([]Item, error) {
	docs, err := c.store.Get(ctx, path)
	if err != nil {
		return nil, err
	}
	items := []Item{}
	if text := docs[path].Text; text != "" {
		err = json.Unmarshal([]byte(text), &items)
	}
	return items, err
}

func (c *Collector) read(ctx context.Context) ([]quote, error) {
	raw, err := c.call(ctx, "/markets/options", nil)
	if err != nil {
		return nil, err
	}
	type category struct {
		Code     int
		CodeName string
	}
	var options struct {
		Categories []struct {
			category
			Subs []category
		}
	}
	if err := json.Unmarshal(raw, &options); err != nil {
		return nil, err
	}
	var all, subs []category
	for _, x := range options.Categories {
		all = append(all, x.category)
		subs = append(subs, x.Subs...)
	}
	all = append(all, subs...) // 큰 분류를 먼저 본다

	var out []quote
	var errs []error
	for _, w := range watches {
		i := slices.IndexFunc(all, func(x category) bool { return w.category.MatchString(x.CodeName) })
		if i < 0 {
			errs = append(errs, fmt.Errorf("거래소 분류를 찾지 못했습니다: %s", w.group))
			continue
		}
		found, err := c.search(ctx, w, all[i].Code)
		out = append(out, found...)
		if err == nil && len(found) == 0 {
			err = errors.New("검색 결과가 없습니다")
		}
		if err != nil {
			errs = append(errs, fmt.Errorf("%s %q: %w", w.group, w.search, err))
			var he *httpError
			if errors.As(err, &he) && (he.status == http.StatusTooManyRequests || he.status == http.StatusServiceUnavailable) {
				break // 한도를 다 썼거나 점검 중이면 더 불러도 같다
			}
		}
	}
	return out, errors.Join(errs...)
}

func (c *Collector) search(ctx context.Context, w watch, code int) ([]quote, error) {
	var out []quote
	for page := 1; page <= 10; page++ {
		body, _ := json.Marshal(marketQuery{Sort: "CURRENT_MIN_PRICE", CategoryCode: code, ItemName: w.search, PageNo: page, SortCondition: "ASC"})
		raw, err := c.call(ctx, "/markets/items", body)
		if err != nil {
			return out, err
		}
		var res marketPage
		if err := json.Unmarshal(raw, &res); err != nil {
			return out, err
		}
		for _, q := range res.quotes(w.group) {
			if w.name.MatchString(q.Name) {
				q.cheap = max(q.recent, q.avg) < w.floor
				out = merge(out, q)
			}
		}
		if len(res.Items) < pageSize || page*pageSize >= res.TotalCount {
			break
		}
	}
	return out, nil
}

type marketPage struct {
	TotalCount int
	Items      []struct {
		ID                                         int64 `json:"Id"`
		Name, Grade, Icon                          string
		BundleCount                                int
		YDayAvgPrice, RecentPrice, CurrentMinPrice float64
	}
}

func (m marketPage) quotes(group string) (out []quote) {
	for _, x := range m.Items {
		if x.Name == "" || strings.Contains(x.Name, "/") { // 문서 이름에 쓸 수 없다
			continue
		}
		out = merge(out, quote{Item{ID: x.ID, Name: x.Name, Group: group, Grade: x.Grade, Icon: x.Icon, Bundle: max(x.BundleCount, 1)}, x.CurrentMinPrice, x.RecentPrice, x.YDayAvgPrice, false})
	}
	return out
}

// merge는 남은 거래 횟수만 다른 같은 물건을 싼 쪽으로 합친다.
func merge(out []quote, q quote) []quote {
	i := slices.IndexFunc(out, func(o quote) bool { return o.Name == q.Name })
	if i < 0 {
		return append(out, q)
	}
	out[i].min, out[i].recent, out[i].avg = lower(out[i].min, q.min), lower(out[i].recent, q.recent), lower(out[i].avg, q.avg)
	return out
}

// lower는 0(매물이나 거래 없음)을 빼고 작은 값을 고른다.
func lower(a, b float64) float64 {
	if a <= 0 || (b > 0 && b < a) {
		return b
	}
	return a
}

// fill은 공식 API가 주는 최근 일별 평균 거래가로 저장하기 전의 날짜를 채운다.
func (c *Collector) fill(ctx context.Context, item Item, slot time.Time, docs map[string]Doc) error {
	raw, err := c.call(ctx, fmt.Sprintf("/markets/items/%d", item.ID), nil)
	var he *httpError
	if errors.As(err, &he) && he.status == http.StatusNotFound {
		return nil
	}
	if err != nil {
		return err
	}
	var rows []struct {
		Stats []struct {
			Date     string
			AvgPrice float64
		}
	}
	if err := json.Unmarshal(raw, &rows); err != nil {
		slog.Warn("과거 시세의 모양이 예상과 달라 채우지 않습니다", "name", item.Name, "error", err)
		return nil
	}
	low := map[time.Time]float64{}
	for _, row := range rows {
		for _, s := range row.Stats {
			day, err := time.ParseInLocation("2006-01-02", s.Date[:min(10, len(s.Date))], kst)
			if err == nil && s.AvgPrice > 0 && day.Format("20060102") < slot.Format("20060102") {
				low[day] = lower(low[day], s.AvgPrice)
			}
		}
	}
	for day, avg := range low {
		addDaily(docs, item.Name, day, avg)
	}
	return nil
}

type timePoint struct {
	Time  int64   `json:"t"` // 유닉스 초
	Price float64 `json:"p"`
}

type dayPoint struct {
	Day   string  `json:"d"`
	Price float64 `json:"p"`
}

type history struct {
	Name   string      `json:"name"`
	Bundle int         `json:"bundle"`
	Slots  []timePoint `json:"slots"` // 최근 24시간, 10분마다 최저가 그대로
	Hours  []timePoint `json:"hours"` // 최근 7일, 1시간마다 최저가의 중앙값
	Days   []dayPoint  `json:"days"`  // 날짜별 평균 거래가
}

// History는 그래프에 쓸 기록이다. 저장하지 않는 물건이면 ok가 false다.
func (c *Collector) History(ctx context.Context, name string) (h history, ok bool, err error) {
	items, err := c.All(ctx)
	if err != nil {
		return h, false, err
	}
	i := slices.IndexFunc(items, func(x Item) bool { return x.Name == name })
	if i < 0 {
		return h, false, nil
	}
	now := c.now().In(kst)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, kst)
	paths := []string{dailyPath(name, now.Year()-1), dailyPath(name, now.Year())}
	for d := hourlyDays; d >= 0; d-- {
		paths = append(paths, pricePath(name, today.AddDate(0, 0, -d)))
	}
	docs, err := c.store.Get(ctx, paths...)
	if err != nil {
		return h, false, err
	}
	h = history{Name: name, Bundle: items[i].Bundle, Slots: []timePoint{}, Hours: []timePoint{}, Days: []dayPoint{}}
	from := now.AddDate(0, 0, -hourlyDays)
	fromSlot := now.Add(-24 * time.Hour)
	for d := hourlyDays; d >= 0; d-- {
		day := today.AddDate(0, 0, -d)
		slots := docs[pricePath(name, day)].Num["min"]
		for hour := range 24 {
			at := day.Add(time.Duration(hour) * time.Hour)
			var v []float64
			for s := range 6 {
				t := at.Add(time.Duration(s) * slotEvery)
				if p, ok := slots[slotKey(t)]; ok {
					v = append(v, p)
					if t.After(fromSlot) {
						h.Slots = append(h.Slots, timePoint{t.Unix(), p})
					}
				}
			}
			if len(v) > 0 && at.After(from) {
				h.Hours = append(h.Hours, timePoint{at.Unix(), median(v)})
			}
		}
	}
	for _, year := range []int{now.Year() - 1, now.Year()} {
		for k, p := range docs[dailyPath(name, year)].Num["avg"] {
			if day, err := time.Parse("2006d0102", fmt.Sprint(year)+k); err == nil {
				h.Days = append(h.Days, dayPoint{day.Format("2006-01-02"), p})
			}
		}
	}
	slices.SortFunc(h.Days, func(a, b dayPoint) int { return strings.Compare(a.Day, b.Day) })
	return h, true, nil
}

func median(v []float64) float64 {
	slices.Sort(v)
	m := len(v) / 2
	if len(v)%2 == 1 {
		return v[m]
	}
	return (v[m-1] + v[m]) / 2
}

func (p *Proxy) collect(w http.ResponseWriter, r *http.Request) {
	if p.prices == nil {
		http.NotFound(w, r)
		return
	}
	if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Collect-Token")), []byte(p.cfg.CollectToken)) != 1 {
		http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, http.StatusText(http.StatusMethodNotAllowed), http.StatusMethodNotAllowed)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), collectTime)
	defer cancel()
	rep, err := p.prices.Run(ctx)
	if err != nil {
		slog.Error("시세를 모두 모으지 못했습니다", "slot", rep.Slot, "saved", rep.Saved, "error", err)
		http.Error(w, "시세를 모두 모으지 못했습니다.", http.StatusServiceUnavailable)
		return
	}
	slog.Info("시세 수집", "slot", rep.Slot, "saved", rep.Saved, "filled", rep.Filled, "skip", rep.Skip)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(rep)
}

func (p *Proxy) priceList(w http.ResponseWriter, r *http.Request) {
	p.respond(w, r, "prices", listTTL, func(ctx context.Context) ([]byte, error) {
		items, err := p.prices.All(ctx)
		if err != nil {
			slog.Error("시세 목록을 읽지 못했습니다", "error", err)
			return nil, err
		}
		return json.Marshal(items)
	})
}

func (p *Proxy) priceHistory(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if known, err := p.prices.All(r.Context()); err == nil && !slices.ContainsFunc(known, func(x Item) bool { return x.Name == name }) {
		http.NotFound(w, r)
		return
	}
	p.respond(w, r, "prices/"+name, priceTTL, func(ctx context.Context) ([]byte, error) {
		h, ok, err := p.prices.History(ctx, name)
		if err != nil {
			slog.Error("시세 기록을 읽지 못했습니다", "error", err)
			return nil, err
		}
		if !ok {
			return nil, &httpError{status: http.StatusNotFound}
		}
		return json.Marshal(h)
	})
}
