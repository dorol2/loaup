package main

import (
	"container/list"
	"context"
	"sync"
	"time"
)

// Entry는 gzip으로 압축해 둔 응답 하나다.
type Entry struct {
	Body    []byte
	Expires time.Time
}

// Cache는 크기를 제한한 LRU 캐시다. 같은 키를 동시에 찾으면 한 번만 불러온다.
type Cache struct {
	mu       sync.Mutex
	maxBytes int
	bytes    int
	order    *list.List // 앞쪽이 최근에 쓴 것
	items    map[string]*list.Element
	flights  map[string]*flight
	now      func() time.Time
}

type node struct {
	key   string
	entry Entry
}

type flight struct {
	done  chan struct{}
	entry Entry
	err   error
}

func NewCache(maxBytes int, now func() time.Time) *Cache {
	return &Cache{maxBytes: maxBytes, order: list.New(), items: map[string]*list.Element{}, flights: map[string]*flight{}, now: now}
}

// Get은 살아 있는 값이 있으면 그 값을, 없으면 load를 불러 채운 값을 준다.
// load가 실패했는데 만료된 값이 남아 있으면 그 값을 대신 준다(stale=true).
func (c *Cache) Get(ctx context.Context, key string, load func() (Entry, error)) (entry Entry, stale bool, err error) {
	c.mu.Lock()
	old, exists := c.peek(key)
	if exists && c.now().Before(old.Expires) {
		c.mu.Unlock()
		return old, false, nil
	}
	f, joined := c.flights[key]
	if !joined {
		f = &flight{done: make(chan struct{})}
		c.flights[key] = f
	}
	c.mu.Unlock()

	if joined {
		select {
		case <-f.done:
		case <-ctx.Done():
			return Entry{}, false, ctx.Err()
		}
	} else {
		c.lead(key, f, load)
	}
	if f.err != nil && exists {
		return old, true, nil
	}
	return f.entry, false, f.err
}

func (c *Cache) lead(key string, f *flight, load func() (Entry, error)) {
	f.err = errAborted // load가 패닉으로 끝나도 기다리는 쪽이 풀려나게 한다
	defer func() {
		c.mu.Lock()
		delete(c.flights, key)
		if f.err == nil {
			c.put(key, f.entry)
		}
		c.mu.Unlock()
		close(f.done)
	}()
	f.entry, f.err = load()
}

func (c *Cache) peek(key string) (Entry, bool) {
	el, ok := c.items[key]
	if !ok {
		return Entry{}, false
	}
	c.order.MoveToFront(el)
	return el.Value.(*node).entry, true
}

func (c *Cache) put(key string, e Entry) {
	if el, ok := c.items[key]; ok {
		c.remove(el)
	}
	if len(e.Body) > c.maxBytes {
		return
	}
	c.items[key] = c.order.PushFront(&node{key, e})
	c.bytes += len(e.Body)
	for c.bytes > c.maxBytes {
		c.remove(c.order.Back())
	}
}

func (c *Cache) remove(el *list.Element) {
	n := c.order.Remove(el).(*node)
	delete(c.items, n.key)
	c.bytes -= len(n.entry.Body)
}
