// router.go (最终正确版 - 无需修改)
package router

import (
	"log"
	"net/http"
	"time"
	"zs/internal/handlers"
	"zs/internal/hub"

	"github.com/gorilla/mux"
	"gorm.io/gorm"
)

func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		log.Printf("--> Received Request: %s %s", r.Method, r.URL.String())
		next.ServeHTTP(w, r)
		log.Printf("<-- Finished Request: %s %s in %v", r.Method, r.URL.String(), time.Since(start))
	})
}

func New(db *gorm.DB, hub *hub.Hub) *mux.Router {
	r := mux.NewRouter()
	r.Use(loggingMiddleware)

	h := handlers.New(db, hub)

	api := r.PathPrefix("/api").Subrouter()
	api.HandleFunc("/register", h.Register).Methods("POST")
	api.HandleFunc("/login", h.Login).Methods("POST")
	api.HandleFunc("/logout", h.Logout).Methods("POST")
	api.HandleFunc("/upload", h.UploadFile).Methods("POST")
	api.HandleFunc("/user", h.GetCurrentUser).Methods("GET")
	api.HandleFunc("/history", h.GetHistory).Methods("GET")
	
	r.HandleFunc("/view/{id:[0-9]+}", h.ViewFile).Methods("GET")
	r.HandleFunc("/download/{id:[0-9]+}", h.DownloadFile).Methods("GET")
	r.HandleFunc("/ws", h.ServeWs)

	fs := http.FileServer(http.Dir("./static/"))
	r.PathPrefix("/static/").Handler(http.StripPrefix("/static/", fs))

	r.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "static/index.html")
	})

	return r
}
