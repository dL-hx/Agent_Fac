export function taskProgress(status) {
  return {
    succeeded: 100,
    running: 65,
    failed: 12,
    manual: 30,
    pending: 0,
  }[status] ?? 0
}
