import { useEffect, useState } from 'react'
import { useT } from './i18n'
import './usage.css'

const colors = ['#da5083','#c39be6','#24ad89','#e4a749','#529ce1']
const num = n => n == null ? '—' : n.toLocaleString()
const dollars = n => n == null ? '—' : 'US$' + n.toFixed(n && n < .01 ? 5 : 2)
const ratio = (a,b) => b && a != null ? (100*a/b).toFixed(1)+'%' : '—'
const fields = ['calls','measured','priced','total','input','output','cost','cached','eligible']
function group(rows,key) {
  const map = new Map()
  for (const r of rows) {
    const name = r[key]
    const item = map.get(name) || {name}
    for (const k of fields) if (r[k] != null) item[k] = (item[k] || 0) + r[k]
    map.set(name,item)
  }
  return [...map.values()].sort((a,b) => key === 'day' ? b.name.localeCompare(a.name) : (b.total || 0)-(a.total || 0))
}

export function Usage({state}) {
  const t = useT()
  const [days,setDays] = useState(30)
  const [by,setBy] = useState('model')
  const [rows,setRows] = useState([])
  const [error,setError] = useState(false)
  const [metric,setMetric] = useState('total')
  const sid = state.workspace.id
  useEffect(() => {
    const ctrl = new AbortController()
    async function refresh() {
      try {
        const res = await fetch('/api/v1/workspaces/'+sid+'/usage?days='+days,{signal:ctrl.signal})
        if (!res.ok) throw Error()
        const data = await res.json()
        if (!ctrl.signal.aborted) { setRows(data); setError(false) }
      } catch { if (!ctrl.signal.aborted) setError(true) }
    }
    refresh()
    const timer = setInterval(refresh,15000)
    return () => { ctrl.abort(); clearInterval(timer) }
  },[sid,days,state.cursor])
  const all = group(rows)[0] || {}
  const models = group(rows,'model')
  const groups = {model:t('Model','模型'),employee:t('Employee','员工'),day:t('Day','按天'),stage:t('Step','步骤'),task:t('Task','任务')}
  const names = {plan:t('Plan','规划'),code:t('Code','开发'),qa:t('QA','复核'),lead:t('Acceptance','验收')}
  const daily = group(rows,'day')
  const max = Math.max(...daily.map(r=>r[metric] || 0),0) || 1
  const calendar = Array.from({length:days},(_,i)=>{
    const d = new Date()
    d.setDate(d.getDate()-days+i+1)
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  })
  const fmt = metric === 'cost' ? dollars : num
  const metrics = [
    [t('Input','输入 Token'),num(all.input)],[t('Output','输出 Token'),num(all.output)],
    [t('Cached input','缓存输入'),num(all.cached)],[t('Cache hit rate','缓存命中率'),ratio(all.cached,all.eligible)],
    [t('Known cost','已知费用'),dollars(all.cost)],[t('Priced responses','有费用的响应'),num(all.priced || 0)]
  ]
  return <section className="usage">
    {error && <p role="alert">{t('Usage unavailable','暂时无法获取用量')}</p>}
    <div className="usage-top">
      <div>
        <span>{t('Total tokens','总 Token')}</span>
        <strong className="usage-total">{num(all.total ?? (rows.length ? null : 0))}</strong>
        <p>{all.calls || 0} {t('responses','次响应')} · {all.measured || 0} {t('with token data','次含用量数据')}</p>
        {models.slice(0,4).map((m,i)=><div className="usage-model" key={m.name}>
          <i style={{background:colors[i%5]}}/><b>{m.name}</b><span>{ratio(m.total,all.total)}</span>
        </div>)}
      </div>
      <div>
        <div className="usage-line">
          <select value={metric} aria-label={t('Trend','趋势指标')} onChange={e=>setMetric(e.target.value)}>
            <option value="total">{t('Daily tokens','每日 Token')}</option>
            <option value="cost">{t('Daily cost','每日费用')}</option>
          </select>
          <div className="usage-tabs">{[7,30,90].map(n=><button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n}{t('d',' 天')}</button>)}</div>
        </div>
        <div className="usage-chart">
          {[1,.75,.5,.25,0].map(n=><span key={n} style={{bottom:100*n+'%'}}>{fmt(metric==='total'?Math.round(max*n):max*n)}</span>)}
          {calendar.map(day=>{
            const row = daily.find(r=>r.name===day)
            return <div key={day} title={day+' · '+fmt(row?.[metric])}>
              {models.map((m,i)=>{
                const value = rows.filter(r=>r.day===day && r.model===m.name).reduce((a,r)=>a+(r[metric] || 0),0)
                return value>0 && <i key={m.name} style={{background:colors[i%5],height:100*value/max+'%'}}/>
              })}
            </div>
          })}
          {all[metric]==null && <p>{rows.length?t('Not reported','接口未返回该指标'):t('No usage in this period','此时段暂无用量记录')}</p>}
        </div>
        <div className="usage-line"><small>{calendar[0]}</small><small>{calendar.at(-1)}</small></div>
      </div>
    </div>
    <h3>{t('Totals','总计')}</h3>
    <div className="usage-stats">{metrics.map(([key,value])=><div key={key}>{key}<b>{value}</b></div>)}</div>
    <div className="usage-line"><h3>{t('Breakdown','细分')}</h3><div className="usage-tabs">
      {Object.entries(groups).map(([key,label])=><button key={key} aria-pressed={by===key} onClick={()=>setBy(key)}>{label}</button>)}
    </div></div>
    <div style={{overflowX:'auto'}}><table><thead><tr>
      {[groups[by],t('Responses','响应'),t('Known cost','已知费用'),t('Token share','Token 占比'),'Token',t('Cache hit rate','缓存命中率')].map(h=><th key={h}>{h}</th>)}
    </tr></thead><tbody>{group(rows,by).map(r=><tr key={r.name}>
      <td>{by==='stage'?names[r.name]:by==='task'?'#'+r.name:r.name}</td>
      <td>{r.calls}</td><td>{dollars(r.cost)}</td><td>{ratio(r.total,all.total)}</td><td>{num(r.total)}</td><td>{ratio(r.cached,r.eligible)}</td>
    </tr>)}</tbody></table></div>
  </section>
}
