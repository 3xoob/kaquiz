package handlers

import (
	"net/http"

	"kaquiz/internal/db"
	"kaquiz/internal/middleware"
)

type SearchHandler struct {
	Store *db.Store
}

type searchUserResponse struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Avatar string `json:"avatar"`
	Email  string `json:"email"`
}

func (h *SearchHandler) ByEmail(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	email := r.URL.Query().Get("email")
	if email == "" {
		http.Error(w, "missing email", http.StatusBadRequest)
		return
	}
	user, err := h.Store.SearchUserByEmail(email)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, searchUserResponse{ID: user.ID, Name: user.Name, Avatar: user.Avatar, Email: user.Email})
}
