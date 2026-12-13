/*
Package storage 装配 MySQL 连接池，并提供事务内数据库操作的共用接口。
*/
package storage

import (
	"context"
	"database/sql"
	"time"

	"github.com/go-sql-driver/mysql"
)

/*
Queryer 允许读取操作使用数据库或当前事务，避免在事务内切换连接。
*/
type Queryer interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

/*
Open 创建带 UTC 时间解析及受限连接资源的连接池。
  - dsn 为 MySQL DSN。

返回数据库连接池及配置错误。调用方负责关闭连接池。
*/
func Open(dsn string) (*sql.DB, error) {
	settings, err := mysql.ParseDSN(dsn)
	if err != nil {
		return nil, err
	}
	settings.ParseTime = true
	settings.Loc = time.UTC
	settings.Timeout = 5 * time.Second
	settings.ReadTimeout = 10 * time.Second
	settings.WriteTimeout = 10 * time.Second
	if settings.Params == nil {
		settings.Params = make(map[string]string)
	}
	settings.Params["time_zone"] = "'+00:00'"
	connector, err := mysql.NewConnector(settings)
	if err != nil {
		return nil, err
	}
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(20)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(10 * time.Minute)
	return db, nil
}

/*
Audit 在现有事务写入不含业务正文的操作事件。
  - ctx 控制数据库请求。
  - q 使用当前写操作的连接或事务。
  - actor 是操作者账号 ID。
  - action 是动作代码。
  - kind 是操作对象类型。
  - id 是操作对象 ID。
  - requestID 是请求关联编号。

返回记录写入错误。
*/
func Audit(ctx context.Context, q Queryer, actor, action, kind, id, requestID string) error {
	const statement = "INSERT INTO audit_logs (actor_id,action,object_type,object_id,request_id) VALUES (?,?,?,?,?)"
	_, err := q.ExecContext(ctx, statement, actor, action, kind, id, requestID)
	return err
}
