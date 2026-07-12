package db

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

type Store struct {
	DB *sql.DB
	mu sync.Mutex
}

func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	if err := db.Ping(); err != nil {
		return nil, err
	}
	store := &Store{DB: db}
	if err := store.configureSQLite(); err != nil {
		return nil, err
	}
	if err := store.migrate(); err != nil {
		return nil, err
	}
	return store, nil
}

func (s *Store) configureSQLite() error {
	pragmas := []string{
		`PRAGMA journal_mode = WAL;`,
		`PRAGMA busy_timeout = 5000;`,
		`PRAGMA synchronous = NORMAL;`,
	}
	for _, stmt := range pragmas {
		if _, err := s.DB.Exec(stmt); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) migrate() error {
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			email TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL DEFAULT '',
			name TEXT DEFAULT '',
			avatar TEXT DEFAULT '',
			created_at DATETIME NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS invites (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sender_id INTEGER NOT NULL,
			recipient_id INTEGER NOT NULL,
			status TEXT NOT NULL,
			created_at DATETIME NOT NULL,
			UNIQUE(sender_id, recipient_id),
			FOREIGN KEY(sender_id) REFERENCES users(id),
			FOREIGN KEY(recipient_id) REFERENCES users(id)
		);`,
		`CREATE TABLE IF NOT EXISTS friendships (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			user_id INTEGER NOT NULL,
			friend_id INTEGER NOT NULL,
			created_at DATETIME NOT NULL,
			UNIQUE(user_id, friend_id),
			FOREIGN KEY(user_id) REFERENCES users(id),
			FOREIGN KEY(friend_id) REFERENCES users(id)
		);`,
		`CREATE TABLE IF NOT EXISTS locations (
			user_id INTEGER PRIMARY KEY,
			latitude REAL NOT NULL,
			longitude REAL NOT NULL,
			accuracy REAL DEFAULT 0,
			updated_at DATETIME NOT NULL,
			FOREIGN KEY(user_id) REFERENCES users(id)
		);`,
	}
	for _, stmt := range stmts {
		if _, err := s.DB.Exec(stmt); err != nil {
			return err
		}
	}
	hasPasswordHash, err := s.userColumnExists("password_hash")
	if err != nil {
		return err
	}
	if !hasPasswordHash {
		if _, err := s.DB.Exec(`ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) userColumnExists(name string) (bool, error) {
	rows, err := s.DB.Query(`PRAGMA table_info(users)`)
	if err != nil {
		return false, err
	}
	defer rows.Close()

	for rows.Next() {
		var cid int
		var colName string
		var colType string
		var notNull int
		var defaultValue any
		var pk int
		if err := rows.Scan(&cid, &colName, &colType, &notNull, &defaultValue, &pk); err != nil {
			return false, err
		}
		if colName == name {
			return true, nil
		}
	}
	return false, rows.Err()
}

// User

type User struct {
	ID           int64
	Email        string
	PasswordHash string
	Name         string
	Avatar       string
	CreatedAt    time.Time
}

func (s *Store) GetUserByEmail(email string) (*User, error) {
	row := s.DB.QueryRow(`SELECT id, email, name, avatar, created_at FROM users WHERE email = ?`, email)
	var u User
	if err := row.Scan(&u.ID, &u.Email, &u.Name, &u.Avatar, &u.CreatedAt); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) GetUserByID(id int64) (*User, error) {
	row := s.DB.QueryRow(`SELECT id, email, name, avatar, created_at FROM users WHERE id = ?`, id)
	var u User
	if err := row.Scan(&u.ID, &u.Email, &u.Name, &u.Avatar, &u.CreatedAt); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) CreateUser(email string) (*User, error) {
	now := time.Now().UTC()
	res, err := s.DB.Exec(`INSERT INTO users (email, password_hash, created_at) VALUES (?, '', ?)`, email, now)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &User{ID: id, Email: email, Name: "", Avatar: "", CreatedAt: now}, nil
}

func (s *Store) CreateUserWithPassword(name, email, passwordHash string) (*User, error) {
	now := time.Now().UTC()
	res, err := s.DB.Exec(
		`INSERT INTO users (email, password_hash, name, created_at) VALUES (?, ?, ?, ?)`,
		email,
		passwordHash,
		name,
		now,
	)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &User{ID: id, Email: email, Name: name, Avatar: "", PasswordHash: passwordHash, CreatedAt: now}, nil
}

func (s *Store) GetUserForAuthByEmail(email string) (*User, error) {
	row := s.DB.QueryRow(`SELECT id, email, password_hash, name, avatar, created_at FROM users WHERE email = ?`, email)
	var u User
	if err := row.Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Avatar, &u.CreatedAt); err != nil {
		return nil, err
	}
	return &u, nil
}

func (s *Store) UpdateUser(id int64, name, avatar *string) (*User, error) {
	if name != nil {
		if _, err := s.DB.Exec(`UPDATE users SET name = ? WHERE id = ?`, *name, id); err != nil {
			return nil, err
		}
	}
	if avatar != nil {
		if _, err := s.DB.Exec(`UPDATE users SET avatar = ? WHERE id = ?`, *avatar, id); err != nil {
			return nil, err
		}
	}
	return s.GetUserByID(id)
}

// Invites

type Invite struct {
	ID          int64
	SenderID    int64
	RecipientID int64
	Status      string
	CreatedAt   time.Time
}

func (s *Store) CreateInvite(senderID, recipientID int64) error {
	if senderID == recipientID {
		return errors.New("cannot invite self")
	}
	// Prevent invites if already friends
	if s.AreFriends(senderID, recipientID) {
		return errors.New("already friends")
	}
	now := time.Now().UTC()
	_, err := s.DB.Exec(`INSERT INTO invites (sender_id, recipient_id, status, created_at) VALUES (?, ?, 'pending', ?)`, senderID, recipientID, now)
	return err
}

func (s *Store) GetInvitesForUser(userID int64) (incoming []Invite, outgoing []Invite, err error) {
	inRows, err := s.DB.Query(`SELECT id, sender_id, recipient_id, status, created_at FROM invites WHERE recipient_id = ? AND status = 'pending' ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, nil, err
	}
	defer inRows.Close()
	for inRows.Next() {
		var inv Invite
		if err := inRows.Scan(&inv.ID, &inv.SenderID, &inv.RecipientID, &inv.Status, &inv.CreatedAt); err != nil {
			return nil, nil, err
		}
		incoming = append(incoming, inv)
	}

	outRows, err := s.DB.Query(`SELECT id, sender_id, recipient_id, status, created_at FROM invites WHERE sender_id = ? AND status = 'pending' ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, nil, err
	}
	defer outRows.Close()
	for outRows.Next() {
		var inv Invite
		if err := outRows.Scan(&inv.ID, &inv.SenderID, &inv.RecipientID, &inv.Status, &inv.CreatedAt); err != nil {
			return nil, nil, err
		}
		outgoing = append(outgoing, inv)
	}

	return incoming, outgoing, nil
}

func (s *Store) SetInviteStatus(senderID, recipientID int64, status string) (bool, error) {
	res, err := s.DB.Exec(`UPDATE invites SET status = ? WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'`, status, senderID, recipientID)
	if err != nil {
		return false, err
	}
	count, _ := res.RowsAffected()
	return count > 0, nil
}

// Friendships

func (s *Store) AreFriends(a, b int64) bool {
	row := s.DB.QueryRow(`SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?`, a, b)
	var one int
	if err := row.Scan(&one); err != nil {
		return false
	}
	return true
}

func (s *Store) CreateFriendship(a, b int64) error {
	now := time.Now().UTC()
	_, err := s.DB.Exec(`INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)`, a, b, now)
	return err
}

func (s *Store) DeleteFriendship(a, b int64) error {
	_, err := s.DB.Exec(`DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`, a, b, b, a)
	return err
}

// Locations

type Location struct {
	UserID    int64
	Latitude  float64
	Longitude float64
	Accuracy  float64
	UpdatedAt time.Time
}

func (s *Store) UpsertLocation(userID int64, lat, lon, accuracy float64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().UTC()
	var err error
	for i := 0; i < 4; i++ {
		_, err = s.DB.Exec(`INSERT INTO locations (user_id, latitude, longitude, accuracy, updated_at)
			VALUES (?, ?, ?, ?, ?)
			ON CONFLICT(user_id) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy, updated_at = excluded.updated_at`,
			userID, lat, lon, accuracy, now)
		if err == nil {
			return nil
		}
		if !isSQLiteBusy(err) {
			return err
		}
		time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
	}
	return err
}

func (s *Store) GetFriendLocations(userID int64) ([]Location, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := 0; i < 4; i++ {
		rows, err := s.DB.Query(`
			SELECT l.user_id, l.latitude, l.longitude, l.accuracy, l.updated_at
			FROM locations l
			JOIN friendships f ON f.friend_id = l.user_id
			WHERE f.user_id = ?
		`, userID)
		if err != nil {
			if isSQLiteBusy(err) {
				time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
				continue
			}
			return nil, err
		}
		defer rows.Close()
		var out []Location
		for rows.Next() {
			var l Location
			if err := rows.Scan(&l.UserID, &l.Latitude, &l.Longitude, &l.Accuracy, &l.UpdatedAt); err != nil {
				return nil, err
			}
			out = append(out, l)
		}
		if rows.Err() != nil {
			if isSQLiteBusy(rows.Err()) {
				time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
				continue
			}
			return nil, rows.Err()
		}
		return out, nil
	}
	return nil, errors.New("database busy")
}

// Search users by email
func (s *Store) SearchUserByEmail(email string) (*User, error) {
	return s.GetUserByEmail(email)
}

// Helpers

func (s *Store) EnsureUserByEmail(email string) (*User, error) {
	user, err := s.GetUserByEmail(email)
	if err == nil {
		return user, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	return s.CreateUser(email)
}

func (s *Store) UserExists(id int64) (bool, error) {
	row := s.DB.QueryRow(`SELECT 1 FROM users WHERE id = ?`, id)
	var one int
	if err := row.Scan(&one); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func (s *Store) GetUsersByIDs(ids []int64) (map[int64]User, error) {
	if len(ids) == 0 {
		return map[int64]User{}, nil
	}
	query := "SELECT id, email, name, avatar, created_at FROM users WHERE id IN ("
	args := make([]any, 0, len(ids))
	for i, id := range ids {
		if i > 0 {
			query += ","
		}
		query += "?"
		args = append(args, id)
	}
	query += ")"
	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]User{}
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Email, &u.Name, &u.Avatar, &u.CreatedAt); err != nil {
			return nil, err
		}
		out[u.ID] = u
	}
	return out, nil
}

func (s *Store) ListFriends(userID int64) ([]User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := 0; i < 4; i++ {
		rows, err := s.DB.Query(`
			SELECT u.id, u.email, u.name, u.avatar, u.created_at
			FROM users u
			JOIN friendships f ON f.friend_id = u.id
			WHERE f.user_id = ?
			ORDER BY u.name, u.email
		`, userID)
		if err != nil {
			if isSQLiteBusy(err) {
				time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
				continue
			}
			return nil, err
		}
		defer rows.Close()
		var out []User
		for rows.Next() {
			var u User
			if err := rows.Scan(&u.ID, &u.Email, &u.Name, &u.Avatar, &u.CreatedAt); err != nil {
				return nil, err
			}
			out = append(out, u)
		}
		if rows.Err() != nil {
			if isSQLiteBusy(rows.Err()) {
				time.Sleep(time.Duration(50*(i+1)) * time.Millisecond)
				continue
			}
			return nil, rows.Err()
		}
		return out, nil
	}
	return nil, errors.New("database busy")
}

func isSQLiteBusy(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "database is locked") || strings.Contains(msg, "sqlite_busy") || strings.Contains(msg, "busy")
}

func (s *Store) DebugCounts() (string, error) {
	var users, invites, friendships, locations int
	if err := s.DB.QueryRow(`SELECT COUNT(1) FROM users`).Scan(&users); err != nil {
		return "", err
	}
	if err := s.DB.QueryRow(`SELECT COUNT(1) FROM invites`).Scan(&invites); err != nil {
		return "", err
	}
	if err := s.DB.QueryRow(`SELECT COUNT(1) FROM friendships`).Scan(&friendships); err != nil {
		return "", err
	}
	if err := s.DB.QueryRow(`SELECT COUNT(1) FROM locations`).Scan(&locations); err != nil {
		return "", err
	}
	return fmt.Sprintf("users=%d invites=%d friendships=%d locations=%d", users, invites, friendships, locations), nil
}
