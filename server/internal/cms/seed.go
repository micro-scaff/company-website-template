/*
本文件为新建站点显式初始化三语虚构业务内容和基础界面词典。
*/
package cms

import (
	"context"
	"crypto/rand"
	"database/sql"
	"embed"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

//go:embed seed_data/*.json
var seedDictionaries embed.FS

type demoText [3]string

type demoEntry struct {
	kind    string
	key     string
	title   demoText
	summary demoText
	body    demoText
	fields  map[string]demoText
}

var demoLanguages = []Language{
	{Code: "zh-CN", DisplayName: "简体中文", SortOrder: 10},
	{Code: "en", DisplayName: "English", SortOrder: 20},
	{Code: "es", DisplayName: "Español", SortOrder: 30},
}

var demoCompany = demoText{"弧线示例企业", "Arc Demo Company", "Empresa de ejemplo Arco"}

var demoEntries = []demoEntry{
	{kind: "category", key: "demo-company-news", title: demoText{"企业动态", "Company updates", "Actualidad de la empresa"}},
	{kind: "service", key: "demo-workshops", title: demoText{"协作工作坊", "Collaboration workshops", "Talleres de colaboración"},
		summary: demoText{"帮助团队梳理共同目标、职责和协作流程。", "Align teams on common goals, responsibilities, and ways of working.", "Alineamos equipos en objetivos, responsabilidades y formas de trabajar."},
		body:    demoText{"从团队访谈开始，梳理当前障碍，通过共同设计工作流程形成可追踪的行动计划。", "We start with team interviews, identify obstacles, and design a shared workflow and action plan.", "Empezamos con entrevistas, identificamos obstáculos y diseñamos un flujo de trabajo y un plan común."},
		fields: map[string]demoText{
			"audience":  {"正在建立跨职能协作流程的团队", "Teams building cross-functional workflows", "Equipos que desarrollan procesos interdepartamentales"},
			"standards": {"工作坊后提供结果纪要和行动清单", "Session notes and an action list after the workshop", "Resumen y lista de acciones tras el taller"},
		}},
	{kind: "service", key: "demo-research", title: demoText{"用户研究", "User research", "Investigación de usuarios"},
		summary: demoText{"通过访谈与观察梳理实际问题。", "Identify practical needs through interviews and observation.", "Identificamos necesidades mediante entrevistas y observación."},
		body:    demoText{"明确研究问题后制定招募与访谈计划，最终整理发现、证据和建议。", "We define research questions, plan interviews, and summarize findings and evidence.", "Definimos las preguntas, planificamos entrevistas y resumimos los hallazgos y las evidencias."}},
	{kind: "product", key: "demo-planning-kit", title: demoText{"计划工具包", "Planning toolkit", "Kit de planificación"},
		summary: demoText{"包含目标拆解、任务分工和复盘模板。", "Templates for goals, assignments, and retrospectives.", "Plantillas de objetivos, asignación y retrospectivas."},
		body:    demoText{"可根据不同项目调整模板，记录里程碑、职责与交付进度。", "Adapt the templates to record milestones, responsibilities, and progress for each project.", "Adapta las plantillas para registrar hitos, responsabilidades y avances de cada proyecto."},
		fields:  map[string]demoText{"priceMode": {"inquiry", "inquiry", "inquiry"}, "showPrice": {"true", "true", "true"}, "deliverables": {"三套可编辑模板", "Three editable templates", "Tres plantillas editables"}}},
	{kind: "article", key: "demo-workflow-notes", title: demoText{"如何启动团队协作计划", "Starting a collaboration plan", "Cómo iniciar un plan de colaboración"},
		summary: demoText{"从确定共同目标到安排首次复盘。", "From agreeing on a goal to scheduling your first review.", "Desde acordar un objetivo hasta programar la primera revisión."},
		body:    demoText{"请团队先写下希望共同完成的目标，并为每项工作指定负责人。每周记录进展与阻碍，在第一次复盘时调整计划。", "Write down a shared goal and assign an owner to each item. Review progress and blockers weekly, and update the plan at the first review.", "Anota un objetivo común y asigna a cada tarea una persona responsable. Revisa los avances y obstáculos cada semana, y actualiza el plan en la primera reunión."},
		fields:  map[string]demoText{"publishedDate": {"2026-12-13", "2026-12-13", "2026-12-13"}}},
	{kind: "job", key: "demo-project-coordinator", title: demoText{"项目协调员", "Project coordinator", "Coordinación de proyectos"},
		summary: demoText{"协调项目进度、沟通与资料管理。", "Coordinate project schedules, communication, and documentation.", "Coordina plazos, comunicación y documentación de proyectos."},
		body:    demoText{"该岗位为模板验收示例。可填写应聘登记表体验投递流程。", "This role is for template testing. Use the application form to try the process.", "Este puesto es de prueba. Usa el formulario de candidatura para probar el proceso."},
		fields: map[string]demoText{
			"location":          {"远程", "Remote", "Remoto"},
			"applyInstructions": {"填写登记表并留下联系方式。", "Complete the application form and provide your contact details.", "Completa el formulario e indica tus datos de contacto."},
		}},
	{kind: "page", key: "about", title: demoText{"关于弧线示例企业", "About Arc Demo Company", "Sobre Empresa de ejemplo Arco"},
		body: demoText{"弧线是一家用于演示的虚构企业。示例内容展示如何通过团队研究、计划和协作改进工作。", "Arc is a fictitious company. This example shows how research, planning, and collaboration can improve teamwork.", "Arco es una empresa ficticia. El ejemplo muestra cómo la investigación, la planificación y la colaboración mejoran el trabajo en equipo."},
		fields: map[string]demoText{
			"mission": {"让团队协作更容易理解和改进。", "Make teamwork easier to understand and improve.", "Facilitar la comprensión y mejora del trabajo en equipo."},
			"vision":  {"帮助团队建立可持续的工作方式。", "Help teams build sustainable ways of working.", "Ayudar a los equipos a trabajar de forma sostenible."},
		}},
	{kind: "page", key: "contact", title: demoText{"联系我们", "Contact us", "Contacto"},
		body: demoText{"请描述需要解决的问题，或通过示例联系方式了解站点布局。", "Describe what you need or review the sample contact details to see how the page works.", "Describe lo que necesitas o consulta los datos de ejemplo para ver cómo funciona la página."}},
	{kind: "page", key: "partners", title: demoText{"合作申请", "Partnerships", "Colaboración"},
		body: demoText{"欢迎对团队研究、产品实施和跨地区服务感兴趣的伙伴。提交申请后，运营人员可在后台查看登记。", "We welcome partners interested in research, implementation, and regional services. Submissions appear in the admin workspace.", "Damos la bienvenida a socios interesados en la investigación, la implantación y los servicios regionales. Las solicitudes aparecen en el panel de gestión."}},
	{kind: "page", key: "careers", title: demoText{"职业机会", "Careers", "Empleo"},
		body: demoText{"查看示例岗位，通过登记表体验应聘流程。", "Browse sample roles and try the application process.", "Consulta los puestos de ejemplo y prueba el proceso de candidatura."}},
}

/*
RequiredUIKeys 返回启用新语言前必须具备的基础界面词条路径。
*/
func RequiredUIKeys() []string {
	dictionary, err := demoDictionary("zh-CN")
	if err != nil {
		panic(fmt.Sprintf("嵌入的简体中文示例词典无法读取: %v", err))
	}
	flat := make(map[string]string)
	if !flattenDictionary(dictionary, "", flat, 0) {
		panic("嵌入的简体中文示例词典结构无效")
	}
	keys := make([]string, 0, len(flat))
	for key := range flat {
		if !strings.HasPrefix(key, "Descriptions.") {
			keys = append(keys, key)
		}
	}
	slices.Sort(keys)
	return keys
}

/*
demoDictionary 读取随服务分发的基础界面词典。
  - locale 为示例站点语言。

返回词典或读取错误。
*/
func demoDictionary(locale string) (map[string]any, error) {
	data, err := seedDictionaries.ReadFile("seed_data/" + locale + ".json")
	if err != nil {
		return nil, err
	}
	var dictionary map[string]any
	err = json.Unmarshal(data, &dictionary)
	return dictionary, err
}

/*
Seed 在一个事务内为尚未配置的站点添加虚构内容。重复执行或已有业务数据时保持现状。
  - ctx 控制数据库操作。
  - db 为迁移完成后的站点数据库。
  - actor 为运行初始化的管理员 ID。

返回初始化或事务提交错误。
*/
func Seed(ctx context.Context, db *sql.DB, actor string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var defaultLocale sql.NullString
	if err := tx.QueryRowContext(ctx, "SELECT default_locale FROM site_runtime WHERE id=1 FOR UPDATE").Scan(&defaultLocale); err != nil {
		return err
	}
	var configured bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM languages WHERE code<>'und') OR EXISTS(SELECT 1 FROM content_items)`).Scan(&configured); err != nil {
		return err
	}
	if defaultLocale.Valid || configured {
		return nil
	}
	for _, language := range demoLanguages {
		if _, err := tx.ExecContext(ctx, `INSERT INTO languages (code,display_name,enabled,sort_order,direction) VALUES (?,?,TRUE,?,'ltr')`,
			language.Code, language.DisplayName, language.SortOrder); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, "UPDATE site_runtime SET default_locale=?,revision=revision+1 WHERE id=1", demoLanguages[0].Code); err != nil {
		return err
	}
	if err := seedSite(ctx, tx, actor); err != nil {
		return err
	}
	return tx.Commit()
}

/*
seedSite 建立固定页面、栏目、示例条目和每种语言的对应快照。
  - ctx 为初始化上下文。
  - tx 是本次种子事务。
  - actor 为管理员 ID。

遇到第一个写入错误时返回。
*/
func seedSite(ctx context.Context, tx *sql.Tx, actor string) error {
	items := make(map[string]string)
	entries := append(slices.Clone(demoEntries), demoEntry{kind: "page", key: "home"},
		demoEntry{kind: "site_config", key: "global"}, demoEntry{kind: "site_config", key: "site"}, demoEntry{kind: "ui_dictionary", key: "default"})
	for _, entry := range entries {
		id := rand.Text()
		if _, err := tx.ExecContext(ctx, `INSERT INTO content_items (id,kind,stable_key) VALUES (?,?,?)`, id, entry.kind, entry.key); err != nil {
			return err
		}
		items[entry.key] = id
	}
	if err := seedSnapshot(ctx, tx, actor, items["global"], "und", Payload{Navigation: defaultNavigation()}); err != nil {
		return err
	}
	for index, language := range demoLanguages {
		dictionary, err := demoDictionary(language.Code)
		if err != nil {
			return err
		}
		for _, entry := range entries {
			if entry.key == "global" {
				continue
			}
			payload := demoPayload(entry, index, dictionary, items)
			if err := validatePayload(entry.kind, entry.key, payload, true); err != nil {
				return fmt.Errorf("示例内容 %s/%s 校验失败: %w", language.Code, entry.key, err)
			}
			if err := seedSnapshot(ctx, tx, actor, items[entry.key], language.Code, payload); err != nil {
				return err
			}
		}
	}
	return nil
}

/*
demoPayload 组装特定语言的示例条目及其稳定内容关联。
  - entry 是示例内容定义。
  - index 是 zh-CN、en、es 的顺序索引。
  - dictionary 是当前语言的界面词典。
  - items 将稳定键映射到本次初始化中的内容 ID。

返回待同时写入草稿与首次发布的 payload。
*/
func demoPayload(entry demoEntry, index int, dictionary map[string]any, items map[string]string) Payload {
	fields := make(map[string]string, len(entry.fields))
	for name, caption := range entry.fields {
		fields[name] = caption[index]
	}
	payload := Payload{Title: entry.title[index], Summary: entry.summary[index], Body: entry.body[index], Fields: fields, Open: entry.kind == "job"}
	switch entry.key {
	case "site":
		payload.Title = demoCompany[index]
		payload.Fields = map[string]string{
			"companyName":  demoCompany[index],
			"primaryColor": "#176F71",
			"email":        "hello@arc-demo.example.invalid",
			"address":      (demoText{"示例市弧线大道 100 号", "100 Arc Avenue, Sample City", "Avenida Arco 100, Ciudad de Ejemplo"})[index],
			"copyright":    "© 2026 " + demoCompany[index],
		}
		if pages, ok := dictionary["Pages"].(map[string]any); ok {
			payload.Navigation = defaultNavigation()
			for index := range payload.Navigation {
				payload.Navigation[index].Label, _ = pages[payload.Navigation[index].Key].(string)
			}
		}
	case "default":
		payload.Dictionary = dictionary
	case "home":
		payload.Title = demoCompany[index]
		payload.Summary = (demoText{"企业网站的三语示例，涵盖业务、产品和团队协作。", "A multilingual example site for company services, products, and collaboration.", "Ejemplo multilingüe de un sitio de servicios, productos y colaboración."})[index]
		payload.Modules = demoHome(index, payload.Title, payload.Summary, items)
	case "demo-workflow-notes":
		payload.CategoryID = items["demo-company-news"]
	case "demo-research":
		payload.SortOrder = 20
	}
	return payload
}

/*
demoHome 提供示例首页中的预设模块和链接。
  - index 是当前语言索引。
  - title、summary 为首页的标题与摘要。
  - items 提供当前站点的关联业务标识。

返回可独立调整顺序和开关的模块。
*/
func demoHome(index int, title, summary string, items map[string]string) []Module {
	return []Module{
		{ID: "intro", Type: "banner", Title: title, Body: summary, SortOrder: 10, Enabled: true,
			LinkLabel: (demoText{"查看业务", "View services", "Ver servicios"})[index], Href: "/services"},
		{ID: "services", Type: "services", Title: (demoText{"业务介绍", "Our services", "Nuestros servicios"})[index], SortOrder: 20, Enabled: true,
			Items: []ModuleItem{{ContentID: items["demo-workshops"]}, {ContentID: items["demo-research"]}}},
		{ID: "positioning", Type: "positioning", Title: (demoText{"让协作更清晰", "Make collaboration clearer", "Una colaboración más clara"})[index], SortOrder: 30, Enabled: true,
			Body: (demoText{"帮助团队把共同目标转为可执行的计划。", "Help teams turn shared goals into workable plans.", "Ayudamos a convertir objetivos comunes en planes de trabajo."})[index]},
		{ID: "process", Type: "process", Title: (demoText{"服务流程", "How we work", "Cómo trabajamos"})[index], SortOrder: 40, Enabled: true,
			Items: []ModuleItem{
				{Title: (demoText{"梳理目标", "Clarify goals", "Aclarar objetivos"})[index]},
				{Title: (demoText{"制定计划", "Create a plan", "Crear un plan"})[index]},
				{Title: (demoText{"回顾进展", "Review progress", "Revisar el avance"})[index]},
			}},
		{ID: "advantage", Type: "advantages", Title: (demoText{"从实际问题出发", "Start with real problems", "Partimos de problemas reales"})[index], SortOrder: 50, Enabled: true,
			Body: (demoText{"工作安排明确到负责人与时间，并可在每次复盘后调整。", "Give each task an owner and a date, and adapt the plan after each review.", "Asignamos responsables y fechas, y adaptamos el plan después de cada revisión."})[index]},
		{ID: "partners", Type: "cooperation", Title: (demoText{"合作模式", "Partnerships", "Colaboración"})[index], SortOrder: 60, Enabled: true,
			LinkLabel: (demoText{"了解如何合作", "Explore partnerships", "Ver opciones de colaboración"})[index], Href: "/partners"},
		{ID: "contact", Type: "consultation", Title: (demoText{"快速咨询", "Talk to us", "Hablemos"})[index], SortOrder: 70, Enabled: true,
			LinkLabel: (demoText{"联系我们", "Contact us", "Contactar"})[index], Href: "/contact?source=home#consultation"},
	}
}

/*
seedSnapshot 建立首次草稿、不可变发布记录以及当前生效指向。
  - ctx、tx 为示例站点的数据库事务。
  - actor、item、locale 分别标识操作者、内容和语言。
  - payload 是已经校验的内容。

返回数据库写入错误。
*/
func seedSnapshot(ctx context.Context, tx *sql.Tx, actor, item, locale string, payload Payload) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO content_drafts (id,item_id,locale,payload,revision,updated_by) VALUES (?,?,?,?,1,?)`,
		rand.Text(), item, locale, data, actor); err != nil {
		return err
	}
	var category any
	if payload.CategoryID != "" {
		category = payload.CategoryID
	}
	publication := rand.Text()
	if _, err = tx.ExecContext(ctx, `INSERT INTO content_publications (id,item_id,locale,draft_revision,snapshot,sort_order,category_id,is_open,published_by)
		VALUES (?,?,?,1,?,?,?,?,?)`, publication, item, locale, data, payload.SortOrder, category, payload.Open, actor); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO publication_heads (item_id,locale,publication_id,visibility) VALUES (?,?,?,TRUE)`, item, locale, publication); err != nil {
		return err
	}
	for _, module := range payload.Modules {
		for _, entry := range module.Items {
			if entry.ContentID != "" {
				if _, err := tx.ExecContext(ctx, `INSERT INTO publication_refs (publication_id,target_item_id) VALUES (?,?)`, publication, entry.ContentID); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
