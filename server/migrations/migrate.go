/*
Package migrations 嵌入版本化的 MySQL 结构，并串行执行尚未完成的迁移。
*/
package migrations

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"strings"
)

//go:embed *.sql
var scripts embed.FS

const ledger = "CREATE TABLE IF NOT EXISTS schema_migrations (" +
	"version VARCHAR(100) PRIMARY KEY, applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6))"

/*
Apply 在同一 MySQL 连接取得库级锁，按文件名顺序执行并记录成功的迁移。
  - ctx 控制执行时间及取消。
  - db 是目标项目的数据库连接池。

返回配置、执行或持久化错误，重复执行已完成的迁移无副作用。
*/
func Apply(ctx context.Context, db *sql.DB) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	var locked int
	err = conn.QueryRowContext(ctx, "SELECT GET_LOCK(SHA2(DATABASE(), 256), 10)").Scan(&locked)
	if err != nil || locked != 1 {
		return fmt.Errorf("无法取得迁移锁: %v", err)
	}
	defer conn.ExecContext(context.WithoutCancel(ctx), "SELECT RELEASE_LOCK(SHA2(DATABASE(), 256))")

	if _, err := conn.ExecContext(ctx, ledger); err != nil {
		return err
	}
	entries, err := scripts.ReadDir(".")
	if err != nil {
		return err
	}
	for _, entry := range entries {
		name := entry.Name()
		var applied bool
		err := conn.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version=?)", name).Scan(&applied)
		if err != nil {
			return err
		}
		if applied {
			continue
		}
		body, err := scripts.ReadFile(name)
		if err != nil {
			return err
		}
		for _, statement := range strings.Split(string(body), ";") {
			if strings.TrimSpace(statement) == "" {
				continue
			}
			if _, err := conn.ExecContext(ctx, statement); err != nil {
				return fmt.Errorf("执行迁移 %s: %w", name, err)
			}
		}
		if _, err := conn.ExecContext(ctx, "INSERT INTO schema_migrations (version) VALUES (?)", name); err != nil {
			return err
		}
	}
	return nil
}
