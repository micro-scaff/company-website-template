/*
本文件处理栅格图片上传以及公开和草稿图片的读取。
*/
package engagement

import (
	"bytes"
	"crypto/rand"
	"database/sql"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/cms"
	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

type media struct {
	ID       string `json:"id"`
	MimeType string `json:"mimeType"`
	Size     int    `json:"size"`
	Width    int    `json:"width"`
	Height   int    `json:"height"`
}

/*
listMedia 提供受保护的图片引用选择列表。
  - w 写入分页对象。
  - r 提供分页条件和已授权的会话。
*/
func (s *Service) listMedia(w http.ResponseWriter, r *http.Request) {
	page, pageSize, err := api.Pagination(r)
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	var total int
	if err := s.db.QueryRowContext(r.Context(), "SELECT COUNT(*) FROM media_assets").Scan(&total); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	rows, err := s.db.QueryContext(r.Context(), `SELECT id,mime_type,size,width,height FROM media_assets
		ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`, pageSize, (page-1)*pageSize)
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	defer rows.Close()
	items := make([]media, 0)
	for rows.Next() {
		var item media
		if err := rows.Scan(&item.ID, &item.MimeType, &item.Size, &item.Width, &item.Height); err != nil {
			api.RespondFailure(w, r, err)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	api.OK(w, r, http.StatusOK, api.Page[media]{Items: items, Page: page, PageSize: pageSize, Total: total})
}

/*
uploadMedia 验证图片体积、格式和像素后写入私有目录并登记媒体记录。
  - w 写入响应。
  - r 提供 multipart 图片与已验证的会话。
*/
func (s *Service) uploadMedia(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, s.uploadBytes+64*1024)
	multipart, err := r.MultipartReader()
	if err != nil {
		api.Fail(w, r, http.StatusBadRequest, "invalid_upload", "请选择要上传的图片", nil)
		return
	}
	part, err := multipart.NextPart()
	if err != nil || part.FormName() != "file" || part.FileName() == "" {
		api.Fail(w, r, http.StatusBadRequest, "invalid_upload", "请选择要上传的图片", nil)
		return
	}
	defer part.Close()
	content, err := io.ReadAll(io.LimitReader(part, s.uploadBytes+1))
	if int64(len(content)) > s.uploadBytes {
		api.Fail(w, r, http.StatusRequestEntityTooLarge, "upload_too_large", "图片超过上传大小限制", nil)
		return
	}
	if err != nil {
		api.Fail(w, r, http.StatusBadRequest, "invalid_upload", "图片上传中断", nil)
		return
	}
	info, format, err := image.DecodeConfig(bytes.NewReader(content))
	if err != nil || info.Width < 1 || info.Height < 1 || info.Width > 6000 || info.Height > 6000 || info.Width*info.Height > 20_000_000 {
		api.Fail(w, r, http.StatusUnprocessableEntity, "invalid_image", "需要有效的 PNG、JPEG 或 GIF 图片，最大 2000 万像素", nil)
		return
	}
	if _, _, err := image.Decode(bytes.NewReader(content)); err != nil {
		api.Fail(w, r, http.StatusUnprocessableEntity, "invalid_image", "图片文件无法完整读取", nil)
		return
	}
	mimeType := "image/" + format
	asset := media{ID: rand.Text(), MimeType: mimeType, Size: len(content), Width: info.Width, Height: info.Height}
	filename := filepath.Join(s.mediaRoot, asset.ID)
	file, err := os.OpenFile(filename, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o640)
	if err != nil {
		api.Fail(w, r, http.StatusInternalServerError, "upload_failed", "无法保存图片，请重试", nil)
		return
	}
	saved := false
	defer func() {
		if !saved {
			_ = os.Remove(filename)
		}
	}()
	_, writeErr := file.Write(content)
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		api.Fail(w, r, http.StatusInternalServerError, "upload_failed", "无法保存图片，请重试", nil)
		return
	}
	_, err = s.db.ExecContext(r.Context(), `INSERT INTO media_assets
		(id, storage_key, mime_type, size, width, height, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		asset.ID, asset.ID, asset.MimeType, asset.Size, asset.Width, asset.Height, api.User(r).ID)
	if err != nil {
		api.Fail(w, r, http.StatusInternalServerError, "upload_failed", "无法登记图片，请重试", nil)
		return
	}
	saved = true
	api.OK(w, r, http.StatusCreated, asset)
}

/*
readPublicMedia 确认图片仍由公开可见的内容引用，再返回私有目录中的图片。
  - w 写入响应。
  - r 提供媒体 ID。
*/
func (s *Service) readPublicMedia(w http.ResponseWriter, r *http.Request) {
	visible, err := cms.MediaPublic(r.Context(), s.db, r.PathValue("id"))
	if err != nil {
		api.Fail(w, r, http.StatusServiceUnavailable, "media_unavailable", "图片暂时无法读取", nil)
		return
	}
	if !visible {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到图片", nil)
		return
	}
	s.readMedia(w, r)
}

/*
readMedia 依据媒体记录读取图片。调用方负责先检查会话或公开可见性。
  - w 写入响应。
  - r 提供媒体 ID 与范围请求信息。
*/
func (s *Service) readMedia(w http.ResponseWriter, r *http.Request) {
	var storageKey, mimeType string
	err := s.db.QueryRowContext(r.Context(), "SELECT storage_key, mime_type FROM media_assets WHERE id = ?", r.PathValue("id")).Scan(&storageKey, &mimeType)
	if errors.Is(err, sql.ErrNoRows) {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到图片", nil)
		return
	}
	if err != nil || filepath.Base(storageKey) != storageKey {
		api.Fail(w, r, http.StatusServiceUnavailable, "media_unavailable", "图片暂时无法读取", nil)
		return
	}
	file, err := os.Open(filepath.Join(s.mediaRoot, storageKey))
	if err != nil {
		api.Fail(w, r, http.StatusServiceUnavailable, "media_unavailable", "图片暂时无法读取", nil)
		return
	}
	defer file.Close()
	w.Header().Set("Content-Type", mimeType)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, storageKey, time.Time{}, file)
}
