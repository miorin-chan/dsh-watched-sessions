import { click, completeSession, fixtureText, menuItem, moveAway, newSessionButton, openSessionMenu, q as query, renameSession, sessionRow, type Page, type Pilot, type SceneContext } from '@miorin/dsh-plugin-shots'

const section = '[data-dsh-watched-sessions-area]'
const finder = query(section)
const menu = query('[data-context-menu][role="menu"]')

function stage({ locale, pick }: SceneContext) {
  const namedTitle = pick('核对暗色主题', 'Check the dark theme')
  return { namedTitle, first: sessionRow(namedTitle), action: menuItem(pick('设为常驻', 'Watch')), text: fixtureText(locale) }
}

async function openFirstAction(page: Page, context: SceneContext) {
  const { locale, pick } = context
  const { namedTitle, first, action } = stage(context)
  if (!await page.eval(`Boolean(${first})`)) {
    await completeSession(page, pick('请核对暗色主题的截图。', 'Please check the dark theme screenshots.'), locale)
    await renameSession(page, namedTitle, locale)
  }
  if (!await page.eval(`Boolean(${action})`)) await openSessionMenu(page, first)
}

export default {
  locales: ['zh', 'en'],
  scenes: [
    {
      id: 'entry',
      async capture(page, context) {
        const { namedTitle, first, action } = stage(context)
        await openFirstAction(page, context)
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
      async capture(page, context) {
        const { locale, pick } = context
        const { namedTitle, action, text } = stage(context)
        await openFirstAction(page, context)
        await click(page, action)
        await page.waitFor(`Boolean(${sessionRow(namedTitle, section)})`)
        await click(page, newSessionButton(locale))
        await page.waitFor(`(${sessionRow(text.newSession)})?.getAttribute('aria-selected') === 'true'
          && document.querySelector('[data-composer-input][aria-label^="${pick('描述你想要构建的内容', 'Describe what you want to build')}"]')?.getClientRects().length`)
        await completeSession(page, undefined, locale)
        await openSessionMenu(page, sessionRow(text.title))
        await click(page, action)
        await moveAway(page)
        const witness = await page.waitFor(`(() => {
          const section = ${finder}
          const button = section?.querySelector('[data-dsh-watched-sessions-header] button')
          const rows = [...(section?.querySelectorAll('[data-row-key^="session:"]') ?? [])]
            .filter(row => row.getClientRects().length && !row.closest('[inert]')).map(row => row.children[1].textContent)
          if (section?.getAttribute('aria-label') !== ${JSON.stringify(pick('常驻会话', 'Watched'))} || button?.dataset.view !== 'all'
            || rows.join('|') !== ${JSON.stringify(`${namedTitle}|${text.title}`)}) return false
          if (button.querySelector('[aria-hidden="true"]').textContent.trim() !== '2') return false
          return { section: section.getAttribute('aria-label'), view: button.dataset.view, count: Number(button.querySelector('[aria-hidden="true"]').textContent), rows }
        })()`)
        return { finder, padding: 6, witness }
      },
    },
  ],
} satisfies Pilot
