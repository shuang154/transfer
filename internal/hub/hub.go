package hub

import "log"

// Message 结构定义了广播消息的格式
type Message struct {
	Data   []byte
	UserID uint
}

// Hub 维护所有活跃的客户端连接
type Hub struct {
	Clients    map[uint]map[*Client]bool // UserID -> set of clients
	Broadcast  chan Message
	Register   chan *Client
	Unregister chan *Client
}

func NewHub() *Hub {
	return &Hub{
		Broadcast:  make(chan Message),
		Register:   make(chan *Client),
		Unregister: make(chan *Client),
		Clients:    make(map[uint]map[*Client]bool),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.Register:
			if h.Clients[client.UserID] == nil {
				h.Clients[client.UserID] = make(map[*Client]bool)
			}
			h.Clients[client.UserID][client] = true
			log.Printf("Client connected for user %d", client.UserID)
		case client := <-h.Unregister:
			if _, ok := h.Clients[client.UserID]; ok {
				delete(h.Clients[client.UserID], client)
				close(client.Send)
				if len(h.Clients[client.UserID]) == 0 {
					delete(h.Clients, client.UserID)
				}
			}
			log.Printf("Client disconnected for user %d", client.UserID)
		case message := <-h.Broadcast:
			if clients, ok := h.Clients[message.UserID]; ok {
				for client := range clients {
					select {
					case client.Send <- message.Data:
					default:
						close(client.Send)
						delete(h.Clients[client.UserID], client)
					}
				}
			}
		}
	}
}
