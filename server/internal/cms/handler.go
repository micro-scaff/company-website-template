/*
本文件把 CMS 应用服务接入版本化的公开与管理 HTTP 路由。
*/
package cms

import (
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

type endpoint func(http.ResponseWriter, *http.Request) (any, error)

/*
Register 注册业务路由，并按接口要求应用权限保护。
  - mux 为 HTTP 路由器。
  - protect 根据管理员白名单封装会话与 CSRF 验证。
*/
func (service *Service) Register(mux *http.ServeMux, protect func(bool, http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /api/v1/public/languages", reply(http.StatusOK, service.publicLanguages))
	mux.HandleFunc("GET /api/v1/public/site", reply(http.StatusOK, service.publicSite))
	mux.HandleFunc("GET /api/v1/public/content/{kind}", reply(http.StatusOK, service.listPublic))
	mux.HandleFunc("GET /api/v1/public/content/{kind}/{id}", reply(http.StatusOK, service.getPublic))
	mux.HandleFunc("GET /api/v1/public/content/id/{id}", reply(http.StatusOK, service.getPublicByID))
	mux.HandleFunc("GET /api/v1/public/sitemap", reply(http.StatusOK, service.publicSitemap))
	mux.HandleFunc("GET /api/v1/admin/languages", protect(false, reply(http.StatusOK, service.adminLanguages)))
	mux.HandleFunc("GET /api/v1/admin/languages/template", protect(false, reply(http.StatusOK, service.dictionaryTemplate)))
	mux.HandleFunc("POST /api/v1/admin/languages", protect(true, reply(http.StatusCreated, service.createLanguage)))
	mux.HandleFunc("PUT /api/v1/admin/languages/{code}", protect(true, reply(http.StatusOK, service.updateLanguage)))
	mux.HandleFunc("PUT /api/v1/admin/languages/default", protect(true, reply(http.StatusOK, service.defaultLanguage)))
	mux.HandleFunc("GET /api/v1/admin/content/{kind}", protect(false, reply(http.StatusOK, service.listAdmin)))
	mux.HandleFunc("POST /api/v1/admin/content/{kind}", protect(false, reply(http.StatusCreated, service.createContent)))
	mux.HandleFunc("GET /api/v1/admin/content/{id}/drafts/{locale}", protect(false, reply(http.StatusOK, service.getDraft)))
	mux.HandleFunc("PUT /api/v1/admin/content/{id}/drafts/{locale}", protect(false, reply(http.StatusOK, service.putDraft)))
	mux.HandleFunc("GET /api/v1/admin/content/{id}/publications/{locale}", protect(false, reply(http.StatusOK, service.getHistory)))
	mux.HandleFunc("POST /api/v1/admin/content/{id}/publications/{locale}", protect(true, reply(http.StatusOK, service.postPublication)))
	mux.HandleFunc("POST /api/v1/admin/content/{id}/unpublish/{locale}", protect(true, reply(http.StatusOK, service.unpublish)))
	mux.HandleFunc("DELETE /api/v1/admin/content/{id}", protect(true, reply(http.StatusOK, service.deleteContent)))
}

/*
reply 将应用结果封装为 JSON，按一致规则转换未找到和业务失败。
  - status 为成功状态。
  - run 为实际路由处理函数。
*/
func reply(status int, run endpoint) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		result, err := run(w, r)
		if errors.Is(err, sql.ErrNoRows) {
			api.Fail(w, r, http.StatusNotFound, "not_found", "资源不存在或不可访问。", nil)
			return
		}
		if err != nil {
			api.RespondFailure(w, r, err)
			return
		}
		api.OK(w, r, status, result)
	}
}

/*
publicLanguages 返回参观者可选的运行语言。
  - _ 为不需直接写入的响应对象。
  - r 为语言查询请求。
*/
func (service *Service) publicLanguages(_ http.ResponseWriter, r *http.Request) (any, error) {
	return service.languageSet(r.Context(), true)
}

/*
publicSite 返回指定语言的品牌、导航、界面文字和首页模块。
  - _ 为不需直接写入的响应对象。
  - r 为站点查询请求。
*/
func (service *Service) publicSite(_ http.ResponseWriter, r *http.Request) (any, error) {
	return service.siteData(r.Context(), r.URL.Query().Get("locale"))
}

/*
listPublic 读取有效栏目下当前生效内容的分页。
  - _ 为不需直接写入的响应对象。
  - r 为公开列表请求。
*/
func (service *Service) listPublic(_ http.ResponseWriter, r *http.Request) (any, error) {
	kind := r.PathValue("kind")
	if kindSections[kind] == "" {
		return nil, sql.ErrNoRows
	}
	page, size, err := api.Pagination(r)
	if err != nil {
		return nil, err
	}
	query := r.URL.Query()
	return service.publicList(r.Context(), kind, query.Get("locale"), query.Get("categoryId"), page, size)
}

/*
getPublic 读取当前语言可公开访问的内容详情。
  - _ 为不需直接写入的响应对象。
  - r 为公开详情请求。
*/
func (service *Service) getPublic(_ http.ResponseWriter, r *http.Request) (any, error) {
	kind := r.PathValue("kind")
	if kind != "page" && kindSections[kind] == "" {
		return nil, sql.ErrNoRows
	}
	return PublicContent(r.Context(), service.DB, kind, r.PathValue("id"), r.URL.Query().Get("locale"))
}

/*
getPublicByID 按稳定 ID 解析公共业务内容类型并读取当前公开版本。
  - _ 为不需直接写入的响应对象。
  - r 为包含稳定 ID 和目标语言的公开详情请求。
*/
func (service *Service) getPublicByID(_ http.ResponseWriter, r *http.Request) (any, error) {
	id := r.PathValue("id")
	kind, _, err := item(r.Context(), service.DB, id, false)
	if err != nil {
		return nil, err
	}
	if !slices.Contains([]string{"page", "service", "product", "article", "job"}, kind) {
		return nil, sql.ErrNoRows
	}
	return PublicContent(r.Context(), service.DB, kind, id, r.URL.Query().Get("locale"))
}

/*
publicSitemap 返回当前已发布的页面清单。
  - _ 为不需直接写入的响应对象。
  - r 为站点地图请求。
*/
func (service *Service) publicSitemap(_ http.ResponseWriter, r *http.Request) (any, error) {
	entries, err := service.sitemap(r.Context())
	return map[string]any{"entries": entries}, err
}

/*
adminLanguages 返回可用于后台准备翻译的全部作业语言。
  - _ 为不需直接写入的响应对象。
  - r 为管理接口请求。
*/
func (service *Service) adminLanguages(_ http.ResponseWriter, r *http.Request) (any, error) {
	return service.languageSet(r.Context(), false)
}

/*
dictionaryTemplate 读取内置的基础界面词典，供空站或尚无字典的语言编辑时填充。
  - _ 为不需直接写入的响应对象。
  - r 为后台词典模板请求，locale 未知或省略时提供简体中文模板。
*/
func (service *Service) dictionaryTemplate(_ http.ResponseWriter, r *http.Request) (any, error) {
	requested := r.URL.Query().Get("locale")
	selected := "zh-CN"
	for _, language := range demoLanguages {
		if strings.EqualFold(language.Code, requested) {
			selected = language.Code
			break
		}
	}
	return demoDictionary(selected)
}

/*
createLanguage 添加预设语言或新的可扩展语言。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) createLanguage(w http.ResponseWriter, r *http.Request) (any, error) {
	var input Language
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	err := service.saveLanguage(r.Context(), input, true, api.User(r).ID, api.RequestID(r))
	return input, err
}

/*
updateLanguage 修改目标语言显示设置及语言状态。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) updateLanguage(w http.ResponseWriter, r *http.Request) (any, error) {
	var input Language
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	code := r.PathValue("code")
	if input.Code != "" && input.Code != code {
		return nil, &api.Error{Status: http.StatusConflict, Code: "immutable_locale", Message: "不能修改语言标识。"}
	}
	input.Code = code
	err := service.saveLanguage(r.Context(), input, false, api.User(r).ID, api.RequestID(r))
	return input, err
}

/*
defaultLanguage 设置当前启用语言为站点默认语言。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) defaultLanguage(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Locale string `json:"locale"`
	}
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if err := service.setDefault(r.Context(), input.Locale, api.User(r).ID, api.RequestID(r)); err != nil {
		return nil, err
	}
	return service.languageSet(r.Context(), false)
}

/*
listAdmin 返回目标内容类型、语言及筛选条件的分页列表。
  - _ 为不需直接写入的响应对象。
  - r 为后台操作请求。
*/
func (service *Service) listAdmin(_ http.ResponseWriter, r *http.Request) (any, error) {
	page, size, err := api.Pagination(r)
	if err != nil {
		return nil, err
	}
	query := r.URL.Query()
	locale := query.Get("locale")
	if locale == "" {
		languages, err := service.languageSet(r.Context(), false)
		if err != nil {
			return nil, err
		}
		locale = languages.DefaultLocale
	}
	return service.adminList(r.Context(), r.PathValue("kind"), locale, query.Get("q"), query.Get("key"), query.Get("status"), page, size)
}

/*
createContent 创建可录入多语言草稿的稳定内容标识。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已认证的后台请求。
*/
func (service *Service) createContent(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Key string `json:"key"`
	}
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	return service.createItem(r.Context(), r.PathValue("kind"), input.Key, api.User(r), api.RequestID(r))
}

/*
getDraft 返回指定语言的草稿及已发布内容参考。
  - _ 为不需直接写入的响应对象。
  - r 为已认证的后台请求。
*/
func (service *Service) getDraft(_ http.ResponseWriter, r *http.Request) (any, error) {
	return service.readDraft(r.Context(), r.PathValue("id"), r.PathValue("locale"))
}

/*
putDraft 保存指定语言的新草稿版本。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已认证的后台请求。
*/
func (service *Service) putDraft(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Revision *int     `json:"revision"`
		Payload  *Payload `json:"payload"`
	}
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	if input.Revision == nil || *input.Revision < 0 || input.Payload == nil {
		return nil, &api.Error{Status: http.StatusBadRequest, Code: "invalid_draft", Message: "保存需要指定当前草稿版本和内容。"}
	}
	return service.saveDraft(r.Context(), r.PathValue("id"), r.PathValue("locale"), *input.Revision, *input.Payload, api.User(r), api.RequestID(r))
}

/*
getHistory 返回指定内容指定语言的全部发布快照。
  - _ 为不需直接写入的响应对象。
  - r 为已认证的后台请求。
*/
func (service *Service) getHistory(_ http.ResponseWriter, r *http.Request) (any, error) {
	return service.history(r.Context(), r.PathValue("id"), r.PathValue("locale"))
}

/*
postPublication 发布管理员选定的草稿版本。
  - w 为 JSON 请求大小限制所使用的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) postPublication(w http.ResponseWriter, r *http.Request) (any, error) {
	var input struct {
		Revision int `json:"revision"`
	}
	if err := api.Decode(w, r, &input); err != nil {
		return nil, err
	}
	return service.publish(r.Context(), r.PathValue("id"), r.PathValue("locale"), input.Revision,
		r.Header.Get("Idempotency-Key"), api.User(r).ID, api.RequestID(r))
}

/*
unpublish 下架该内容的指定语言。
  - _ 为不需直接写入的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) unpublish(_ http.ResponseWriter, r *http.Request) (any, error) {
	err := service.changeVisibility(r.Context(), r.PathValue("id"), r.PathValue("locale"), false, api.User(r).ID, api.RequestID(r))
	return nil, err
}

/*
deleteContent 逻辑删除内容及其所有语言的公开可见性。
  - _ 为不需直接写入的响应对象。
  - r 为已授权的管理员请求。
*/
func (service *Service) deleteContent(_ http.ResponseWriter, r *http.Request) (any, error) {
	err := service.changeVisibility(r.Context(), r.PathValue("id"), "", true, api.User(r).ID, api.RequestID(r))
	return nil, err
}
