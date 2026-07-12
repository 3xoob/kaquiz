package handlers

import (
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"kaquiz/internal/db"
	"kaquiz/internal/middleware"
)

type FriendsHandler struct {
	Store *db.Store
}

type friendLocation struct {
	Latitude  float64   `json:"latitude"`
	Longitude float64   `json:"longitude"`
	Timestamp time.Time `json:"timestamp"`
	Accuracy  float64   `json:"accuracy"`
}

type friendItem struct {
	ID       int64           `json:"id"`
	Name     string          `json:"name"`
	Avatar   string          `json:"avatar"`
	Location *friendLocation `json:"location"`
}

func (h *FriendsHandler) List(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	friends, err := h.Store.ListFriends(claims.UserID)
	if err != nil {
		log.Printf("friends list users failed user=%d: %v", claims.UserID, err)
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	locs, err := h.Store.GetFriendLocations(claims.UserID)
	if err != nil {
		log.Printf("friends list locations failed user=%d: %v", claims.UserID, err)
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	locMap := map[int64]db.Location{}
	for _, l := range locs {
		locMap[l.UserID] = l
	}
	resp := make([]friendItem, 0, len(friends))
	for _, f := range friends {
		item := friendItem{
			ID:     f.ID,
			Name:   f.Name,
			Avatar: f.Avatar,
		}
		if l, ok := locMap[f.ID]; ok {
			item.Location = &friendLocation{
				Latitude:  l.Latitude,
				Longitude: l.Longitude,
				Timestamp: l.UpdatedAt,
				Accuracy:  l.Accuracy,
			}
		}
		resp = append(resp, item)
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *FriendsHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	friendID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	if err := h.Store.DeleteFriendship(claims.UserID, friendID); err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}
