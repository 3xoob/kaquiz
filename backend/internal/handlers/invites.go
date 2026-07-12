package handlers

import (
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"kaquiz/internal/db"
	"kaquiz/internal/middleware"
)

type InvitesHandler struct {
	Store *db.Store
}

type inviteUser struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Avatar string `json:"avatar"`
}

type inviteItem struct {
	ID        int64       `json:"id"`
	Sender    *inviteUser `json:"sender,omitempty"`
	Recipient *inviteUser `json:"recipient,omitempty"`
	CreatedAt time.Time   `json:"created_at"`
}

type inviteListResponse struct {
	Incoming []inviteItem `json:"incoming"`
	Outgoing []inviteItem `json:"outgoing"`
}

func (h *InvitesHandler) Send(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "user_id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid user_id", http.StatusBadRequest)
		return
	}
	exists, err := h.Store.UserExists(id)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	if !exists {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if err := h.Store.CreateInvite(claims.UserID, id); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
}

func (h *InvitesHandler) List(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	pathID, err := strconv.ParseInt(chi.URLParam(r, "user_id"), 10, 64)
	if err != nil || pathID != claims.UserID {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	incoming, outgoing, err := h.Store.GetInvitesForUser(claims.UserID)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	userIDs := make([]int64, 0, len(incoming)+len(outgoing))
	for _, inv := range incoming {
		userIDs = append(userIDs, inv.SenderID)
	}
	for _, inv := range outgoing {
		userIDs = append(userIDs, inv.RecipientID)
	}
	users, err := h.Store.GetUsersByIDs(userIDs)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	resp := inviteListResponse{}
	for _, inv := range incoming {
		u := users[inv.SenderID]
		resp.Incoming = append(resp.Incoming, inviteItem{
			ID:        inv.ID,
			Sender:    &inviteUser{ID: u.ID, Name: u.Name, Avatar: u.Avatar},
			CreatedAt: inv.CreatedAt,
		})
	}
	for _, inv := range outgoing {
		u := users[inv.RecipientID]
		resp.Outgoing = append(resp.Outgoing, inviteItem{
			ID:        inv.ID,
			Recipient: &inviteUser{ID: u.ID, Name: u.Name, Avatar: u.Avatar},
			CreatedAt: inv.CreatedAt,
		})
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *InvitesHandler) Accept(w http.ResponseWriter, r *http.Request) {
	h.acceptOrDecline(w, r, "accepted")
}

func (h *InvitesHandler) Decline(w http.ResponseWriter, r *http.Request) {
	h.acceptOrDecline(w, r, "declined")
}

func (h *InvitesHandler) acceptOrDecline(w http.ResponseWriter, r *http.Request, status string) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	senderID, err := strconv.ParseInt(chi.URLParam(r, "user_id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid user_id", http.StatusBadRequest)
		return
	}
	updated, err := h.Store.SetInviteStatus(senderID, claims.UserID, status)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	if !updated {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if status == "accepted" {
		_ = h.Store.CreateFriendship(claims.UserID, senderID)
		_ = h.Store.CreateFriendship(senderID, claims.UserID)
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": status})
}
