import { GitBranch, GitPullRequest, ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { apiFetch } from '../lib/api'

export function RepositoriesPage({ tr }) {
  const [repos, setRepos] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    apiFetch('/api/repositories').then(value => active && setRepos(value)).catch(reason => active && setError(reason.message))
    return () => { active = false }
  }, [])
  return <section className="page-view"><PageHeader eyebrow={tr('代码仓库', 'REPOSITORIES')} title={tr('代码仓库', 'Repositories')} description={tr('每个仓库、分支和 PR 都对应工厂任务。', 'Repositories, branches, and pull requests connected to factory tasks.')} /><div className="page-panel page-status">{error || `${repos.length} ${tr('个仓库', 'repositories')}`}</div><div className="page-panel repo-list">{repos.map(repo => { const url = repo.url || `https://github.com/${repo.name}`; return <div className="repo-row" key={repo.repo_key}><div className="repo-icon"><GitBranch size={16} /></div><div className="repo-main"><strong>{repo.name}</strong><span><GitBranch size={12} />{repo.branch} · {tr('任务', 'task')} #{repo.task_key}</span></div><span className="repo-pr"><GitPullRequest size={13} />{repo.pr_status}</span><code>{repo.last_commit}</code><button className="icon-button" aria-label={tr('打开仓库', 'Open repository')} onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}><ExternalLink size={14} /></button></div> })}</div>{!error && !repos.length && <div className="empty-state">{tr('暂无仓库', 'No repositories')}</div>}</section>
}
