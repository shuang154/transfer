在此文件夹下执行
go run ./cmd/web/main.go便于测试使用



项目框架在项目文件框架.txt中

--------------------------------
systemd配置
路径/etc/systemd/system
名称transfer-app.service
内容配置：
[Unit]
Description=Go Transfer Web Application
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/root/my-transfer-app 
ExecStart=/root/my-transfer-app/transfer-app
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
---------------------------------
使用指令
用了systemd管理
# 重载 systemd 配置
sudo systemctl daemon-reload
# 启动服务
sudo systemctl start transfer-app
# 查看状态
sudo systemctl status transfer-app -l
# 开机自启
sudo systemctl enable transfer-app
--------------------------------
nginx配置
/etc/nginx/sites-available
server {
    listen 80;
    server_name 115.190.122.137; # 您的服务器IP或域名

    # 规则：当用户访问根路径 ("/") 时，将请求代理到您在5000端口运行的Flask应用
    location / {
        include proxy_params;
        proxy_pass http://127.0.0.1:5000;
    }

    # --- 以下是文件/文本中转站 (Go 应用) 的配置 ---

    # 规则1: 将 /transfer/ 的所有HTTP请求代理到 8080 端口的 Go 应用
    # proxy_pass 末尾的斜杠 / 会剥离掉请求中的 /transfer/ 部分，
    # 这与你 Go 代码中的根路径路由完美匹配。
    location /transfer/ {
        proxy_pass http://127.0.0.1:8080/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 规则2: 为 Go 应用的 WebSocket 提供专门的代理
    # 注意：去掉了 location 的 "=" 精确匹配，使其更健壮
    # proxy_pass 目标路径是 /ws，与你的 Go 路由 r.HandleFunc("/ws", ...) 匹配
    location /transfer/ws { # <--- 修改点：移除了 "="
        proxy_pass http://127.0.0.1:8080/ws;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host $host;
    }
}


