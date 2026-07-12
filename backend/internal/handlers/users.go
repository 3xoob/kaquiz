package handlers

import (
	"net/http"

	"kaquiz/internal/db"
	"kaquiz/internal/middleware"
)

type UsersHandler struct {
	Store *db.Store
}

type updateUserRequest struct {
	Avatar *string `json:"avatar"`
	Name   *string `json:"name"`
}

type userResponse struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Avatar string `json:"avatar"`
	Email  string `json:"email"`
}

func (h *UsersHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req updateUserRequest
	if err := readJSON(r, &req); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	user, err := h.Store.UpdateUser(claims.UserID, req.Name, req.Avatar)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, userResponse{
		ID: user.ID, Name: user.Name, Avatar: user.Avatar, Email: user.Email,
	})
}
