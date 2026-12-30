import { useEffect, useState } from 'react'
import { Check, Cpu, KeyRound, LockKeyhole, Save, Server, TestTube2, Terminal } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'
import '../settings.css'

export function SettingsPage({ tr, workerStatus: initialWorkerStatus }) {
  const [settings, setSettings] = useState({ provider: 'zhipu', model: 'glm-4-flash', base_url: '', api_key: '', factory_mode: 'manual', approval_policy: 'sensitive_only', worker_permission: 'disabled', workspace_path: '' })
  const [workerStatus, setWorkerStatus] = useState(initialWorkerStatus)
  const [workspaces, setWorkspaces] = useState({ folders: [] })
  const [github, setGithub] = useState(null)
  const [githubUrl, setGithubUrl] = useState('')
  const [saved, setSaved] = useState(false)
  const [testState, setTestState] = useState('idle')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([apiFetch('/api/settings'), apiFetch('/api/worker/status'), apiFetch('/api/workspaces'), apiFetch('/api/github/status')]).then(([value, worker, folders, githubValue]) => {
      if (!active) return
      setSettings(current => ({ ...current, ...value, api_key: '' }))
      setWorkerStatus(worker)
      setWorkspaces(folders)
      setGithub(githubValue)
    }).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])

  function update(key, value) { setSettings(current => ({ ...current, [key]: value })) }

  async function save() {
    try {
      const values = { ...settings }
      if (!values.api_key) delete values.api_key
      const savedValues = await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ values }) })
      setSettings(current => ({ ...current, ...savedValues, api_key: '' }))
      setWorkerStatus(await apiFetch('/api/worker/status'))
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

  async function connectGithub() {
    try {
      const result = await apiFetch('/api/github/authorize')
      if (result.url) {
        setGithubUrl(result.url)
        window.open(result.url, '_blank', 'noopener,noreferrer')
      }
    } catch (reason) { setError(reason.message) }
  }

  return <section className="page-view">
    <PageHeader eyebrow="SETTINGS" title={tr('工厂设置', 'Factory settings')} description={tr('供应商、模型、工作文件夹和审批规则。', 'Provider, model, workspace, and approvals.')} action={<button className="primary-button" onClick={save}><Save size={14} />{saved ? tr('已保存', 'Saved') : tr('保存设置', 'Save')}</button>} />
    {error && <div className="page-status error-state">{error}</div>}
    <div className="settings-grid settings-grid-wide">
      <div className="settings-panel provider-panel"><div className="settings-title"><Cpu size={16} />{tr('模型供应商', 'Model provider')}</div><label>{tr('供应商', 'Provider')}<select value={settings.provider} onChange={event => update('provider', event.target.value)}><option value="zhipu">智谱 Zhipu</option><option value="qwen">通义千问 Qwen</option><option value="custom">自定义 OpenAI Compatible</option></select></label><label>{tr('模型名称', 'Model name')}<input value={settings.model} onChange={event => update('model', event.target.value)} placeholder="glm-4-flash / qwen-plus" /></label><label>{tr('接入地址', 'Base URL')}<input value={settings.base_url} onChange={event => update('base_url', event.target.value)} placeholder="https://.../chat/completions" /></label><label><span>API Key</span><div className="key-input"><KeyRound size={14} /><input type="password" value={settings.api_key} onChange={event => update('api_key', event.target.value)} /></div></label><button className="outline-button provider-test" onClick={testProvider} disabled={testState === 'loading'}><TestTube2 size={14} />{testState === 'loading' ? 'Testing...' : testState === 'passed' ? 'Connected' : testState === 'failed' ? 'Failed' : 'Test provider'}</button><p className="settings-note">The key stays in the local service database and is never committed.</p></div>
      <div className="settings-panel"><div className="settings-title"><Server size={16} />{tr('工作文件夹', 'Workspace folder')}</div><label>{tr('软件工厂工作目录', 'Factory workspace')}<select value={settings.workspace_path || ''} onChange={event => update('workspace_path', event.target.value)}><option value="">{tr('使用工作区根目录', 'Use workspace root')}</option>{(workspaces.folders || []).map(folder => <option value={folder.relative === '.' ? '' : folder.relative} key={folder.path}>{folder.relative === '.' ? folder.path : `${folder.relative} · ${folder.path}`}</option>)}</select></label><div className="service-state"><span className={`status-dot ${workerStatus?.workspace_ok ? 'running' : 'stopped'}`} />{workerStatus?.workspace_ok ? 'Workspace connected' : 'Workspace unavailable'}</div><p className="settings-note">{workerStatus?.workspace || workspaces.root || 'Workspace is not configured'}</p></div>
      <div className="settings-panel"><div className="settings-title"><span style={{ fontWeight: 700 }}>GH</span>{tr('GitHub 连接', 'GitHub connection')}</div><div className="service-state"><span className={`status-dot ${github?.configured ? 'running' : 'stopped'}`} />{github?.configured ? `Connected to ${github.repository}` : 'GitHub is not configured'}</div><p className="settings-note">Use GitHub authorization or a fine-grained token. The app never collects your GitHub password.</p><button className="outline-button provider-test" onClick={connectGithub}>Open GitHub authorization</button>{githubUrl && <a className="settings-note" href={githubUrl} target="_blank" rel="noreferrer">Reopen authorization link</a>}</div>
      <div className="settings-panel"><div className="settings-title"><LockKeyhole size={16} />{tr('审批规则', 'Approval policy')}</div><label>{tr('敏感任务策略', 'Sensitive task policy')}<select value={settings.approval_policy} onChange={event => update('approval_policy', event.target.value)}><option value="sensitive_only">Sensitive changes only</option><option value="all">Every task</option></select></label><div className="policy-line"><Check size={14} />Backend validates tests, Proof, and Reviewer records.</div></div>
      <div className="settings-panel"><div className="settings-title"><Terminal size={16} />{tr('本地 Worker 权限', 'Local worker permission')}</div><label>{tr('允许编辑工作区并执行测试命令', 'Allow workspace edits and test commands')}<select value={settings.worker_permission} onChange={event => update('worker_permission', event.target.value)}><option value="disabled">Disabled</option><option value="enabled">Enabled (local only)</option></select></label><p className="settings-note">Workspace paths, command allowlists, and authentication still apply.</p></div>
    </div>
  </section>
}
