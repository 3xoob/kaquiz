package middleware

import (
	"context"
	"net/http"

	"kaquiz/internal/services"
)

type ctxKey string

const userKey ctxKey = "user"

func Auth(ts *services.TokenService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, err := ts.Parse(r.Header.Get("Authorization"))
			if err != nil {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			ctx := context.WithValue(r.Context(), userKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func ClaimsFromContext(ctx context.Context) *services.Claims {
	claims, _ := ctx.Value(userKey).(*services.Claims)
	return claims
}
