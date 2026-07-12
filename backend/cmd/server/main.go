package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"kaquiz/internal/config"
	"kaquiz/internal/db"
	"kaquiz/internal/handlers"
	authmw "kaquiz/internal/middleware"
	"kaquiz/internal/services"
)

func main() {
	cfg := config.Load()
	ensureDBDir(cfg.DBPath)

	store, err := db.Open(cfg.DBPath)
	if err != nil {
		log.Fatal(err)
	}

	tokens := services.NewTokenService(cfg.JWTSecret)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Logger)

	authHandler := &handlers.AuthHandler{Store: store, Tokens: tokens}
	usersHandler := &handlers.UsersHandler{Store: store}
	locationsHandler := &handlers.LocationsHandler{Store: store}
	invitesHandler := &handlers.InvitesHandler{Store: store}
	friendsHandler := &handlers.FriendsHandler{Store: store}
	searchHandler := &handlers.SearchHandler{Store: store}

	r.Route("/api", func(api chi.Router) {
		api.Post("/auth", authHandler.Authenticate)
		api.Post("/auth/login", authHandler.Login)
		api.Post("/auth/signup", authHandler.Signup)

		api.Group(func(pr chi.Router) {
			pr.Use(authmw.Auth(tokens))
			pr.Put("/users", usersHandler.Update)
			pr.Get("/users/search", searchHandler.ByEmail)
			pr.Post("/locations", locationsHandler.Submit)
			pr.Post("/invites/{user_id}", invitesHandler.Send)
			pr.Get("/invites/{user_id}", invitesHandler.List)
			pr.Post("/invites/{user_id}/accept", invitesHandler.Accept)
			pr.Post("/invites/{user_id}/decline", invitesHandler.Decline)
			pr.Delete("/friends/{id}", friendsHandler.Delete)
			pr.Get("/friends", friendsHandler.List)
		})
	})

	log.Printf("server listening on %s", cfg.Addr)
	if err := http.ListenAndServe(cfg.Addr, r); err != nil {
		log.Fatal(err)
	}
}

func ensureDBDir(path string) {
	dir := filepath.Dir(path)
	if dir == "." || dir == "" {
		return
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatal(err)
	}
}
