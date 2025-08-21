package handlers

import (
	"encoding/json"
	"log"
	"io"
	"net/http"
	"os" 
	"path/filepath"
	"strconv"
	"zs/internal/hub"
	"zs/internal/models"
	"zs/internal/session"

	"github.com/gorilla/mux"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

// Handlers 结构持有所有依赖
type Handlers struct {
	db  *gorm.DB
	hub *hub.Hub
}

// New 创建一个新的 Handlers 实例
func New(db *gorm.DB, hub *hub.Hub) *Handlers {
	return &Handlers{db: db, hub: hub}
}

// Register 处理用户注册请求
func (h *Handlers) Register(w http.ResponseWriter, r *http.Request) {
	var creds struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(creds.Password), 8)
	if err != nil {
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	user := models.User{Username: creds.Username, PasswordHash: string(hashedPassword)}
	result := h.db.Create(&user)
	if result.Error != nil {
		http.Error(w, "Username may already be taken", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"message": "User registered successfully"})
}

// Login 处理用户登录请求
func (h *Handlers) Login(w http.ResponseWriter, r *http.Request) {
	var creds struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	var user models.User
	if err := h.db.Where("username = ?", creds.Username).First(&user).Error; err != nil {
		http.Error(w, "Invalid credentials", http.StatusUnauthorized)
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(creds.Password)); err != nil {
		http.Error(w, "Invalid credentials", http.StatusUnauthorized)
		return
	}

	cookie, err := session.CreateSession(user.ID)
	if err != nil {
		http.Error(w, "Failed to create session", http.StatusInternalServerError)
		return
	}
	http.SetCookie(w, cookie)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{"message": "Logged in successfully"})
}

// Logout 处理用户登出请求
func (h *Handlers) Logout(w http.ResponseWriter, r *http.Request) {
	cookie := session.ClearSession(r)
	http.SetCookie(w, cookie)
	w.WriteHeader(http.StatusOK)
}

// ServeWs 处理 WebSocket 连接请求
func (h *Handlers) ServeWs(w http.ResponseWriter, r *http.Request) {
	userID, ok := session.GetUserIDBySession(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	hub.ServeWs(h.hub, w, r, userID)
}

// GetCurrentUser 获取当前用户信息和最新数据
func (h *Handlers) GetCurrentUser(w http.ResponseWriter, r *http.Request) {
	userID, ok := session.GetUserIDBySession(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var user models.User
	h.db.First(&user, userID)

	var lastText models.TextClip
	h.db.Where("user_id = ?", userID).Order("created_at desc").First(&lastText)

	var lastFile models.FileClip
	h.db.Where("user_id = ?", userID).Order("created_at desc").First(&lastFile)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"username":   user.Username,
		"last_text":  lastText.Content,
		"last_file":  lastFile.OriginalFilename,
		"last_file_id": lastFile.ID,
	})
}

// GetHistory 获取历史记录
func (h *Handlers) GetHistory(w http.ResponseWriter, r *http.Request) {
	userID, ok := session.GetUserIDBySession(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var texts []models.TextClip
	h.db.Where("user_id = ?", userID).Order("created_at desc").Limit(50).Find(&texts)

	var files []models.FileClip
	h.db.Where("user_id = ?", userID).Order("created_at desc").Limit(50).Find(&files)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"texts": texts,
		"files": files,
	})
}

// UploadFile 处理文件上传
func (h *Handlers) UploadFile(w http.ResponseWriter, r *http.Request) {
	userID, ok := session.GetUserIDBySession(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	if err := r.ParseMultipartForm(32 << 20); err != nil { // 32 MB limit
		http.Error(w, "File too large", http.StatusBadRequest)
		return
	}

	file, handler, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "Error retrieving the file", http.StatusBadRequest)
		return
	}
	defer file.Close()

	// 1. 先创建记录获取ID
	newFile := models.FileClip{
		UserID:           userID,
		OriginalFilename: handler.Filename,
	}
	if err := h.db.Create(&newFile).Error; err != nil {
		http.Error(w, "Could not create file record in DB", http.StatusInternalServerError)
		return
	}

	// 2. 根据用户ID和文件ID构建唯一的、安全的存储路径
	dirPath := filepath.Join("uploads", strconv.FormatUint(uint64(userID), 10))
	storagePath := filepath.Join(dirPath, strconv.FormatUint(uint64(newFile.ID), 10)+filepath.Ext(handler.Filename))

	// 3. 更新数据库记录中的存储路径
	newFile.StoragePath = storagePath
	if err := h.db.Save(&newFile).Error; err != nil {
		http.Error(w, "Could not update file path in DB", http.StatusInternalServerError)
		// 考虑在这里删除已创建的记录以保持数据一致性
		return
	}

	// 4. 【补上的关键代码】创建目录并保存文件到磁盘
	if err := os.MkdirAll(dirPath, os.ModePerm); err != nil {
		http.Error(w, "Could not create storage directory", http.StatusInternalServerError)
		return
	}
	dst, err := os.Create(storagePath)
	if err != nil {
		http.Error(w, "Could not create file on disk", http.StatusInternalServerError)
		return
	}
	defer dst.Close()

	if _, err := io.Copy(dst, file); err != nil {
		http.Error(w, "Could not save file content", http.StatusInternalServerError)
		return
	}

	// 5. 广播新文件消息
	message, _ := json.Marshal(map[string]interface{}{"type": "new_file", "filename": newFile.OriginalFilename, "id": newFile.ID})
	h.hub.Broadcast <- hub.Message{Data: message, UserID: userID}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(newFile)
}

// DownloadFile 处理文件下载 (调试版本)
func (h *Handlers) DownloadFile(w http.ResponseWriter, r *http.Request) {
    log.Println("--- DownloadFile handler started ---")

    userID, ok := session.GetUserIDBySession(r)
    if !ok {
        log.Println("Error: Could not get user ID from session.")
        http.Error(w, "Unauthorized", http.StatusUnauthorized)
        return
    }
    log.Printf("Authenticated as User ID: %d", userID)

    vars := mux.Vars(r)
    fileID, err := strconv.Atoi(vars["id"])
    if err != nil {
        log.Printf("Error: Invalid file ID in URL: %s", vars["id"])
        http.Error(w, "Invalid file ID", http.StatusBadRequest)
        return
    }
    log.Printf("Attempting to download File ID: %d", fileID)

    var fileClip models.FileClip
    log.Printf("Querying database for file with ID=%d AND user_id=%d", fileID, userID)

    if err := h.db.Where("id = ? AND user_id = ?", fileID, userID).First(&fileClip).Error; err != nil {
        log.Printf("Database query failed: %v", err) // <--- 打印出数据库错误
        http.Error(w, "File not found or access denied", http.StatusNotFound)
        return
    }

    log.Printf("SUCCESS: Record found in database: %+v", fileClip)
    log.Printf("Attempting to serve file from disk path: '%s'", fileClip.StoragePath)

    // 在服务文件之前，我们先检查一下文件是否存在
    if _, err := os.Stat(fileClip.StoragePath); os.IsNotExist(err) {
         log.Printf("FATAL ERROR: File does not exist on disk at path: %s", fileClip.StoragePath)
    } else {
         log.Println("File exists on disk. Proceeding with http.ServeFile.")
    }

    http.ServeFile(w, r, fileClip.StoragePath)
    log.Println("--- DownloadFile handler finished ---")
}
