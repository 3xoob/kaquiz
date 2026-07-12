package config

import (
	"os"
)

type Config struct {
	Addr      string
	JWTSecret string
	DBPath    string
}

func Load() Config {
	cfg := Config{
		Addr:      getenv("ADDR", ":8080"),
		JWTSecret: getenv("JWT_SECRET", "dev-secret-change"),
		DBPath:    getenv("DB_PATH", "./backend/data/app.db"),
	}
	return cfg
}

func getenv(key, def string) string {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	return v
}
