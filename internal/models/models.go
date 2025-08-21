package models

import "gorm.io/gorm"

// User 定义了用户模型
type User struct {
    gorm.Model   // 包含 ID, CreatedAt, UpdatedAt, DeletedAt
    Username     string `gorm:"unique;not null"`
    PasswordHash string `gorm:"not null"`
    TextClips    []TextClip `gorm:"foreignKey:UserID"`
    FileClips    []FileClip `gorm:"foreignKey:UserID"`
}

// TextClip 定义了文本片段模型
type TextClip struct {
    gorm.Model
    UserID  uint
    Content string `gorm:"type:text"`
}

// FileClip 定义了文件片段模型
type FileClip struct {
    gorm.Model
    UserID           uint
    OriginalFilename string
    StoragePath      string `gorm:"unique;not null"`
}
