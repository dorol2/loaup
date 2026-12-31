package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// fakeFirestore는 batchGet과 commit만 흉내 낸다. 요청이 Firestore REST 형식을 지키는지도 본다.
func fakeFirestore(t *testing.T) (*Firestore, *int) {
	docs := map[string]map[string]any{}
	writes := new(int)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer token" {
			t.Error("토큰이 없다")
		}
		switch {
		case strings.HasSuffix(r.URL.Path, "/databases/loaup-db/documents:batchGet"):
			var q struct{ Documents []string }
			json.NewDecoder(r.Body).Decode(&q)
			var out []any
			for _, n := range q.Documents {
				if d, ok := docs[n]; ok {
					out = append(out, map[string]any{"found": map[string]any{"name": n, "fields": d}})
				} else {
					out = append(out, map[string]any{"missing": n})
				}
			}
			json.NewEncoder(w).Encode(out)
		case strings.HasSuffix(r.URL.Path, "/databases/loaup-db/documents:commit"):
			var q struct {
				Writes []struct {
					Update struct {
						Name   string
						Fields map[string]any
					}
					UpdateMask struct{ FieldPaths []string }
				}
			}
			json.NewDecoder(r.Body).Decode(&q)
			for _, x := range q.Writes {
				*writes++
				d := docs[x.Update.Name]
				if d == nil {
					d = map[string]any{}
					docs[x.Update.Name] = d
				}
				for _, path := range x.UpdateMask.FieldPaths {
					field, key, nested := strings.Cut(path, ".")
					if !nested {
						d[field] = x.Update.Fields[field]
						continue
					}
					inner := func(v any) map[string]any {
						return v.(map[string]any)["mapValue"].(map[string]any)["fields"].(map[string]any)
					}
					if d[field] == nil {
						d[field] = map[string]any{"mapValue": map[string]any{"fields": map[string]any{}}}
					}
					inner(d[field])[key] = inner(x.Update.Fields[field])[key]
				}
			}
			io.WriteString(w, `{}`)
		default:
			t.Error("모르는 주소", r.URL.Path)
		}
	}))
	t.Cleanup(srv.Close)
	fs := NewFirestore("p", "loaup-db")
	fs.base = srv.URL + "/v1/"
	fs.token = func(context.Context) (string, error) { return "token", nil }
	return fs, writes
}

type market struct {
	price float64
	book  float64 // 원한 각인서 값
	fail  string  // 이 이름으로 검색하면 503
}

func (m *market) serve(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/markets/options":
		io.WriteString(w, `{"Categories":[{"Code":1,"CodeName":"성장 재료","Subs":[{"Code":11,"CodeName":"슬롯 성장 재료"}]},{"Code":2,"CodeName":"주문서","Subs":[]},{"Code":3,"CodeName":"보석"},{"Code":4,"CodeName":"각인서"}]}`)
	case strings.HasPrefix(r.URL.Path, "/markets/items/"):
		io.WriteString(w, `[{"Stats":[{"Date":"2026-12-31","AvgPrice":1},{"Date":"2026-12-29","AvgPrice":70},{"Date":"2026-12-28","AvgPrice":0}]},{"Stats":[{"Date":"2026-12-29","AvgPrice":65.5}]}]`)
	default:
		var q marketQuery
		json.NewDecoder(r.Body).Decode(&q)
		if m.fail != "" && q.ItemName == m.fail {
			w.WriteHeader(503)
			return
		}
		type row map[string]any
		mk := func(id int, name string, price float64) row {
			return row{"Id": id, "Name": name, "Grade": "유물", "Icon": "i", "BundleCount": 10, "TradeRemainCount": nil, "YDayAvgPrice": price + 5, "RecentPrice": price + 1, "CurrentMinPrice": price}
		}
		var all []row
		switch q.CategoryCode {
		case 1:
			for i, n := range []string{"장신구 마력핵", "보구 마력핵", "생명의 파괴석", "생명의 수호석", "생명의 물약", "위대한 불씨", "위대한 바늘", "루멘테르 융화 재료", "에스더의 기운"} {
				all = append(all, mk(100+i, n, m.price))
			}
		case 2: // 남은 거래 횟수마다 따로 나온다
			for g := 1; g <= 6; g++ {
				for i, part := range []string{"반지", "귀걸이", "목걸이"} {
					for left := range 3 {
						all = append(all, mk(200+g*10+i, fmt.Sprintf("%d등급 %s 마력 주입 주문서", g, part), m.price*float64(3-left)))
					}
				}
			}
		case 3:
			for lv := 1; lv <= 12; lv++ {
				all = append(all, mk(300+lv, fmt.Sprintf("%d레벨 광휘의 보석", lv), m.price*float64(lv)))
			}
		case 4:
			all = append(all, mk(400, "유물 원한 각인서", m.book), mk(401, "유물 불굴 각인서", 20))
		}
		hit := []row{}
		for _, x := range all {
			if strings.Contains(x["Name"].(string), q.ItemName) {
				hit = append(hit, x)
			}
		}
		from, to := min(len(hit), (q.PageNo-1)*10), min(len(hit), q.PageNo*10)
		json.NewEncoder(w).Encode(row{"TotalCount": len(hit), "Items": hit[from:to]})
	}
}

func collecting(t *testing.T) (*fixture, *market, *int) {
	f := setup(t)
	fs, writes := fakeFirestore(t)
	f.now = time.Date(2026, 12, 31, 10, 3, 0, 0, kst)
	f.proxy = NewProxy(Config{Upstream: f.proxy.cfg.Upstream, Key: "secret", Origins: []string{site}, Now: f.proxy.cfg.Now, Store: fs, CollectToken: "t"})
	m := &market{price: 100, book: 95000}
	f.reply = m.serve
	return f, m, writes
}

func token(r *http.Request) { r.Header.Set("X-Collect-Token", "t"); r.Header.Del("Origin") }

func (f *fixture) history(name string) (h history) {
	f.t.Helper()
	w := f.do("GET", "/prices/"+strings.ReplaceAll(name, " ", "%20"), "")
	if w.Code != 200 {
		f.t.Fatal(name, w.Code, w.Body)
	}
	json.Unmarshal(w.Body.Bytes(), &h)
	return h
}

func TestCollectAndHistory(t *testing.T) {
	f, m, writes := collecting(t)
	w := f.do("POST", "/collect", "", token)
	// 재료 8 + 주문서 18 + 보석 12 + 5천 골드 넘는 각인서 1
	if want := `{"slot":"2026-12-31 10:00","saved":39,"filled":3,"noted":0}`; strings.TrimSpace(w.Body.String()) != want {
		t.Fatal(w.Code, w.Body)
	}
	if n := f.calls.Load(); n != 18 { // 분류 1 + 재료 5 + 주문서 6 + 보석 2 + 각인서 1 + 과거 3
		t.Fatal("공식 API 호출 수", n)
	}
	before := *writes
	if w := f.do("POST", "/collect", "", token); w.Code != 200 || !strings.Contains(w.Body.String(), `"skip":true`) || *writes != before {
		t.Fatal("같은 칸을 두 번 저장했다", w.Body)
	}
	// 11:00 칸까지 6번 더. 한 번은 값이 튄다
	for i, p := range []float64{110, 120, 1, 130, 140, 200} {
		f.advance(10 * time.Minute)
		m.price = p
		if w := f.do("POST", "/collect", "", token); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
	h := f.history("장신구 마력핵")
	if len(h.Hours) != 2 || h.Hours[0].Price != 115 || h.Hours[1].Price != 200 || h.Bundle != 10 {
		t.Fatalf("시간별 중앙값 %+v", h)
	}
	// 10분 단위는 튄 값까지 그대로 준다
	var slots []float64
	for _, x := range h.Slots {
		slots = append(slots, x.Price)
	}
	if fmt.Sprint(slots) != "[100 110 120 1 130 140 200]" || h.Slots[1].Time-h.Slots[0].Time != 600 {
		t.Fatal("10분 단위", h.Slots)
	}
	if h.Hours[0].Time != time.Date(2026, 12, 31, 10, 0, 0, 0, kst).Unix() {
		t.Fatal("시각", h.Hours[0].Time)
	}
	// 과거 채우기: 오늘 값과 0은 빼고, 같은 날은 싼 쪽. 전일 평균은 정각 값으로
	if fmt.Sprint(h.Days) != "[{2026-12-29 65.5} {2026-12-30 205}]" {
		t.Fatal("일별", h.Days)
	}
	if h := f.history("3등급 반지 마력 주입 주문서"); h.Hours[1].Price != 200 {
		t.Fatal("남은 거래 횟수가 달라도 싼 쪽을 써야 한다", h.Hours)
	}
	// 해가 바뀌어도 전날 평균은 작년 문서로 간다
	f.advance(13*time.Hour + time.Minute)
	m.price = 300
	f.do("POST", "/collect", "", token)
	f.advance(priceTTL)
	h = f.history("장신구 마력핵")
	if last := h.Days[len(h.Days)-1]; last.Day != "2026-12-31" || last.Price != 305 {
		t.Fatal("새해", h.Days)
	}

	var items []Item
	json.Unmarshal(f.do("GET", "/prices", "").Body.Bytes(), &items)
	if len(items) != 39 || !items[0].Filled || items[0].Group != "마력핵" {
		t.Fatal(len(items), items)
	}
}

func TestDailyWritesStayFree(t *testing.T) {
	f, _, writes := collecting(t)
	f.advance(14 * time.Hour)
	for range 144 {
		if w := f.do("POST", "/collect", "", token); w.Code != 200 {
			t.Fatal(w.Code, w.Body)
		}
		f.advance(10 * time.Minute)
	}
	// 실제로는 80개쯤을 저장한다. 최대 개수에서도 하루 무료 한도 2만 번 안이어야 한다
	if perItem := float64(*writes) / 39; perItem*maxItems+notePerRun*144 > 20000 {
		t.Fatalf("물건 하나에 하루 %.0f번 쓴다", perItem)
	}
}

func TestPartialCollectIsRetried(t *testing.T) {
	f, m, _ := collecting(t)
	m.fail = "마력 주입 주문서"
	if w := f.do("POST", "/collect", "", token); w.Code != 503 {
		t.Fatal(w.Code)
	}
	if h := f.history("보구 마력핵"); len(h.Hours) != 1 {
		t.Fatal("읽은 것은 저장해야 한다", h)
	}
	m.fail = ""
	if w := f.do("POST", "/collect", "", token); w.Code != 200 || !strings.Contains(w.Body.String(), `"saved":39`) {
		t.Fatal("다시 부르면 마저 저장해야 한다", w.Code, w.Body)
	}
}

func TestSearchesAreSaved(t *testing.T) {
	f, m, writes := collecting(t)
	search := func(name string) {
		if w := f.do("POST", "/markets/items", `{"Sort":"GRADE","CategoryCode":1,"ItemName":"`+name+`","PageNo":1,"SortCondition":"DESC"}`); w.Code != 200 {
			t.Fatal(w.Code)
		}
	}
	search("생명의") // 파괴석·수호석은 원래 모으는 물건, 물약만 새 기록이다
	m.price = 150
	search("생명의") // 캐시에서 준 값은 다시 기록하지 않는다
	if *writes != 0 {
		t.Fatal("검색 응답 중에 저장소에 썼다")
	}
	if w := f.do("POST", "/collect", "", token); !strings.Contains(w.Body.String(), `"noted":1`) {
		t.Fatal(w.Body)
	}
	if h := f.history("생명의 물약"); len(h.Hours) != 1 || h.Hours[0].Price != 100 {
		t.Fatal(h)
	}
	f.advance(10 * time.Minute)
	if w := f.do("POST", "/collect", "", token); !strings.Contains(w.Body.String(), `"noted":0`) {
		t.Fatal("한 번 저장한 검색을 또 저장했다", w.Body)
	}
	if w := f.do("GET", "/prices", ""); !strings.Contains(w.Body.String(), "생명의 물약") {
		t.Fatal(w.Body)
	}

	// 5천 골드 아래 각인서는 모으지 않지만, 넘은 적이 있으면 떨어져도 계속 모은다
	if w := f.do("GET", "/prices", ""); strings.Contains(w.Body.String(), "불굴") {
		t.Fatal("싼 각인서를 모았다")
	}
	m.book = 3000
	f.advance(time.Hour)
	f.do("POST", "/collect", "", token)
	f.advance(priceTTL)
	if h := f.history("유물 원한 각인서"); h.Hours[len(h.Hours)-1].Price != 3000 {
		t.Fatal("값이 떨어지자 기록이 끊겼다", h.Hours)
	}

	// 누가 검색을 퍼부어도 한 번에 저장하는 양은 정해져 있다
	for i := range 400 {
		f.proxy.prices.Note([]byte(fmt.Sprintf(`{"Items":[{"Id":%d,"Name":"물건 %d","CurrentMinPrice":5}]}`, i, i)))
	}
	if n := len(f.proxy.prices.notes); n != maxNotes {
		t.Fatal(n)
	}
	f.advance(10 * time.Minute)
	before := *writes
	f.do("POST", "/collect", "", token)
	if n := *writes - before; n > 39+notePerRun+5 { // 과거 채우기 3, 목록 2
		t.Fatal("쓰기", n)
	}
	if n := len(f.proxy.prices.notes); n != maxNotes-notePerRun {
		t.Fatal(n)
	}
}

func TestCollectorUsesItsOwnKey(t *testing.T) {
	f, _, _ := collecting(t)
	cfg := f.proxy.cfg
	cfg.CollectKey = "collector"
	f.proxy = NewProxy(cfg)
	f.key = func(*http.Request) string { return "collector" }
	f.do("POST", "/collect", "", token)
	// 수집이 쓴 만큼 방문자 한도가 줄지 않아야 한다
	f.key = func(*http.Request) string { return "secret" }
	f.reply = func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, `[]`) }
	for i := range upstreamPerMinute {
		if w := f.do("GET", "/characters/a"+fmt.Sprint(i)+"/siblings", "", from(fmt.Sprintf("1.1.1.%d", i%3))); w.Code != 200 {
			t.Fatal(i, w.Code)
		}
	}
}

func TestPricesAccess(t *testing.T) {
	f, _, writes := collecting(t)
	wrong := func(r *http.Request) { r.Header.Set("X-Collect-Token", "x") }
	for _, c := range []struct {
		method, path string
		edit         func(*http.Request)
		want         int
	}{
		{"POST", "/collect", func(*http.Request) {}, 403},
		{"POST", "/collect", wrong, 403},
		{"GET", "/collect", token, 405},
		{"GET", "/prices", func(r *http.Request) { r.Header.Del("Origin") }, 403},
		{"GET", "/prices/meta", func(*http.Request) {}, 404},
		{"GET", "/prices/1%EB%A0%88%EB%B2%A8%20%EC%84%B1%ED%9C%98%EC%9D%98%20%EB%B3%B4%EC%84%9D", func(*http.Request) {}, 404}, // 모양은 맞지만 저장한 적 없음
	} {
		if w := f.do(c.method, c.path, "", c.edit); w.Code != c.want {
			t.Errorf("%s %s: %d, 기대 %d", c.method, c.path, w.Code, c.want)
		}
	}
	if *writes != 0 || f.calls.Load() != 0 {
		t.Fatal("막힌 요청이 수집을 돌렸다")
	}
	plain := setup(t)
	if w := plain.do("POST", "/collect", "", token); w.Code != 404 {
		t.Fatal("설정하지 않았으면 수집 주소가 없어야 한다", w.Code)
	}
}
