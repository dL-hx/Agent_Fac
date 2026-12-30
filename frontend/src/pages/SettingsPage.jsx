import { useEffect, useState } from 'react'
import { Check, Cpu, KeyRound, LockKeyhole, Save, Server, TestTube2, Terminal } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'
import '../settings.css'

export function SettingsPage({ tr, workerStatus: initialWorkerStatus }) {
  const [settings, setSettings] = useState({ provider: 'zhipu', model: 'glm-4-flash', base_url: '', api_key: '', factory_mode: 'manual', approval_policy: 'sensitive_only', worker_permission: 'disabled' })
  const [workerStatus, setWorkerStatus] = useState(initialWorkerStatus)
  const [saved, setSaved] = useState(false)
  const [testState, setTestState] = useState('idle')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    Promise.all([apiFetch('/api/settings'), apiFetch('/api/worker/status')]).then(([value, worker]) => { if (active) { setSettings(current => ({ ...current, ...value, api_key: '' })); setWorkerStatus(worker) } }).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])
  function update(key, value) { setSettings(current => ({ ...current, [key]: value })) }
  async function save() {
    try {
      const values = { ...settings }
      if (!values.api_key) delete values.api_key
      const savedValues = await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ values }) })
      setSettings(current => ({ ...current, ...savedValues, api_key: '' }))
      setSaved(true)
      setTimeout(() => setSaved(false), 1800)
    } catch (reason) { setError(reason.message) }
  }
  async function testProvider() {
    setTestState('loading')
    try {
      const result = await apiFetch('/api/providers/test', { method: 'POST', body: JSON.stringify({ provider: settings.provider, model: settings.model, base_url: settings.base_url || undefined, api_key: settings.api_key }) })
      setTestState(result.ok ? 'passed' : 'failed')
    } catch (reason) { setError(reason.message); setTestState('failed') }
    setTimeout(() => setTestState('idle'), 2600)
  }
  return <section className="page-view">
    <PageHeader eyebrow={tr('设置', 'SETTINGS')} title={tr('工厂设置', 'Factory settings')} description={tr('供应商、模型、运行策略和审批规则。', 'Provider, model, execution policy, and approvals.')} action={<button className="primary-button" onClick={save}><Save size={14} />{saved ? tr('已保存', 'Saved') : tr('保存设置', 'Save')}</button>} />
    {error && <div className="page-status error-state">{error}</div>}
    <div className="settings-grid settings-grid-wide">
      <div className="settings-panel provider-panel"><div className="settings-title"><Cpu size={16} />{tr('模型供应商', 'Model provider')}</div><label>{tr('供应商', 'Provider')}<select value={settings.provider} onChange={event => update('provider', event.target.value)}><option value="zhipu">智谱 Zhipu</option><option value="qwen">通义千问 Qwen</option><option value="custom">自定义 OpenAI Compatible</option></select></label><label>{tr('模型名称', 'Model name')}<input value={settings.model} onChange={event => update('model', event.target.value)} placeholder="glm-4-flash / qwen-plus" /></label><label>{tr('接入地址', 'Base URL')}<input value={settings.base_url} onChange={event => update('base_url', event.target.value)} placeholder="https://.../chat/completions" /></label><label><span>API Key</span><div className="key-input"><KeyRound size={14} /><input type="password" value={settings.api_key} onChange={event => update('api_key', event.target.value)} placeholder={settings.api_key_configured === 'true' ? tr('已配置，留空保持不变', 'Configured, leave blank to keep') : tr('填写后保存到本地服务配置', 'Enter a key for local service storage')} /></div></label><button className="outline-button provider-test" onClick={testProvider} disabled={testState === 'loading'}><TestTube2 size={14} />{testState === 'loading' ? tr('测试中…', 'Testing…') : testState === 'passed' ? tr('连接成功', 'Connected') : testState === 'failed' ? tr('连接失败', 'Failed') : tr('测试供应商', 'Test provider')}</button><p className="settings-note">{tr('Key 只写入本地服务数据库，不会提交到 Git。', 'The key stays in the local service database and is never committed.')}</p></div>
      <div className="settings-panel"><div className="settings-title"><Server size={16} />{tr('运行策略', 'Execution policy')}</div><label>{tr('工厂模式', 'Factory mode')}<select value={settings.factory_mode} onChange={event => update('factory_mode', event.target.value)}><option value="manual">{tr('手动推进', 'Manual')}</option><option value="worker">Worker</option></select></label><div className="service-state"><span className={`status-dot ${workerStatus?.enabled ? 'running' : 'stopped'}`} />{workerStatus?.enabled ? tr('Worker 已启用', 'Worker enabled') : tr('Worker 当前离线', 'Worker offline')}</div><p className="settings-note">{workerStatus?.workspace || tr('未配置工作区', 'Workspace is not configured')}</p></div>
      <div className="settings-panel"><div className="settings-title"><LockKeyhole size={16} />{tr('审批规则', 'Approval policy')}</div><label>{tr('敏感任务策略', 'Sensitive task policy')}<select value={settings.approval_policy} onChange={event => update('approval_policy', event.target.value)}><option value="sensitive_only">{tr('仅敏感变更需要审批', 'Sensitive changes only')}</option><option value="all">{tr('所有任务需要审批', 'Every task')}</option></select></label><div className="policy-line"><Check size={14} />{tr('后端会校验执行结果、Proof 和 Reviewer 记录', 'Backend validates execution, Proof, and Reviewer records')}</div></div>
      <div className="settings-panel"><div className="settings-title"><Terminal size={16} />{tr('本地 Worker 权限', 'Local worker permission')}</div><label>{tr('允许编辑工作区并执行测试命令', 'Allow workspace edits and test commands')}<select value={settings.worker_permission} onChange={event => update('worker_permission', event.target.value)}><option value="disabled">{tr('禁用', 'Disabled')}</option><option value="enabled">{tr('启用（仅本机）', 'Enabled (local only)')}</option></select></label><p className="settings-note">{tr('启用后仍受工作区路径、命令白名单和认证保护。', 'Workspace paths, command allowlists, and authentication still apply.')}</p></div>
    </div>
  </section>
}
