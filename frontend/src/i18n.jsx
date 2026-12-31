import { createContext, useContext, useEffect, useState } from 'react'

const translations = {
  'Software factory': '软件工厂', 'Crew': '员工', 'Todo': '待领取', 'Working': '进行中',
  'Ready': '待审核', 'Shipped': '已交付', 'To approve': '待审核', 'online': '在线',
  'agents': '名员工', 'sources': '个来源', 'On a schedule': '自动运行', 'Next in line': '排队中',
  'Claiming task': '自动领取', 'Writing code': '编写代码', 'Fixing bugs': '修复 Bug',
  'Running tests': '运行测试', 'Awaiting review': '等待审核', 'Tests pass': '测试通过',
  'Feature': '功能', 'Design': '设计', 'Bug': '缺陷', 'Safety': '安全', 'Speed': '性能',
  'Close': '关闭', 'Agent details': '员工详情', 'Task details': '任务详情', 'Recently shipped': '最近交付',
  'Ship welcome tour': '发布新手引导', 'Update navigation': '更新导航栏', 'Cache profile photos': '缓存用户头像',
  'Fix empty inbox': '修复收件箱空白', 'Revoke old invites': '撤销过期邀请', 'Add team roles': '添加团队角色',
  'Fix table overflow': '修复表格溢出', 'Lazy load charts': '按需加载图表', 'Redesign tooltips': '重新设计提示框',
  'Improve breadcrumbs': '优化面包屑导航', 'Add project labels': '添加项目标签', 'Deduplicate alerts': '清除重复提醒',
  'Speed up imports': '加速数据导入', 'Protect draft links': '限制草稿链接访问', 'Add offline mode': '添加离线模式',
  'Fix iOS scrolling': '修复 iOS 滚动', 'Show sync history': '显示同步历史', 'Cache search results': '缓存搜索结果',
  'Send digest email': '发送摘要邮件', 'Fix stale filters': '修复筛选器缓存', 'Add team invites': '添加团队邀请',
  'Align form labels': '对齐表单标签', 'Fix image rotation': '修复图片旋转', 'Trim app bundle': '缩减应用体积',
  'Manage webhooks': '管理 Webhook', 'Fix time zone bug': '修复时区错误', 'Upgrade database': '升级数据库',
  'Fix footer links': '修复页脚链接', 'Shorter checkout': '精简结算流程', 'Save filter views': '保存筛选视图',
  'Add status page': '新增状态页', 'Undo for deletes': '支持撤销删除', 'Keyboard shortcuts': '添加键盘快捷键',
  'Retry webhooks': '重试 Webhook', 'Resize uploads': '调整上传图片尺寸', 'Add CSV export': '添加 CSV 导出',
  'Faster cold start': '加快冷启动', 'Order search': '添加订单搜索', 'Fix date picker': '修复日期选择器',
  'Refresh billing UI': '改版账单界面', 'Sanitize comments': '过滤评论内容', 'Add audit log': '添加审计日志',
  'Limit API calls': '限制 API 调用频率', 'Shorten URLs': '生成短链接', 'Import from a sheet': '从表格导入',
  'Receipts as PDF': '导出 PDF 收据', 'Sort by last reply': '按最新回复排序', 'Polish empty states': '优化空状态',
  'Fix avatar cropping': '修复头像裁切', 'Preload fonts': '预加载字体', 'Add activity filters': '添加动态筛选',
  'Remember tabs': '记住标签页', 'Fix chart legends': '修复图表图例', 'Add team calendar': '添加团队日历',
  'Batch notifications': '合并通知', 'Update icons': '更新图标', 'Restore drafts': '恢复草稿',
  'Archive projects': '归档项目', 'Improve contrast': '改善文字对比度',
}

const en = text => text
const zh = (text, translation) => translation ?? (Object.hasOwn(translations, text) ? translations[text] : text)
const Locale = createContext(null)

export function useT() {
  return useContext(Locale).chinese ? zh : en
}

export function LanguageProvider({ children }) {
  const [chinese, setChinese] = useState(() => {
    try { return localStorage.getItem('openbot.lang') === 'zh' } catch { return false }
  })
  useEffect(() => {
    document.documentElement.lang = chinese ? 'zh-CN' : 'en'
    document.title = (chinese ? zh : en)('Software factory') + ' · OpenBOT'
    try { localStorage.setItem('openbot.lang', chinese ? 'zh' : 'en') } catch { /* Session only. */ }
  }, [chinese])
  return <Locale.Provider value={{ chinese, setChinese }}>{children}</Locale.Provider>
}

export function LanguageSwitch() {
  const { chinese, setChinese } = useContext(Locale)
  const label = chinese ? 'Switch to English' : '切换为中文'
  return (
    <button className="icon-button" aria-label={label} title={label} onClick={() => setChinese(!chinese)}>
      {chinese ? 'EN' : '中'}
    </button>
  )
}
