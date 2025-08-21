package database

import (
	"log"
	"zs/internal/models"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var DB *gorm.DB

// Init 初始化数据库连接
func Init() {
	var err error
	// 我们将数据库文件命名为 transfer.db
	DB, err = gorm.Open(sqlite.Open("transfer.db"), &gorm.Config{})
	if err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	log.Println("Database connection established.")

	// 自动迁移，根据模型创建表
	err = DB.AutoMigrate(&models.User{}, &models.TextClip{}, &models.FileClip{})
	if err != nil {
		log.Fatal("Failed to migrate database:", err)
	}

	log.Println("Database migrated.")
}
