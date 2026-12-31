// Each sample is a single unified diff hunk, starting at line one.
function file(path, en, zh, patch) {
  return { path, en, zh, lines: patch.split('\n') }
}

const examples = {
  web: [
    file('src/TaskList.jsx', 'filter tasks by status', '按状态筛选任务', ` export function TaskList({ tasks }) {
+  const [status, setStatus] = React.useState('all')
+  const visible = tasks.filter(task =>
+    status === 'all' || task.status === status
+  )
   return (
     <section>
-      <TaskTable rows={tasks} />
+      <StatusFilter value={status} onChange={setStatus} />
+      <TaskTable rows={visible} />
     </section>
   )
 }`),
    file('src/tasks.css', 'highlight active filters', '突出显示选中的筛选项', ` .filter {
   padding: 6px 12px;
-  color: var(--text);
+  color: var(--muted);
+}
+.filter[aria-pressed="true"] {
+  background: var(--raised);
+  color: var(--accent);
 }`),
    file('tests/tasks.spec.js', 'test status filtering', '测试任务状态筛选', `+import { test, expect } from '@playwright/test'
+
+test('filter completed tasks', async ({ page }) => {
+  await page.goto('/tasks')
+  await page.getByText('Completed').click()
+  await expect(page.locator('tbody tr')).toHaveCount(2)
+})`),
  ],
  core: [
    file('src/queue.js', 'prevent duplicate jobs', '防止任务重复入队', ` export function enqueue(queue, job) {
-  queue.push(job)
+  if (queue.some(item => item.id === job.id)) {
+    return false
+  }
+  queue.push(job)
+  return true
 }`),
    file('test/queue.test.js', 'test duplicate jobs', '测试重复任务拦截', ` import { enqueue } from '../src/queue.js'
+test('rejects duplicate jobs', () => {
+  const queue = [{ id: 7 }]
+  expect(enqueue(queue, { id: 7 })).toBe(false)
+  expect(queue).toHaveLength(1)
+})`),
  ],
  docs: [
    file('guide/setup.md', 'update setup instructions', '更新本地启动说明', ` # Quick start
-Run npm install.
+Use Node.js 22.12 or newer.
+
+1. Run npm ci.
+2. Run npm run dev.
+3. Open the local URL.`),
  ],
}

export function sampleRepo(project) {
  const scope = project.split('/').pop()
  const files = Object.hasOwn(examples, scope) ? examples[scope] : examples.web
  return {
    files, selected: files.map(f => f.path), draft: null,
    history: [{
      id: ({ web: '8b31ea2', docs: 'af256be', core: 'c530fa1' })[scope] || '345af21',
      message: 'docs: add project overview', author: 'OpenBOT',
      files: [file('README.md', '', '', '+# ' + project + '\n+\n+Part of the OpenBOT workspace.')],
    }],
  }
}

export function generateMessage(project, files, t) {
  if (!files.length) return ''
  const scope = project.split('/').pop()
  const type = files.every(f => f.path.endsWith('.md')) ? 'docs'
    : files.every(f => f.path.startsWith('test')) ? 'test'
    : scope === 'core' ? 'fix' : 'feat'
  const [title, ...details] = files.map(f => t(f.en, f.zh))
  return type + '(' + scope + '): ' + title +
    (details.length ? '\n\n' + details.map(line => '- ' + line).join('\n') : '')
}

export function commitChanges(repo, message, id, time) {
  const files = repo.files.filter(f => repo.selected.includes(f.path))
  if (!files.length || !message.trim()) return repo
  const remaining = repo.files.filter(f => !repo.selected.includes(f.path))
  return {
    ...repo, files: remaining, selected: remaining.map(f => f.path), draft: null,
    history: [{ id, time, message: message.trim(), files, target: targetOf(repo) }, ...repo.history],
  }
}

function targetOf(repo) {
  return repo.github ? { repository: repo.github.repository, branch: repo.github.branch } : null
}

export function repositoryName(value) {
  const name = value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/i, '')
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_.-]{1,100}$/i.test(name) &&
    !name.endsWith('/.') && !name.endsWith('/..') ? name : ''
}

export function validBranch(branch) {
  return !!branch && branch !== 'HEAD' && !branch.startsWith('-') && !branch.endsWith('.') &&
    !/[\s\x00-\x1f\x7f~^:?*\[\\]/.test(branch) && !branch.includes('..') && !branch.includes('@{') &&
    branch.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.lock'))
}

export const defaultTemplate = 'feat: {title} (#{id})'

export function deliveryMessage(template, task) {
  return template.replace(/\{(title|id)\}/g, (_, key) => task[key])
}

// A receipt stands in for the task's patch. Never consume unrelated files from manual review.
export function commitDelivery(state, task, manual) {
  const project = task.source || state.workspace?.name
  const repo = state.repos?.[project]
  const config = repo?.github
  if (!config?.auto || (config.manualOnly && !manual)) return state
  if (state.sources.length && !state.sources.includes(project)) return state
  const author = state.crew[task.agent].name
  const entry = {
    id: 'a' + task.id.toString(16).padStart(6, '0'), time: task.finished, taskId: task.id,
    author, target: targetOf(repo), message: deliveryMessage(config.template, task),
    files: [file('deliveries/' + task.id + '.md', '', '', '+# ' + task.title + '\n+\n+Approved by ' +
      (manual ? 'manual review' : 'auto-review') + '\n+Agent: ' + author)],
  }
  let automatic = 0
  const history = [entry, ...repo.history].filter(item => !item.taskId || ++automatic <= 80)
  return { ...state, repos: { ...state.repos, [project]: { ...repo, history } } }
}
