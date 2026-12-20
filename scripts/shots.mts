import { click, completeSession, menuItem, moveAway, newSession, openSessionMenu, q as query, renameSession, sessionRow, type Page, type Pilot } from '@miorin/dsh-plugin-shots'

const namedTitle = '核对暗色主题'
const first = sessionRow(namedTitle)
const action = menuItem('设为常驻')
const section = '[data-dsh-watched-sessions-area]'
const finder = query(section)
const menu = query('[data-context-menu][role="menu"]')

async function openFirstAction(page: Page) {
  if (!await page.eval(`Boolean(${first})`)) {
    await completeSession(page, '请核对暗色主题的截图。')
    await renameSession(page, namedTitle)
  }
  if (!await page.eval(`Boolean(${action})`)) await openSessionMenu(page, first)
}

export default {
  scenes: [
    {
      id: 'entry',
      async capture(page) {
        await openFirstAction(page)
        const witness = await page.waitFor(`(() => {
          const row = ${first}
          const option = ${action}
          if (!row || !option || option.disabled || (${sessionRow(namedTitle, section)})) return false
          return { title: row.children[1].textContent, menuAction: option.innerText.trim() }
        })()`)
        return { finder: menu, padding: 8, witness }
      },
    },
    {
      id: 'main',
      async capture(page) {
        await openFirstAction(page)
        await click(page, action)
        await page.waitFor(`Boolean(${sessionRow(namedTitle, section)})`)
        await click(page, newSession)
        await page.waitFor(`(${sessionRow('新会话')})?.getAttribute('aria-selected') === 'true'
          && document.querySelector('[data-composer-input][aria-label^="描述你想要构建的内容"]')?.getClientRects().length`)
        await completeSession(page)
        await openSessionMenu(page)
        await click(page, action)
        await moveAway(page)
        const witness = await page.waitFor(`(() => {
          const section = ${finder}
          const button = section?.querySelector('[data-dsh-watched-sessions-header] button')
          const rows = [...(section?.querySelectorAll('[data-row-key^="session:"]') ?? [])]
            .filter(row => row.getClientRects().length && !row.closest('[inert]')).map(row => row.children[1].textContent)
          if (section?.getAttribute('aria-label') !== '常驻会话' || button?.dataset.view !== 'all'
            || rows.join('|') !== ${JSON.stringify(`${namedTitle}|发布前检查`)}) return false
          if (button.querySelector('[aria-hidden="true"]').textContent.trim() !== '2') return false
          return { section: section.getAttribute('aria-label'), view: button.dataset.view, count: Number(button.querySelector('[aria-hidden="true"]').textContent), rows }
        })()`)
        return { finder, padding: 6, witness }
      },
    },
  ],
} satisfies Pilot
