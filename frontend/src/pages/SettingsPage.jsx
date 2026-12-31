import { useEffect, useRef, useState } from 'react'
import { Check, CircleCheck, Cpu, FolderOpen, KeyRound, Link2, LockKeyhole, Save, Server, TestTube2, Terminal, Upload } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'
import '../settings.css'

function normalisePath(value) {
  const raw = String(value || '').trim().replace(/^['"]|['"]$/g, '').replace(/^file:\/\//i, '').replace(/^\/(\w:)/, '$1')
  try { return decodeURIComponent(raw) } catch { return raw }
}

function transferPath(dataTransfer) {
  const uri = String(dataTransfer.getData('text/uri-list') || '').split(/\r?\n/).map(value => value.trim()).find(value => value && !value.startsWith('#'))
  if (uri) return normalisePath(uri)
  const text = String(dataTransfer.getData('text/plain') || '').trim()
  return /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(text) ? text : ''
}

export function SettingsPage({ tr, workerStatus: initialWorkerStatus }) {
  const folderInputRef = useRef(null)
  const [settings, setSettings] = useState({ provider: 'zhipu', model: 'glm-4-flash', base_url: '', api_key: '', factory_mode: 'manual', approval_policy: 'sensitive_only', worker_permission: 'disabled', workspace_path: '', github_repository: '', auto_execute: 'false' })
  const [workerStatus, setWorkerStatus] = useState(initialWorkerStatus)
  const [workspaces, setWorkspaces] = useState({ folders: [] })
  const [github, setGithub] = useState(null)
  const [githubUrl, setGithubUrl] = useState('')
  const [saved, setSaved] = useState(false)
  const [testState, setTestState] = useState('idle')
  const [error, setError] = useState('')
  const [draggingWorkspace, setDraggingWorkspace] = useState(false)
  const [workspaceHint, setWorkspaceHint] = useState('')

  const githubRepository = github?.repository || settings.github_repository || ''

  async function refreshGithub() {
    try { setGithub(await apiFetch('/api/github/status')) } catch (reason) { setError(reason.message) }
  }

  useEffect(() => {
    let active = true
    Promise.all([apiFetch('/api/settings'), apiFetch('/api/worker/status'), apiFetch('/api/workspaces'), apiFetch('/api/github/status')]).then(([value, worker, folders, githubValue]) => {
      if (!active) return
      setSettings(current => ({ ...current, ...value, api_key: '', github_token: '' }))
      setWorkerStatus(worker)
      setWorkspaces(folders)
      setGithub(githubValue)
    }).catch(reason => active && setError(reason.message))
    const onFocus = () => refreshGithub()
    window.addEventListener('focus', onFocus)
    if (new URLSearchParams(window.location.search).get('github') === 'connected') {
      refreshGithub()
      window.history.replaceState({}, '', window.location.pathname)
    }
    return () => { active = false; window.removeEventListener('focus', onFocus) }
  }, [])

  function update(key, value) {
    setSettings(current => ({ ...current, [key]: value }))
    if (key === 'workspace_path') { setError(''); setWorkspaceHint('') }
  }

  function chooseWorkspace(value, hint = '') {
    update('workspace_path', normalisePath(value))
    setWorkspaceHint(hint)
  }

  function matchWorkspace(value) {
    const candidate = normalisePath(value).replace(/[\\/]$/, '').toLowerCase()
    return (workspaces.folders || []).find(folder => {
      const path = normalisePath(folder.path).replace(/[\\/]$/, '').toLowerCase()
      const name = String(folder.name || '').trim().toLowerCase()
      return candidate && (path === candidate || name === candidate)
    }) || null
  }

  function handleWorkspaceDrop(event) {
    event.preventDefault()
    setDraggingWorkspace(false)
    const direct = transferPath(event.dataTransfer)
    const matched = matchWorkspace(direct)
    if (matched) {
      chooseWorkspace(matched.relative === '.' ? '' : matched.relative, tr(`已选择 ${matched.name}`, `Selected ${matched.name}`))
      return
    }
    if (direct) {
      chooseWorkspace(direct, tr('已读取文件夹路径，保存时由后端校验权限。', 'Folder path detected. The backend will validate it when saved.'))
      return
    }
    setWorkspaceHint(tr('浏览器没有提供绝对路径，请在下方填写。', 'The browser did not expose an absolute path. Enter it below.'))
  }

  function handleFolderInput(event) {
    const file = Array.from(event.target.files || [])[0]
    if (file) chooseWorkspace(normalisePath(file.path || file.webkitRelativePath || file.name), tr('已选择工作区文件夹', 'Workspace folder selected'))
    event.target.value = ''
  }

  async function save() {
    setError('')
    try {
      const values = { ...settings }
      if (!values.api_key) delete values.api_key
      delete values.github_token
      const savedValues = await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify({ values }) })
      setSettings(current => ({ ...current, ...savedValues, api_key: '' }))
      setWorkerStatus(await apiFetch('/api/worker/status'))
      await refreshGithub()
      setWorkspaceHint(tr('设置已保存。', 'Settings saved.'))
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
    setError('')
    try {
      const result = await apiFetch('/api/github/authorize')
      if (!result.url) throw new Error(result.message || tr('GitHub 连接器未配置', 'GitHub connector is not configured'))
      setGithubUrl(result.url)
      window.open(result.url, '_blank', 'noopener,noreferrer')
    } catch (reason) { setError(reason.message) }
  }

  async function testGithub() {
    setError('')
    try {
      const result = await apiFetch('/api/github/test', { method: 'POST' })
      if (!result.ok) throw new Error(result.message || tr('GitHub 连接失败', 'GitHub connection failed'))
      setGithub(current => ({ ...current, configured: true, token_configured: true, repository: result.repository || current?.repository }))
    } catch (reason) { setError(reason.message) }
  }

  return <section className="page-view">
    <PageHeader eyebrow="SETTINGS" title={tr('工厂设置', 'Factory settings')} description={tr('供应商、模型、工作文件夹、GitHub 连接器和审批规则。', 'Provider, model, workspace, GitHub connector, and approvals.')} action={<button className="primary-button" onClick={save}><Save size={14} />{saved ? tr('已保存', 'Saved') : tr('保存设置', 'Save')}</button>} />
    {error && <div className="page-status error-state">{error}</div>}
    <div className="settings-grid settings-grid-wide">
      <div className="settings-panel provider-panel">
        <div className="settings-title"><Cpu size={16} />{tr('模型供应商', 'Model provider')}</div>
        <label>{tr('供应商', 'Provider')}<select value={settings.provider} onChange={event => update('provider', event.target.value)}><option value="zhipu">智谱 Zhipu</option><option value="qwen">通义千问 Qwen</option><option value="custom">自定义 OpenAI Compatible</option></select></label>
        <label>{tr('模型名称', 'Model name')}<input value={settings.model} onChange={event => update('model', event.target.value)} placeholder="glm-4-flash / qwen-plus" /></label>
        <label>{tr('接入地址', 'Base URL')}<input value={settings.base_url} onChange={event => update('base_url', event.target.value)} placeholder="https://.../chat/completions" /></label>
        <label><span>API Key</span><div className="key-input"><KeyRound size={14} /><input type="password" value={settings.api_key} onChange={event => update('api_key', event.target.value)} /></div></label>
        <button className="outline-button provider-test" onClick={testProvider} disabled={testState === 'loading'}><TestTube2 size={14} />{testState === 'loading' ? 'Testing...' : testState === 'passed' ? 'Connected' : testState === 'failed' ? 'Failed' : 'Test provider'}</button>
      </div>

      <div className="settings-panel workspace-panel">
        <div className="settings-title"><Server size={16} />{tr('工作文件夹', 'Workspace folder')}</div>
        <div className={`workspace-dropzone ${draggingWorkspace ? 'dragging' : ''}`} onDragEnter={event => { event.preventDefault(); setDraggingWorkspace(true) }} onDragOver={event => event.preventDefault()} onDragLeave={() => setDraggingWorkspace(false)} onDrop={handleWorkspaceDrop} onClick={() => folderInputRef.current?.click()} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') folderInputRef.current?.click() }}><FolderOpen size={20} /><div><strong>{tr('拖拽工作文件夹到这里', 'Drop a workspace folder here')}</strong><span>{tr('也可以点击选择文件夹', 'or click to choose a folder')}</span></div><Upload size={15} /></div>
        <input ref={folderInputRef} className="workspace-file-input" type="file" webkitdirectory="" directory="" multiple onChange={handleFolderInput} />
        <label className="workspace-path-field"><span>{tr('工作文件夹路径', 'Workspace path')}</span><input value={settings.workspace_path || ''} onChange={event => update('workspace_path', event.target.value)} placeholder={workspaces.root || 'C:\\path\\to\\your\\web-app'} /></label>
        <label>{tr('快速选择工作目录', 'Quick select a workspace')}<select value={settings.workspace_path || ''} onChange={event => update('workspace_path', event.target.value)}><option value="">{tr('使用工作区根目录', 'Use workspace root')}</option>{(workspaces.folders || []).map(folder => <option value={folder.relative === '.' ? '' : folder.relative} key={folder.path}>{folder.relative === '.' ? folder.path : `${folder.relative} · ${folder.path}`}</option>)}</select></label>
        {workspaceHint && <p className="workspace-hint">{workspaceHint}</p>}
        <div className="service-state"><span className={`status-dot ${workerStatus?.workspace_ok ? 'running' : 'stopped'}`} />{workerStatus?.workspace_ok ? tr('工作区已连接', 'Workspace connected') : tr('工作区不可用', 'Workspace unavailable')}</div>
        <p className="settings-note">{workerStatus?.workspace || workspaces.root || tr('尚未配置工作区', 'Workspace is not configured')}</p>
      </div>

      <div className="settings-panel github-panel connector-panel">
        <div className="settings-title"><Link2 size={16} />{tr('GitHub 连接器', 'GitHub connector')}</div>
        <div className="connector-status"><span className={`status-dot ${github?.configured ? 'running' : 'stopped'}`} /><div><small>{github?.configured ? tr('连接器已就绪', 'Connector ready') : tr('尚未连接', 'Not connected')}</small><strong>{github?.configured ? (github.login || githubRepository || tr('GitHub 已连接', 'GitHub connected')) : tr('通过 OAuth 连接 GitHub', 'Connect GitHub with OAuth')}</strong></div></div>
        <label>{tr('目标仓库', 'Target repository')}<input value={settings.github_repository || github?.repository || ''} onChange={event => update('github_repository', event.target.value)} placeholder="owner/repository" /></label>
        <div className="connector-actions"><button className="primary-button" onClick={connectGithub}><Link2 size={14} />{github?.configured ? tr('重新连接', 'Reconnect') : tr('连接 GitHub', 'Connect GitHub')}</button><button className="outline-button" onClick={testGithub}><CircleCheck size={14} />{tr('检查连接', 'Check connection')}</button></div>
        <p className="settings-note">{tr('凭据由连接器完成授权并由后端保存，页面不收集 Personal access token。', 'The connector handles authorization and the backend stores the credential. This page never asks for a personal access token.')}</p>
        {githubUrl && <a className="settings-note" href={githubUrl} target="_blank" rel="noreferrer">{tr('重新打开连接器授权', 'Reopen connector authorization')}</a>}
      </div>

      <div className="settings-panel"><div className="settings-title"><LockKeyhole size={16} />{tr('审批规则', 'Approval policy')}</div><label>{tr('敏感任务策略', 'Sensitive task policy')}<select value={settings.approval_policy} onChange={event => update('approval_policy', event.target.value)}><option value="sensitive_only">Sensitive changes only</option><option value="all">Every task</option></select></label><div className="policy-line"><Check size={14} />{tr('后端会校验测试、Proof 和 Reviewer 记录。', 'Backend validates tests, Proof, and Reviewer records.')}</div></div>
      <div className="settings-panel"><div className="settings-title"><Terminal size={16} />{tr('本地 Worker 权限', 'Local worker permission')}</div><label>{tr('允许编辑工作区并执行测试命令', 'Allow workspace edits and test commands')}<select value={settings.worker_permission} onChange={event => update('worker_permission', event.target.value)}><option value="disabled">Disabled</option><option value="enabled">Enabled (local only)</option></select></label><p className="settings-note">{tr('自动执行只会写入上方选定的工作区。', 'Automatic execution writes only to the selected workspace.')}</p></div>
    </div>
  </section>
}
