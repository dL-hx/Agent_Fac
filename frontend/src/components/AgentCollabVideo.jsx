import './agent-collab-video.css'

const stages = [
  { key: 'claim', label: '领取', detail: '领取任务', color: '#45d483' },
  { key: 'code', label: '写代码', detail: '实现功能', color: '#f2bd58' },
  { key: 'fix', label: '修 Bug', detail: '定位问题', color: '#50a7f4' },
  { key: 'test', label: '跑测试', detail: '浏览器回归', color: '#a878ff' },
  { key: 'review', label: '审核', detail: '证据通过', color: '#e9edf2' },
]

const agents = Array.from({ length: 16 }, (_, index) => ({
  id: `agent-${index + 1}`,
  label: String(index + 1).padStart(2, '0'),
}))

/**
 * A self-contained product-demo scene. The CSS animation is intentionally
 * independent of API state so it can be used in a recording or as a live
 * preview on the Crew page.
 */
export function AgentCollabVideo({ compact = false, title = 'AI 员工协作演示', playing = true, replayKey = 0 }) {
  return (
    <section key={replayKey} className={`agent-video-shell${compact ? ' is-compact' : ''}${playing ? ' is-playing' : ' is-paused'}`} aria-label={title}>
      <header className="agent-video-header">
        <div>
          <span className="agent-video-eyebrow">LIVE WORKFLOW · 12S LOOP</span>
          <h2>{title}</h2>
        </div>
        <span className="agent-video-status"><i />16 agents online</span>
      </header>

      <div className="agent-video-stage" role="img" aria-label="16 个 Agent 沿着领取、写代码、修 Bug、跑测试、审核流程循环协作">
        <div className="agent-video-grid" aria-hidden="true" />
        <div className="agent-stage-line" aria-hidden="true" />

        <div className="agent-stage-nodes" aria-hidden="true">
          {stages.map((stage, index) => (
            <div className="agent-stage-node" key={stage.key} style={{ '--stage-color': stage.color, '--stage-index': index }}>
              <span className="agent-stage-dot" />
              <strong>{stage.label}</strong>
              <small>{stage.detail}</small>
            </div>
          ))}
        </div>

        <div className="agent-sprite-layer" aria-hidden="true">
          {agents.map((agent, index) => (
            <span className="agent-sprite" key={agent.id} style={{ '--agent-index': index, '--agent-lane': index % 5 - 2 }}>
              <b>{agent.label}</b>
            </span>
          ))}
        </div>

        <div className="agent-video-caption" aria-hidden="true">
          <span>任务分发</span><i />
          <span>并行执行</span><i />
          <span>自动验证</span><i />
          <span>结果归档</span>
        </div>
      </div>
    </section>
  )
}

