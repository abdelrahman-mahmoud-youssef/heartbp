package auth

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"sync"
	"syscall"
	"time"
)

const (
	metadataMaxBytes = 64 << 10
	metadataCacheFor = time.Hour
)

type cachedClient struct {
	client  OAuthClient
	expires time.Time
}

// MetadataFetcher reads client ID metadata documents. The client ID is a URL a stranger chose, so the fetch
// refuses anything but public addresses (checked after DNS resolution), redirects and large bodies.
type MetadataFetcher struct {
	http  *http.Client
	now   func() time.Time
	cache sync.Map
}

func publicAddress(ip netip.Addr) bool {
	ip = ip.Unmap()
	return ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast()
}

func NewMetadataFetcher(now func() time.Time) *MetadataFetcher {
	return newMetadataFetcher(now, publicAddress)
}

func newMetadataFetcher(now func() time.Time, allowed func(netip.Addr) bool) *MetadataFetcher {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		Control: func(_, address string, _ syscall.RawConn) error {
			addrPort, err := netip.ParseAddrPort(address)
			if err != nil || !allowed(addrPort.Addr()) {
				return errors.New("client metadata host is not a public address")
			}
			return nil
		},
	}
	transport := &http.Transport{DialContext: dialer.DialContext, TLSHandshakeTimeout: 5 * time.Second, Proxy: nil}
	return &MetadataFetcher{
		http: &http.Client{
			Timeout:       8 * time.Second,
			Transport:     transport,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		now: now,
	}
}

type clientMetadata struct {
	ClientID     string   `json:"client_id"`
	ClientName   string   `json:"client_name"`
	RedirectURIs []string `json:"redirect_uris"`
}

func (f *MetadataFetcher) Fetch(ctx context.Context, clientID string) (OAuthClient, error) {
	if c, ok := f.cache.Load(clientID); ok && f.now().Before(c.(cachedClient).expires) {
		return c.(cachedClient).client, nil
	}
	u, err := url.Parse(clientID)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.Path == "" || u.Path == "/" || u.Fragment != "" || u.User != nil {
		return OAuthClient{}, errors.New("client id is not a metadata document URL")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, clientID, nil)
	if err != nil {
		return OAuthClient{}, fmt.Errorf("build metadata request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	res, err := f.http.Do(req)
	if err != nil {
		return OAuthClient{}, fmt.Errorf("fetch client metadata: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return OAuthClient{}, fmt.Errorf("client metadata status %d", res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, metadataMaxBytes+1))
	if err != nil || len(body) > metadataMaxBytes {
		return OAuthClient{}, errors.New("client metadata is unreadable or too large")
	}
	var doc clientMetadata
	if err := json.Unmarshal(body, &doc); err != nil {
		return OAuthClient{}, fmt.Errorf("decode client metadata: %w", err)
	}
	name := cleanName(doc.ClientName)
	if name == "" {
		name = cleanName(u.Hostname())
	}
	if doc.ClientID != clientID || len(doc.RedirectURIs) == 0 || len(doc.RedirectURIs) > maxRedirectURIs {
		return OAuthClient{}, errors.New("client metadata does not match its URL")
	}
	for _, r := range doc.RedirectURIs {
		if !validRedirect(r) {
			return OAuthClient{}, errors.New("client metadata has an invalid redirect URI")
		}
	}
	client := OAuthClient{ID: clientID, Name: name, RedirectURIs: doc.RedirectURIs}
	f.cache.Store(clientID, cachedClient{client: client, expires: f.now().Add(metadataCacheFor)})
	return client, nil
}
