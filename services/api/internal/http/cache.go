package http

import (
	"fmt"
	"sync"
	"time"

	lru "github.com/hashicorp/golang-lru/v2"
)

const (
	// DefaultPublicCacheEntries adalah batas entri LRU untuk cache bundel publik.
	DefaultPublicCacheEntries = 256
	// DefaultPublicCacheTTL adalah TTL standar 15 menit untuk respons bundel publik.
	DefaultPublicCacheTTL = 15 * time.Minute
)

type cacheEntry struct {
	payload   []byte
	etag      string
	expiresAt time.Time
}

// PublicCache menyediakan in-memory LRU cache ber-TTL yang di-key oleh versi/checksum aktif
// sehingga publikasi versi baru atau rollback langsung menginvalidasi pembacaan lama.
type PublicCache struct {
	mu    sync.RWMutex
	cache *lru.Cache[string, cacheEntry]
	ttl   time.Duration
	now   func() time.Time
}

// NewPublicCache membuat PublicCache berbasis hashicorp/golang-lru/v2.
func NewPublicCache(maxEntries int, ttl time.Duration, now func() time.Time) (*PublicCache, error) {
	if maxEntries <= 0 {
		maxEntries = DefaultPublicCacheEntries
	}
	if ttl <= 0 {
		ttl = DefaultPublicCacheTTL
	}
	if now == nil {
		now = time.Now
	}

	c, err := lru.New[string, cacheEntry](maxEntries)
	if err != nil {
		return nil, fmt.Errorf("init lru cache: %w", err)
	}

	return &PublicCache{
		cache: c,
		ttl:   ttl,
		now:   now,
	}, nil
}

// Get mengambil salinan payload dan ETag jika entri ada dan belum kedaluwarsa.
func (c *PublicCache) Get(key string) ([]byte, string, bool) {
	if c == nil {
		return nil, "", false
	}

	c.mu.RLock()
	entry, ok := c.cache.Get(key)
	c.mu.RUnlock()
	if !ok {
		return nil, "", false
	}

	if !c.now().UTC().Before(entry.expiresAt) {
		c.mu.Lock()
		c.cache.Remove(key)
		c.mu.Unlock()
		return nil, "", false
	}

	cloned := make([]byte, len(entry.payload))
	copy(cloned, entry.payload)
	return cloned, entry.etag, true
}

// Set menyimpan salinan payload dan ETag ke LRU cache dengan TTL yang ditetapkan.
func (c *PublicCache) Set(key string, payload []byte, etag string) {
	if c == nil {
		return
	}

	cloned := make([]byte, len(payload))
	copy(cloned, payload)

	c.mu.Lock()
	c.cache.Add(key, cacheEntry{
		payload:   cloned,
		etag:      etag,
		expiresAt: c.now().UTC().Add(c.ttl),
	})
	c.mu.Unlock()
}

// Purge mengosongkan seluruh entri cache publik.
func (c *PublicCache) Purge() {
	if c == nil {
		return
	}
	c.mu.Lock()
	c.cache.Purge()
	c.mu.Unlock()
}
