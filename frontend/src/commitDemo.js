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
    files: remaining, selected: remaining.map(f => f.path), draft: null,
    history: [{ id, time, message: message.trim(), files }, ...repo.history],
  }
}
