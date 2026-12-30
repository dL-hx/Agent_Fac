import { GitBranch, GitPullRequest, ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export function RepositoriesPage({ tr }) {
  const [repos, setRepos] = useState([])
  useEffect(() => { fetch(`${API_BASE}/api/repositories`).then(response => response.ok ? response.json() : []).then(setRepos).catch(() => undefined) }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('代码仓库', 'REPOSITORIES')} title={tr('代码仓库', 'Repositories')} description={tr('每个仓库、分支和 PR 都对应工厂任务。', 'Repositories, branches, and pull requests connected to factory tasks.')} /><div className="page-panel repo-list">{repos.map(repo => <div className="repo-row" key={repo.repo_key}><div className="repo-icon"><GitBranch size={16} /></div><div className="repo-main"><strong>{repo.name}</strong><span><GitBranch size={12} />{repo.branch} · {tr('任务', 'task')} #{repo.task_key}</span></div><span className="repo-pr"><GitPullRequest size={13} />{repo.pr_status}</span><code>{repo.last_commit}</code><button className="icon-button"><ExternalLink size={14} /></button></div>)}</div></section>
}
