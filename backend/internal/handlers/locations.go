package handlers

import (
	"log"
	"net/http"

	"kaquiz/internal/db"
	"kaquiz/internal/middleware"
)

type LocationsHandler struct {
	Store *db.Store
}

type locationRequest struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	Accuracy  float64 `json:"accuracy"`
}

func (h *LocationsHandler) Submit(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req locationRequest
	if err := readJSON(r, &req); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	if err := h.Store.UpsertLocation(claims.UserID, req.Latitude, req.Longitude, req.Accuracy); err != nil {
		log.Printf("locations submit failed user=%d: %v", claims.UserID, err)
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
