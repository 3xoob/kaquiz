package handlers

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"kaquiz/internal/db"
	"kaquiz/internal/services"
)

type AuthHandler struct {
	Store  *db.Store
	Tokens *services.TokenService
}

type authRequest struct {
	IDToken  string `json:"id_token"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Name     string `json:"name"`
}

type authResponse struct {
	AccessToken string `json:"access_token"`
}

func (h *AuthHandler) Authenticate(w http.ResponseWriter, r *http.Request) {
	h.authWithMode(w, r, "upsert")
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	h.authWithMode(w, r, "login")
}

func (h *AuthHandler) Signup(w http.ResponseWriter, r *http.Request) {
	h.authWithMode(w, r, "signup")
}

func (h *AuthHandler) authWithMode(w http.ResponseWriter, r *http.Request, mode string) {
	var req authRequest
	if err := readJSON(r, &req); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	password := strings.TrimSpace(req.Password)
	name := strings.TrimSpace(req.Name)
	legacyIDToken := strings.TrimSpace(req.IDToken)

	var user *db.User
	var err error

	switch mode {
	case "login":
		// Google token login path.
		if legacyIDToken != "" && (email == "" || password == "") {
			tokenEmail, _, parseErr := extractEmailAndNameFromIDToken(legacyIDToken)
			if parseErr != nil {
				http.Error(w, "invalid id_token", http.StatusBadRequest)
				return
			}
			email = tokenEmail
		}
		if email == "" || password == "" {
			// Google login (id_token) does not require password.
			if legacyIDToken == "" {
				http.Error(w, "email and password are required", http.StatusBadRequest)
				return
			}
		}

		user, err = h.Store.GetUserForAuthByEmail(email)
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "user not found, sign up first", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, "server error", http.StatusInternalServerError)
			return
		}
		if password != "" && (user.PasswordHash == "" || !services.VerifyPassword(password, user.PasswordHash)) {
			http.Error(w, "invalid credentials", http.StatusUnauthorized)
			return
		}

	case "signup":
		// Google signup path.
		if legacyIDToken != "" && (email == "" || password == "") {
			tokenEmail, tokenName, parseErr := extractEmailAndNameFromIDToken(legacyIDToken)
			if parseErr != nil {
				http.Error(w, "invalid id_token", http.StatusBadRequest)
				return
			}
			email = tokenEmail
			if name == "" {
				name = tokenName
			}
		}

		if email == "" || password == "" || name == "" {
			// For Google signup, password can be empty.
			if !(legacyIDToken != "" && email != "" && name != "") {
				http.Error(w, "name, email and password are required", http.StatusBadRequest)
				return
			}
		}
		if legacyIDToken != "" && name == "" {
			name = email
		}
		_, err = h.Store.GetUserByEmail(email)
		if err == nil {
			http.Error(w, "user already exists, login instead", http.StatusConflict)
			return
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "server error", http.StatusInternalServerError)
			return
		}

		passwordHash := ""
		if password != "" {
			passwordHash, err = services.HashPassword(password)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
		}
		user, err = h.Store.CreateUserWithPassword(name, email, passwordHash)

	default:
		// /auth is treated as login first, then signup using provided credentials.
		if email == "" || password == "" {
			http.Error(w, "email and password are required", http.StatusBadRequest)
			return
		}

		user, err = h.Store.GetUserForAuthByEmail(email)
		if err == nil {
			if user.PasswordHash == "" || !services.VerifyPassword(password, user.PasswordHash) {
				http.Error(w, "invalid credentials", http.StatusUnauthorized)
				return
			}
		} else if errors.Is(err, sql.ErrNoRows) {
			passwordHash, hashErr := services.HashPassword(password)
			if hashErr != nil {
				http.Error(w, hashErr.Error(), http.StatusBadRequest)
				return
			}
			if name == "" {
				name = email
			}
			user, err = h.Store.CreateUserWithPassword(name, email, passwordHash)
		}
	}

	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	token, err := h.Tokens.Sign(user.ID, user.Email)
	if err != nil {
		http.Error(w, "server error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, authResponse{AccessToken: token})
}

func extractEmailAndNameFromIDToken(idToken string) (string, string, error) {
	idToken = strings.TrimSpace(idToken)
	parts := strings.Split(idToken, ".")
	if len(parts) < 2 {
		return "", "", errors.New("invalid token")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", "", err
	}
	var data map[string]any
	if err := json.Unmarshal(payload, &data); err != nil {
		return "", "", err
	}
	email, _ := data["email"].(string)
	if email == "" {
		return "", "", errors.New("email missing")
	}
	name, _ := data["name"].(string)
	return strings.ToLower(strings.TrimSpace(email)), strings.TrimSpace(name), nil
}
