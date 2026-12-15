// Local preparation only. No network, task execution or changes to the input files.
import { readFileSync } from 'node:fs'

const [taskFile] = process.argv.slice(2)
if (!taskFile) throw new Error('請提供 UTF-8 工單檔案，例如 node scripts/space-brief.mjs 任務.md')
const guide = readFileSync(new URL('../SPACE_DEVELOPMENT.md', import.meta.url), 'utf8')
const version = guide.match(/^v[\d.]+/m)?.[0]
if (!version || ![1,2,3,4,5,6].every(n => guide.includes('## '+n+'. '))) {
  throw new Error('請先補齊 SPACE_DEVELOPMENT.md 的版本和六節規範')
}
const task = readFileSync(taskFile, 'utf8').trim()
if (!task) throw new Error('工單不可為空')
process.stdout.write([
  '# Space 開發工單',
  '請先完整閱讀並遵循下方隨附的 SPACE_DEVELOPMENT.md ' + version + '。依第 5 節選擇回歸案例，依第 6 節回報實測。修復通用 BUG 後回寫確認原因、解法與預防措施。',
  task,
  '---',
  guide
].join('\n\n'))
