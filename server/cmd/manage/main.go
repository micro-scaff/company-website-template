/*
Command manage 管理项目数据库的结构和管理员显式初始化。
*/
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/auth"
	"github.com/micro-scaff/company-website-template/server/internal/cms"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
	"github.com/micro-scaff/company-website-template/server/migrations"
)

/*
main 执行单次有时限的管理任务并报告结果。
*/
func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if err := run(ctx, os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

/*
run 在现有项目数据库执行非破坏性的一次性操作。
  - ctx 控制执行期限。
  - args 为命令参数，应包含 migrate、init 或 demo 之一。

返回参数、连接或操作错误。
*/
func run(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("用法: manage migrate | init | demo")
	}
	dsn := strings.TrimSpace(os.Getenv("DATABASE_DSN"))
	if dsn == "" {
		return errors.New("需要配置 DATABASE_DSN")
	}
	db, err := storage.Open(dsn)
	if err != nil {
		return errors.New("DATABASE_DSN 配置无效")
	}
	defer db.Close()

	switch args[0] {
	case "migrate":
		if err := migrations.Apply(ctx, db); err != nil {
			return err
		}
		fmt.Println("数据库迁移完成。")
	case "init":
		login := strings.TrimSpace(os.Getenv("ADMIN_LOGIN"))
		displayName := strings.TrimSpace(os.Getenv("ADMIN_DISPLAY_NAME"))
		password := os.Getenv("ADMIN_PASSWORD")
		if _, err := auth.Bootstrap(ctx, db, login, displayName, password); err != nil {
			return err
		}
		fmt.Println("管理员账号可用。")
	case "demo":
		var actor string
		err := db.QueryRowContext(ctx, "SELECT id FROM admin_users WHERE login_name=? AND role='admin' AND status='active'",
			strings.TrimSpace(os.Getenv("ADMIN_LOGIN"))).Scan(&actor)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("请先初始化 ADMIN_LOGIN 对应的管理员")
		}
		if err != nil {
			return err
		}
		if err := cms.Seed(ctx, db, actor); err != nil {
			return err
		}
		fmt.Println("三语示例初始化完成。")
	default:
		return errors.New("用法: manage migrate | init | demo")
	}
	return nil
}
