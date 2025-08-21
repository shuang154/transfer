package main

import (
	"log"
	"net/http"
	"time"
	"zs/internal/database"
	"zs/internal/hub"
	"zs/internal/router"
	"zs/internal/models"
)

func cleanupTask() {
	ticker := time.NewTicker(24 * time.Hour) // 每天执行一次
	for range ticker.C {
		log.Println("Running cleanup task...")
		
		// 删除14天前的数据
		fourteenDaysAgo := time.Now().AddDate(0, 0, -14)
		
		// TODO: Also delete physical files from disk
		database.DB.Unscoped().Where("created_at < ?", fourteenDaysAgo).Delete(&models.TextClip{})
		database.DB.Unscoped().Where("created_at < ?", fourteenDaysAgo).Delete(&models.FileClip{})

		log.Println("Cleanup task finished.")
	}
}

func main() {
	database.Init()
	
	wsHub := hub.NewHub()
	go wsHub.Run()

	// 启动后台清理任务
	go cleanupTask()

	r := router.New(database.DB, wsHub)

	log.Println("Starting server on :8080...")
	err := http.ListenAndServe(":8080", r)
	if err != nil {
		log.Fatal("ListenAndServe:", err)
	}
}
