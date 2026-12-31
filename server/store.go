package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Doc은 저장하는 문서다. Num은 "필드.키 = 숫자" 묶음이고, 저장할 때 적은 키만 바꾸고 나머지는 그대로 둔다.
type Doc struct {
	Text string
	Num  map[string]map[string]float64
}

// Store는 문서 저장소다. 경로는 "컬렉션/문서" 모양이다.
type Store interface {
	Get(ctx context.Context, paths ...string) (map[string]Doc, error) // 없는 문서는 결과에서 빠진다
	Merge(ctx context.Context, docs map[string]Doc) error             // 모두 저장되거나 모두 실패한다
}

// Firestore는 REST API로 Firestore를 쓴다. 비밀번호 없이 Cloud Run 서비스 계정의 권한으로 접속한다.
type Firestore struct {
	base, root string
	client     *http.Client
	token      func(context.Context) (string, error)
}

func NewFirestore(project, db string) *Firestore {
	client := &http.Client{Timeout: 10 * time.Second}
	root := "projects/" + project + "/databases/" + db + "/documents"
	return &Firestore{base: "https://firestore.googleapis.com/v1/", root: root, client: client, token: metadataToken(client)}
}

type fsValue struct {
	String  *string  `json:"stringValue,omitempty"`
	Double  *float64 `json:"doubleValue,omitempty"`
	Integer *string  `json:"integerValue,omitempty"`
	Map     *fsMap   `json:"mapValue,omitempty"`
}

type fsMap struct {
	Fields map[string]fsValue `json:"fields"`
}

type fsDoc struct {
	Name   string             `json:"name"`
	Fields map[string]fsValue `json:"fields"`
}

type fsMask struct {
	FieldPaths []string `json:"fieldPaths"`
}

type fsWrite struct {
	Update     fsDoc  `json:"update"`
	UpdateMask fsMask `json:"updateMask"`
}

func (f *Firestore) Get(ctx context.Context, paths ...string) (map[string]Doc, error) {
	names := make([]string, len(paths))
	for i, p := range paths {
		names[i] = f.root + "/" + p
	}
	var rows []struct {
		Found *fsDoc `json:"found"`
	}
	if err := f.post(ctx, ":batchGet", map[string]any{"documents": names}, &rows); err != nil {
		return nil, err
	}
	out := map[string]Doc{}
	for _, row := range rows {
		if row.Found == nil {
			continue
		}
		d := Doc{Num: map[string]map[string]float64{}}
		for field, v := range row.Found.Fields {
			switch {
			case v.String != nil:
				d.Text = *v.String
			case v.Map != nil:
				d.Num[field] = map[string]float64{}
				for k, n := range v.Map.Fields {
					if n.Double != nil {
						d.Num[field][k] = *n.Double
					} else if n.Integer != nil {
						d.Num[field][k], _ = strconv.ParseFloat(*n.Integer, 64)
					}
				}
			}
		}
		out[strings.TrimPrefix(row.Found.Name, f.root+"/")] = d
	}
	return out, nil
}

func (f *Firestore) Merge(ctx context.Context, docs map[string]Doc) error {
	writes := make([]fsWrite, 0, len(docs))
	for path, d := range docs {
		w := fsWrite{Update: fsDoc{Name: f.root + "/" + path, Fields: map[string]fsValue{}}}
		if d.Text != "" {
			w.Update.Fields["text"] = fsValue{String: &d.Text}
			w.UpdateMask.FieldPaths = append(w.UpdateMask.FieldPaths, "text")
		}
		for field, nums := range d.Num {
			m := fsMap{Fields: map[string]fsValue{}}
			for k, n := range nums {
				m.Fields[k] = fsValue{Double: &n}
				w.UpdateMask.FieldPaths = append(w.UpdateMask.FieldPaths, field+"."+k)
			}
			w.Update.Fields[field] = fsValue{Map: &m}
		}
		writes = append(writes, w)
	}
	return f.post(ctx, ":commit", map[string]any{"writes": writes}, nil)
}

func (f *Firestore) post(ctx context.Context, method string, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return err
	}
	token, err := f.token(ctx)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, f.base+f.root+method, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := f.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		return fmt.Errorf("Firestore %s: HTTP %d %s", method, res.StatusCode, msg)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(res.Body).Decode(out)
}

// metadataToken은 Cloud Run이 주는 서비스 계정 토큰을 만료 직전까지 다시 쓴다.
func metadataToken(client *http.Client) func(context.Context) (string, error) {
	var mu sync.Mutex
	var token string
	var until time.Time
	return func(ctx context.Context) (string, error) {
		mu.Lock()
		defer mu.Unlock()
		if time.Now().Before(until) {
			return token, nil
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", nil)
		if err != nil {
			return "", err
		}
		req.Header.Set("Metadata-Flavor", "Google")
		res, err := client.Do(req)
		if err != nil {
			return "", err
		}
		defer res.Body.Close()
		var t struct {
			AccessToken string `json:"access_token"`
			ExpiresIn   int    `json:"expires_in"`
		}
		if err := json.NewDecoder(res.Body).Decode(&t); err != nil || res.StatusCode != http.StatusOK || t.AccessToken == "" {
			return "", fmt.Errorf("서비스 계정 토큰을 받지 못했습니다: HTTP %d", res.StatusCode)
		}
		token, until = t.AccessToken, time.Now().Add(time.Duration(t.ExpiresIn-60)*time.Second)
		return token, nil
	}
}
