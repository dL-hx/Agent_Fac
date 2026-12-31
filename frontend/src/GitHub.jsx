import { useState } from 'react'
import { Check, GitBranch, Link2Off, Settings2, Zap } from 'lucide-react'
import { Drawer } from './Board'
import { defaultTemplate, deliveryMessage, repositoryName, validBranch } from './commitDemo'
import { useT } from './i18n'

function GitHubSettings({ project, config, save, close }) {
  const t = useT()
  const [draft, set] = useState(() => config ?? {
    repository: repositoryName(project), branch: 'main', auto: false, manualOnly: false, template: defaultTemplate,
  })
  const [dirty, change] = useState(false)
  const [submitted, validate] = useState(false)
  const repository = repositoryName(draft.repository)
  const branch = draft.branch.trim()
  const template = draft.template.trim()
  function update(patch) {
    change(true)
    set({ ...draft, ...patch })
  }
  function cancel(e) {
    if (!dirty || window.confirm(t('Discard unsaved changes?', '放弃未保存的更改？'))) close()
    else e?.preventDefault()
  }
  function submit(e) {
    e.preventDefault()
    validate(true)
    if (!repository || !validBranch(branch) || (draft.auto && !template)) return
    save({ ...draft, repository, branch, template: template || defaultTemplate })
  }
  function disconnect() {
    if (window.confirm(t('Disconnect this project and stop automatic commits? History will be kept.', '断开当前项目并停止自动提交？已有提交历史会保留。'))) save(null)
  }
  return <Drawer title={config ? t('GitHub settings','GitHub 连接设置') : t('Connect GitHub','连接 GitHub')} close={cancel}>
    <form className="task-editor gh-form" noValidate onSubmit={submit}>
      <div className="gh-notice">
        <i className="gh-logo" />
        <div><strong>{project}</strong>
          <p>{t('Local simulation only. No authorization or remote writes. Do not enter a token.', '仅模拟连接，不发起授权或远程写入。请勿输入令牌。')}</p>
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
        <small>{t('New approvals create simulated delivery commits. Pending files and drafts are untouched.', '开启后，新通过审核的任务会自动生成模拟交付记录，保留待提交文件和草稿。')}</small>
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
        {config && <button type="button" className="gh-disconnect" onClick={disconnect}><Link2Off size={15} />{t('Disconnect','断开连接')}</button>}
        <button type="button" className="secondary" onClick={cancel}>{t('Cancel','取消')}</button>
        <button className="primary"><Check size={15} />{config ? t('Save','保存设置') : t('Simulate connection','模拟连接')}</button>
      </div>
    </form>
  </Drawer>
}

export function GitHub({ project, config, save }) {
  const t = useT()
  const [editing, edit] = useState(false)
  const trigger = config?.manualOnly ? t('Manual approval only','仅人工审核通过后') : t('After approval','审核通过后')
  return <section className="gh-bar">
    <i className="gh-logo" />
    <div className="gh-target">
      <h2>GitHub <span data-connected={!!config}>{config ? t('Simulated connection','模拟已连接') : t('Disconnected','未连接')}</span></h2>
      {config ? <p>{config.repository} <GitBranch size={14} />{config.branch}</p> :
        <p>{project} · {t('Manual commits only','仅手动提交')}</p>}
    </div>
    {config && <div className="gh-mode">
      <label className="auto-control">{t('Auto-commit','自动提交')}
        <input type="checkbox" role="switch" checked={config.auto} onChange={e => save({ ...config, auto: e.target.checked })} />
      </label>
      <small>{config.auto ? trigger : t('Manual commits only','仅手动提交')}</small>
    </div>}
    <button className={config ? 'secondary' : 'primary'} onClick={() => edit(true)}>
      {config ? <><Settings2 size={15} />{t('Settings','连接设置')}</> : t('Connect GitHub','连接 GitHub')}
    </button>
    {editing && <GitHubSettings project={project} config={config} close={() => edit(false)} save={next => { save(next); edit(false) }} />}
  </section>
}
