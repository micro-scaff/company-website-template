/**
 * 维护三种留资的筛选、详情和管理员 Excel 下载入口。
 */
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { downloadExport, messageFor, query } from '../api'
import { leadTypes } from '../model'
import type { Lead, LeadType, Page, Session } from '../model'
import { followLink } from '../navigation'
import { Feedback, Field, Pagination, TableRegion } from '../ui'
import { timestamp, useLoad } from '../resources'
import { useConfirmation } from '../use-confirmation'

const initial = { from: '', to: '', q: '' }

/**
 * 将标记为 UTC 的本地日期输入转成 API 使用的时间串。
 * @param text 日期输入值。
 * @returns ISO 8601 UTC 值或空字符串。
 */
function utcInput(text: string): string {
  if (!text) return ''
  return new Date(`${text}Z`).toISOString()
}

/**
 * 显示单条留资的联系方式、来源及文本信息。
 * @param props 留资类型、项目编号和返回方法。
 * @returns 留资详情面板。
 */
function LeadDetail({ type, id, navigate }: { type: LeadType; id: string; navigate: (path: string) => void }) {
  const state = useLoad<Lead>(`/leads/${type}/${encodeURIComponent(id)}`)
  const lead = state.data
  return <div className="admin-page workspace-flow">
    <div><a className="button-link workspace-back-link" href={`/admin/leads/${type}`} onClick={(event) => followLink(event, navigate)}>返回列表</a></div>
    <section className="panel workspace-detail">
      <Feedback error={state.error} retry={state.reload} status={state.pending ? '正在读取留资…' : undefined} />
      {lead && <>
        <div className="workspace-heading"><h2>{lead.name}</h2></div>
        <dl className="workspace-details-grid">
          {Object.entries({
            '提交编号': lead.id, '提交时间（UTC）': timestamp(lead.createdAt), '语言': lead.locale, '来源页面': lead.sourcePath,
            '关联内容': lead.relatedId, '手机': lead.phone, '电子邮箱': lead.email, '公司': lead.company,
            '国家或地区': lead.country, '合作说明': lead.intent, '补充说明': lead.message,
            '隐私确认': lead.privacyAccepted === undefined ? undefined : lead.privacyAccepted ? '已确认' : '未确认',
          }).filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </>}
    </section>
  </div>
}

/**
 * 查询一类留资，把应用筛选同时用于分页和 Excel 导出。
 * @param props 留资类型、可选详情编号、管理员会话和导航方法。
 * @returns 列表或其详情页面。
 */
export function LeadsPage({ type, id, session, navigate }: {
  type: LeadType; id?: string; session: Session; navigate: (path: string) => void
}) {
  const [draft, setDraft] = useState(initial)
  const [filters, setFilters] = useState(initial)
  const [page, setPage] = useState(1)
  const [feedback, setFeedback] = useState({ error: '', status: '' })
  const [exporting, setExporting] = useState(false)
  const workspace = useRef<HTMLDivElement>(null)
  const exportInProgress = useRef(false)
  const confirm = useConfirmation()
  const list = useLoad<Page<Lead>>(`/leads/${type}${query({ ...filters, page })}`)

  /**
   * 验证日期区间并将筛选应用到第一页。
   * @param event 筛选表单提交事件。
   * @returns {void} 无返回值。
   */
  function applyFilters(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const from = utcInput(draft.from)
    const to = utcInput(draft.to)
    if (from && to && from >= to) {
      setFeedback({ error: '结束时间必须晚于开始时间。', status: '' })
      return
    }
    setFeedback({ error: '', status: '' })
    setFilters({ from, to, q: draft.q.trim() })
    setPage(1)
  }

  /**
   * 下载全部匹配记录，使用与列表一致的服务器查询。
   * @param trigger 发起确认的按钮。
   * @returns 下载创建后结束。
   */
  async function exportRows(trigger: HTMLButtonElement): Promise<void> {
    if (!list.data?.total || exportInProgress.current) return
    const confirmed = await confirm({
      title: '导出留资',
      description: `将导出${leadTypes[type]}的当前筛选结果，共 ${list.data.total} 条，时间使用 UTC。`,
      actionLabel: '导出 Excel',
      trigger,
    })
    if (!confirmed || !workspace.current || exportInProgress.current) return
    exportInProgress.current = true
    setExporting(true)
    setFeedback({ error: '', status: '' })
    try {
      await downloadExport(`/leads/${type}/export${query(filters)}`, `${leadTypes[type]}-${new Date().toISOString().slice(0, 10)}.xlsx`)
      setFeedback({ error: '', status: 'Excel 文件已交给浏览器下载。' })
    } catch (error) {
      setFeedback({ error: messageFor(error), status: '' })
    } finally {
      exportInProgress.current = false
      setExporting(false)
    }
  }

  if (id) return <LeadDetail key={id} type={type} id={id} navigate={navigate} />
  return (
    <div className="admin-page workspace-flow" ref={workspace}>
      <section className="panel workspace-toolbar" aria-labelledby="lead-filters-heading">
        <div className="workspace-heading"><h2 id="lead-filters-heading">留资筛选</h2></div>
        <form className="filter-row lead-filters workspace-lead-filters" onSubmit={applyFilters}>
          <Field label="开始时间（UTC，含）" type="datetime-local" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
          <Field label="结束时间（UTC，不含）" type="datetime-local" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          <Field label="联系人或联系方式" type="search" placeholder="输入姓名、电话或邮箱" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
          <div className="workspace-filter-actions">
            <button type="submit" className="primary">查询</button>
            <button type="button" className="quiet" onClick={() => { setDraft(initial); setFilters(initial); setPage(1); setFeedback({ error: '', status: '' }) }}>清空筛选</button>
          </div>
        </form>
      </section>
      <Feedback {...feedback} />
      <section className="panel workspace-records" aria-label="留资结果">
        <div className="workspace-heading workspace-record-header">
          <div><h2>留资记录</h2>{session.capabilities.includes('leads.export') && <p>导出使用当前筛选条件和 UTC 时间。</p>}</div>
          {session.capabilities.includes('leads.export') && <button type="button" onClick={(event) => void exportRows(event.currentTarget)} disabled={exporting || !list.data?.total}>{exporting ? '正在导出…' : `导出 Excel（${list.data?.total ?? 0} 条）`}</button>}
        </div>
        <Feedback error={list.error} retry={list.reload} status={list.pending ? '正在读取留资…' : undefined} />
        {list.data && (list.data.items?.length ? <>
          <TableRegion label={`${leadTypes[type]}列表`}><table>
            <thead><tr><th>联系人</th><th>联系方式</th><th>{type === 'application' ? '岗位' : '公司'}</th><th>提交时间（UTC）</th><th>操作</th></tr></thead>
            <tbody>{list.data.items.map((item) => <tr key={item.id}>
              <td>{item.name}</td><td>{[item.phone, item.email].filter(Boolean).join(' · ') || '—'}</td>
              <td>{(type === 'application' ? item.relatedId : item.company) || '—'}</td><td className="workspace-numeric">{timestamp(item.createdAt)}</td>
              <td><a className="workspace-row-link" href={`/admin/leads/${type}/${encodeURIComponent(item.id)}`} onClick={(event) => followLink(event, navigate)}>查看详情</a></td>
            </tr>)}</tbody>
          </table></TableRegion>
          <div className="workspace-record-footer"><Pagination result={list.data} change={setPage} /></div>
        </> : <p className="empty">没有匹配的留资记录。</p>)}
      </section>
    </div>
  )
}
