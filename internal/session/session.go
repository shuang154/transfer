package session

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"sync"
	"time"
)

var (
	sessions = make(map[string]uint) // sessionID -> userID
	mu       sync.RWMutex
)

const SessionCookieName = "transfer_session_id"

// CreateSession 为指定用户ID创建一个新的 session
func CreateSession(userID uint) (*http.Cookie, error) {
	sessionID := make([]byte, 32)
	if _, err := rand.Read(sessionID); err != nil {
		return nil, err
	}
	sessionToken := hex.EncodeToString(sessionID)

	mu.Lock()
	sessions[sessionToken] = userID
	mu.Unlock()

	cookie := &http.Cookie{
		Name:     SessionCookieName,
		Value:    sessionToken,
		Expires:  time.Now().Add(7 * 24 * time.Hour), // 7天有效期
		Path:     "/",
		HttpOnly: true,
	}
	return cookie, nil
}

// GetUserIDBySession 从请求中获取 session cookie 并返回用户ID
func GetUserIDBySession(r *http.Request) (uint, bool) {
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil {
		return 0, false
	}

	mu.RLock()
	userID, ok := sessions[cookie.Value]
	mu.RUnlock()
	return userID, ok
}

// ClearSession 清除 session
func ClearSession(r *http.Request) *http.Cookie {
	cookie, err := r.Cookie(SessionCookieName)
	if err == nil {
		mu.Lock()
		delete(sessions, cookie.Value)
		mu.Unlock()
	}

	// 返回一个立即过期的cookie，让浏览器删除它
	return &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Expires:  time.Unix(0, 0),
		Path:     "/",
		HttpOnly: true,
	}
}
