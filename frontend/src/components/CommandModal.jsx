import { Bot, Rocket, ShieldCheck, X } from 'lucide-react'

export function CommandModal({ command, setCommand, autoExecute, setAutoExecute, onClose, onSubmit, status, workerEnabled, tr }) {
  return <div className="modal-backdrop" onClick={onClose}>
    <div className="command-modal" onClick={event => event.stopPropagation()}>
      <div className="modal-head">
        <div>
          <span className="eyebrow">{tr('新任务', 'NEW TASK')}</span>
          <h2>{tr('描述一个 Web 应用需求', 'Describe one web app request')}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label={tr('关闭', 'Close')}><X size={18} /></button>
      </div>
      <div className="command-input">
        <input
          aria-label={tr('任务指令', 'Task directive')}
          autoFocus
          value={command}
          onChange={event => setCommand(event.target.value)}
          onKeyDown={event => event.key === 'Enter' && onSubmit()}
          placeholder={tr('例如：实现登录页，并完成接口、浏览器和单元测试', 'For example: build a login page with API, browser, and unit tests')}
        />
      </div>
      <div className="directive-grid">
        <div><span className="tiny-label">{tr('范围', 'SCOPE')}</span><strong>{tr('当前支持 Web 应用', 'Web applications only')}</strong></div>
        <div><span className="tiny-label">{tr('编排', 'PLANNING')}</span><strong>{tr('一条需求拆成多个任务', 'One request becomes several tasks')}</strong></div>
        <div><span className="tiny-label">{tr('闭环', 'LOOP')}</span><strong>{tr('开发 → 测试 → 证据 → 审批', 'Build → test → proof → approval')}</strong></div>
      </div>
      <label className="auto-execute-option"><span className="auto-execute-copy"><Bot size={14} /><span><strong>{tr('自动执行并写入工作区', 'Auto-execute in workspace')}</strong><small>{workerEnabled ? tr('任务会自动执行、审核并发货', 'Tasks will execute, review, and ship automatically') : tr('需要先在设置中启用本地 Worker', 'Enable the local Worker in Settings first')}</small></span></span><input type="checkbox" checked={autoExecute} onChange={event => setAutoExecute(event.target.checked)} /><i /></label>
      <div className="modal-foot">
        <span><ShieldCheck size={14} /> {tr('每个任务都要有可验证结果', 'Every task needs verifiable results')}</span>
        <button className="primary-button" onClick={onSubmit} disabled={status === 'loading'}>
          <Rocket size={15} />{status === 'loading' ? tr('Lead 正在拆解…', 'Lead is planning…') : tr('提交任务', 'Submit task')}
        </button>
      </div>
    </div>
  </div>
}
