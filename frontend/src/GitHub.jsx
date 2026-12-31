import { useState } from 'react'
import { Check, GitBranch, Link2Off, Settings2, Zap } from 'lucide-react'
import { Drawer } from './Board'
import { useDialog } from './Dialog'
import { remote } from './factory'
import { defaultTemplate, deliveryMessage, repositoryName, validBranch } from './commitDemo'
import { useT } from './i18n'

function GitHubSettings({ project, config, save, close, ready }) {
  const t = useT()
  const dialog = useDialog()
  const [draft, set] = useState(() => config ?? {
    repository: repositoryName(project), branch: 'main', auto: false, manualOnly: false, template: defaultTemplate,
  })
  const [dirty, change] = useState(false)
  const [submitted, validate] = useState(false)
  const [busy, setBusy] = useState(false)
  const repository = repositoryName(draft.repository)
  const branch = draft.branch.trim()
  const template = draft.template.trim()
  function update(patch) {
    change(true)
    set({ ...draft, ...patch })
  }
  async function cancel() {
    if (dirty && !(await dialog.confirm({
      tone: 'warning',
      title: t('Discard changes?', '放弃更改？'),
      message: t('Discard unsaved changes?', '放弃未保存的更改？'),
      confirmLabel: t('Discard', '放弃更改'),
      cancelLabel: t('Keep editing', '继续编辑'),
    }))) return
    close()
  }
  async function submit(e) {
    e.preventDefault()
    validate(true)
    if (busy || !repository || !validBranch(branch) || (draft.auto && !template)) return
    setBusy(true)
    const ok = await save({ ...draft, repository, branch, template: template || defaultTemplate })
    setBusy(false)
    if (ok !== false) close()
  }
  async function disconnect() {
    if (busy) return
    const ok = await dialog.confirm({
      tone: 'danger',
      title: t('Disconnect GitHub', '断开 GitHub 连接'),
      message: t('Disconnect this project and stop automatic commits? History will be kept.', '断开当前项目并停止自动提交？已有提交历史会保留。'),
      confirmLabel: t('Disconnect', '断开连接'),
    })
    if (!ok) return
    setBusy(true)
    const saved = await save(null)
    setBusy(false)
    if (saved !== false) close()
  }
  return <Drawer title={config ? t('GitHub settings','GitHub 连接设置') : t('Connect GitHub','连接 GitHub')} close={cancel}>
    <form className="task-editor gh-form" noValidate onSubmit={submit}>
      <div className="gh-notice">
        <i className="gh-logo" />
        <div><strong>{project}</strong>
          {remote ? <>
            <p>{t('Uses the token saved in the server settings (Configuration center, bottom left) or GITHUB_TOKEN from the server .env. Connecting verifies the repository and branch.', '使用服务端「配置中心」保存的令牌或 .env 中的 GITHUB_TOKEN 访问 GitHub（左下角设置按钮），连接时会校验仓库和分支。')}</p>
            {ready === false && <p role="alert" style={{ color: 'var(--rose)' }}>{t('No GitHub token on the server. Save one in the Configuration center (bottom-left settings button) or set GITHUB_TOKEN in the server .env.', '服务端尚未配置 GitHub 令牌：请点击左下角设置按钮，在「配置中心」的 GitHub 凭据中保存令牌，或在服务端 .env 中配置 GITHUB_TOKEN。')}</p>}
          </> : <p>{t('Local simulation only. No authorization or remote writes. Do not enter a token.', '仅模拟连接，不发起授权或远程写入。请勿输入令牌。')}</p>}
        </div>
      </div>
      <label>{t('GitHub repository','GitHub 仓库')}
        <input required maxLength={180} value={draft.repository} onChange={e => update({ repository: e.target.value })}
          placeholder="owner/repository" aria-invalid={submitted && !repository} spellCheck={false} />
        <small role={submitted && !repository ? 'alert' : undefined}>
          {t('Enter owner/repository or a GitHub HTTPS URL.', '填写「所有者/仓库名」或 GitHub HTTPS 地址。')}
        </small>
      </label>
      <label>{t('Target branch','目标分支')}
        <input required maxLength={150} value={draft.branch} onChange={e => update({ branch: e.target.value })}
          placeholder="main" aria-invalid={submitted && !validBranch(branch)} spellCheck={false} />
        {submitted && !validBranch(branch) && <small role="alert">{t('Enter a valid branch, e.g. main or dev/ui.', '请输入有效分支名，如 main 或 dev/ui。')}</small>}
      </label>
      <div className="gh-automation">
        <label className="auto-control"><Zap size={16} />{t('Auto-commit','自动提交')}
          <input role="switch" type="checkbox" checked={draft.auto} onChange={e => update({ auto: e.target.checked })} />
        </label>
        <small>{remote
          ? t('Approved tasks are pushed to this branch as delivery files. Failed pushes stay in pending changes for retry.', '开启后，审核通过的任务会自动把交付文件推送到该分支；推送失败会保留在待提交列表，可稍后重试。')
          : t('New approvals create simulated delivery commits. Pending files and drafts are untouched.', '开启后，新通过审核的任务会自动生成模拟交付记录，保留待提交文件和草稿。')}</small>
      </div>
      {draft.auto && <>
        <label>{t('Trigger','触发条件')}
          <select value={draft.manualOnly ? 'manual' : 'all'} onChange={e => update({ manualOnly: e.target.value === 'manual' })}>
            <option value="all">{t('After any approval','人工或自动审核通过后')}</option>
            <option value="manual">{t('After manual approval only','仅人工审核通过后')}</option>
          </select>
        </label>
        <label>{t('Commit message template','提交信息模板')}
          <input required maxLength={140} value={draft.template} onChange={e => update({ template: e.target.value })}
            aria-invalid={submitted && !template} />
          <small>{t('Use {title} for task title and {id} for number.', '用 {title} 代入任务标题，{id} 代入编号。')}</small>
          {submitted && !template && <small role="alert">{t('Enter a commit message template.', '请填写提交信息模板。')}</small>}
        </label>
        {template && <div className="gh-preview"><small>{t('Example commit','提交预览')}</small>
          <code>{deliveryMessage(template, { id: 42, title: t('Add CSV export') })}</code></div>}
      </>}
      <div className="task-actions">
        {config && <button type="button" className="gh-disconnect" disabled={busy} onClick={disconnect}><Link2Off size={15} />{t('Disconnect','断开连接')}</button>}
        <button type="button" className="secondary" onClick={cancel}>{t('Cancel','取消')}</button>
        <button className="primary" disabled={busy}>
          <Check size={15} />{busy ? t('Working…', '处理中…') : config ? t('Save','保存设置') : remote ? t('Connect','连接') : t('Simulate connection','模拟连接')}
        </button>
      </div>
    </form>
  </Drawer>
}

export function GitHub({ project, config, save, ready }) {
  const t = useT()
  const [editing, edit] = useState(false)
  const [busy, setBusy] = useState(false)
  const trigger = config?.manualOnly ? t('Manual approval only','仅人工审核通过后') : t('After approval','审核通过后')
  async function toggleAuto(e) {
    if (busy) return
    setBusy(true)
    await save({ ...config, auto: e.target.checked })
    setBusy(false)
  }
  return <section className="gh-bar">
    <i className="gh-logo" />
    <div className="gh-target">
      <h2>GitHub <span data-connected={!!config}>{config ? (remote ? t('Connected','已连接') : t('Simulated connection','模拟已连接')) : t('Disconnected','未连接')}</span></h2>
      {config ? <p>{config.repository} <GitBranch size={14} />{config.branch}</p> :
        <p>{project} · {t('Manual commits only','仅手动提交')}</p>}
    </div>
    {config && <div className="gh-mode">
      <label className="auto-control">{t('Auto-commit','自动提交')}
        <input type="checkbox" role="switch" checked={config.auto} disabled={busy} onChange={toggleAuto} />
      </label>
      <small>{config.auto ? trigger : t('Manual commits only','仅手动提交')}</small>
    </div>}
    <button className={config ? 'secondary' : 'primary'} onClick={() => edit(true)}>
      {config ? <><Settings2 size={15} />{t('Settings','连接设置')}</> : t('Connect GitHub','连接 GitHub')}
    </button>
    {editing && <GitHubSettings project={project} config={config} ready={ready} close={() => edit(false)} save={save} />}
  </section>
}
