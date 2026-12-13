/*
本文件生成受保护的 Excel 留资导出，并以文本单元格写入访客输入。
*/
package engagement

import (
	"archive/zip"
	"bufio"
	"context"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

const sheetStart = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`

var workbookParts = []struct {
	path string
	xml  string
}{
	{"[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`},
	{"_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
	{"xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="留资" sheetId="1" r:id="rId1"/></sheets></workbook>`},
	{"xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`},
}

/*
exportLeads 生成指定类型与筛选条件的 Excel 文件，并写入操作者及行数审计。
  - w 写入受保护的文件响应或 JSON 错误。
  - r 提供当前管理员、查询条件及留资类型。
*/
func (s *Service) exportLeads(w http.ResponseWriter, r *http.Request) {
	kind := r.PathValue("type")
	if leadSections[kind] == "" {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到留资类型", nil)
		return
	}
	filter, err := buildLeadFilter(r)
	if err != nil {
		api.Fail(w, r, http.StatusBadRequest, "invalid_filter", err.Error(), nil)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	items, err := queryLeads(ctx, s.db, filter, s.exportRows+1, 0)
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	if len(items) > s.exportRows {
		_ = s.auditExport(ctx, r, kind, "limit_exceeded")
		api.Fail(w, r, http.StatusUnprocessableEntity, "export_limit", "匹配数量超过单次导出上限，请缩小筛选范围", nil)
		return
	}
	file, err := os.CreateTemp("", "company-leads-*.xlsx")
	if err != nil {
		_ = s.auditExport(ctx, r, kind, "file_error")
		leadUnavailable(w, r)
		return
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if err := writeWorkbook(ctx, file, kind, items); err != nil {
		_ = s.auditExport(ctx, r, kind, "file_error")
		leadUnavailable(w, r)
		return
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		_ = s.auditExport(ctx, r, kind, "file_error")
		leadUnavailable(w, r)
		return
	}
	if err := s.auditExport(ctx, r, kind, "prepared:"+strconv.Itoa(len(items))); err != nil {
		leadUnavailable(w, r)
		return
	}
	filename := "leads-" + kind + "-" + time.Now().UTC().Format("2006-01-02") + ".xlsx"
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, filename, time.Time{}, file)
}

/*
auditExport 记录导出类型、操作者与处理结果，保留生成行数和请求编号。
  - ctx 限制写入时长。
  - r 持有已验证的操作者与请求编号。
  - kind 是留资类型。
  - result 为固定结果码，成功时包含生成行数。

返回数据库写入错误。
*/
func (s *Service) auditExport(ctx context.Context, r *http.Request, kind, result string) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO audit_logs (actor_id,action,object_type,object_id,request_id,result)
		VALUES (?, 'export', 'lead', ?, ?, ?)`, api.User(r).ID, kind, api.RequestID(r), result)
	return err
}

/*
writeWorkbook 将留资记录写为只有一个工作表的 OOXML 文件。
  - ctx 允许取消生成。
  - out 是私有临时文件或测试读取器。
  - kind 决定导出列。
  - records 为已稳定排序的筛选结果。

返回生成或写入错误。
*/
func writeWorkbook(ctx context.Context, out io.Writer, kind string, records []leadRecord) error {
	book := zip.NewWriter(out)
	for _, part := range workbookParts {
		file, err := book.Create(part.path)
		if err != nil {
			return err
		}
		if _, err := io.WriteString(file, part.xml); err != nil {
			return err
		}
	}
	sheet, err := book.Create("xl/worksheets/sheet1.xml")
	if err != nil {
		return err
	}
	buffer := bufio.NewWriter(sheet)
	if _, err := buffer.WriteString(sheetStart); err != nil {
		return err
	}
	columns := []string{"提交编号", "提交时间（UTC）", "语言", "来源页面", "姓名", "手机号", "邮箱"}
	switch kind {
	case "consultation":
		columns = append(columns, "公司", "国家或地区", "关联业务或产品", "需求描述")
	case "partnership":
		columns = append(columns, "公司", "国家或地区", "关联内容", "合作意向", "补充说明")
	case "application":
		columns = append(columns, "国家或地区", "应聘岗位", "个人介绍或补充说明")
	}
	if err := writeSheetRow(buffer, 1, columns); err != nil {
		return err
	}
	for index, item := range records {
		if err := ctx.Err(); err != nil {
			return err
		}
		values := []string{item.ID, item.CreatedAt.UTC().Format(time.RFC3339Nano), item.Locale, item.SourcePath, item.Name, item.Phone, item.Email}
		switch kind {
		case "consultation":
			values = append(values, item.Company, item.Country, item.RelatedID, item.Message)
		case "partnership":
			values = append(values, item.Company, item.Country, item.RelatedID, item.Intent, item.Message)
		case "application":
			values = append(values, item.Country, item.RelatedID, item.Message)
		}
		if err := writeSheetRow(buffer, index+2, values); err != nil {
			return err
		}
	}
	if _, err := buffer.WriteString(`</sheetData></worksheet>`); err != nil {
		return err
	}
	if err := buffer.Flush(); err != nil {
		return err
	}
	return book.Close()
}

/*
writeSheetRow 写入由纯文本单元格组成的一行，保留手机号、编号和空白。
  - out 是工作表 XML 的目标。
  - number 是从 1 开始的行号。
  - values 依工作表列顺序排列。

返回首次写入失败。
*/
func writeSheetRow(out io.Writer, number int, values []string) error {
	if _, err := fmt.Fprintf(out, `<row r="%d">`, number); err != nil {
		return err
	}
	for index, value := range values {
		if _, err := fmt.Fprintf(out, `<c r="%c%d" t="inlineStr"><is><t xml:space="preserve">`, 'A'+index, number); err != nil {
			return err
		}
		if err := xml.EscapeText(out, []byte(value)); err != nil {
			return err
		}
		if _, err := io.WriteString(out, `</t></is></c>`); err != nil {
			return err
		}
	}
	_, err := io.WriteString(out, `</row>`)
	return err
}
