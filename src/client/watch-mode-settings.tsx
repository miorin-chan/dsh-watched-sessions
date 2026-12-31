import { IconClockOutlineMedium, IconPanelLeftOutlineMedium, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsHooks, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { KnobRow, KnobsPanel, useKnobConfigForm, useKnobField } from '@miorin/dsh-plugin-knobs-ui'
import { useId, useSyncExternalStore } from 'react'
// @deepseek-ai/dsh-client-ui-workspace 0.3.0-rc.4, src/client/rows/Rows.module.css: rowResting, timestamp, time, hoverContent, hoverTime.
import rowsCss from '@deepseek-ai/dsh-client-ui-workspace/src/client/rows/Rows.module.css'
import iconSvg from '../../icon.svg'
import type { WatchedTranslate } from './labels'
import { WATCH_PLUGIN_ICON_DATA_URI, type WatchMode } from './watch-mode'
import type { Watched, WatchedView } from './watched'
import css from './watched.module.css'

const toSvgDataUrl = (svg: string): string => `data:image/svg+xml;base64,${btoa(svg)}`
const WATCHED_ICON = toSvgDataUrl(iconSvg)
const WATCHED_ICON_TRIMMED = toSvgDataUrl(iconSvg.trim())

// @deepseek-ai/dsh-client-ui-plugin-manager 0.2.2-rc.5, lib/types/client/slot-contract.d.ts:
// plugins.bundle.config.
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugins.bundle.config': {
      kind: 'keyed'
      scope: 'root'
      owner: { readonly view: 'summary' | 'page' }
    }
  }
}

function escapeCssUrl(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

function escapeCssAttr(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

export function buildWatchModeCss(iconRaw: string, iconTrimmed: string): string {
  const selectors = [iconRaw, iconTrimmed]
    .filter((src, index, all) => src !== '' && all.indexOf(src) === index)
    .map(src => `img[src="${escapeCssAttr(src)}"]`)
  const iconRule = selectors.length === 0
    ? ''
    : `${selectors.join(',\n')} {\n  content: url("${escapeCssUrl(WATCH_PLUGIN_ICON_DATA_URI)}");\n}\n`
  return `${iconRule}.${rowsCss.rowResting}:has(.${css.runtimeTime}) > .${rowsCss.timestamp} {
  display: none;
}
.${rowsCss.rowResting}:has(> .${rowsCss.time}:not(.${rowsCss.timestamp}):not(.${css.runtimeTime})) > .${css.runtimeTime} {
  display: none;
}
.${rowsCss.hoverContent}:has(.${css.hoverRuntime}) > .${rowsCss.hoverTime}:not(.${css.hoverRuntime}) {
  display: none;
}
`
}

const DEFAULT_VIEW_CONTROL = 'dsh-watched-sessions-default-view'
const SETTINGS_STYLES = `
[data-dsh-default-view] .${DEFAULT_VIEW_CONTROL} {
  grid-auto-columns: minmax(0, 1fr);
  min-width: 0;
}
.${DEFAULT_VIEW_CONTROL} [role='tab'] {
  min-width: 0;
  min-height: 28px;
  height: auto;
  padding-inline: 8px;
  white-space: normal;
  overflow-wrap: anywhere;
}
`

export function WatchedSettings({ view, defaultView, watchMode, t }: {
  view: 'summary' | 'page'
  defaultView: Watched['defaultView']
  watchMode: WatchMode
  t: PropsLocale<'dsh-watched-sessions'>['t'] | WatchedTranslate
}) {
  const id = useId()
  const { profile, form } = defaultView
  const { status } = useKnobConfigForm(form)
  const { view: saved } = useSyncExternalStore(profile.subscribe, profile.getSnapshot)
  const field = useKnobField<WatchedView>({
    value: saved,
    status: !profile.isReady() && status === 'ready' ? 'loading' : status,
    writable: profile.isWritable(),
    save: next => profile.set('view', next),
  })
  const enabled = useSyncExternalStore(watchMode.subscribe, watchMode.getSnapshot)
  if (view !== 'page') return null
  const defaultViewLabel = t('defaultView')
  const label = t('watchMode')
  return (
    <KnobsPanel scope="@miorin/dsh-watched-sessions" heading={t('settingsSection')}
      styles={SETTINGS_STYLES} data-dsh-watched-sessions-settings="">
      <KnobRow
        data-dsh-default-view=""
        wrap="wide"
        icon={<IconPanelLeftOutlineMedium size={16} />}
        title={defaultViewLabel}
        description={t('defaultViewHint')}
        aria-busy={field.busy || undefined} feedback={field.rowFeedback(t, `${id}-status`)}
        control={
          <SegmentedControl<WatchedView>
            id={id}
            className={DEFAULT_VIEW_CONTROL}
            label={`${t('settingsSection')} · ${defaultViewLabel}`}
            value={field.committed}
            disabled={field.disabled}
            options={[
              { value: 'all', label: t('viewAll') },
              { value: 'collapsed', label: t('viewCollapsed') },
              { value: 'attention', label: t('viewAttention') },
            ]}
            onChange={next => { void field.commit(next) }}
          />
        }
      />
      <KnobRow
        data-dsh-watched-sessions-watch-mode-setting=""
        icon={<IconClockOutlineMedium size={16} />}
        title={label}
        onTitleClick={() => { watchMode.setEnabled(!enabled) }}
        description={`${t('watchModeHint')} ${t('localOnly')}`}
        control={<Switch checked={enabled} onChange={next => { watchMode.setEnabled(next) }} label={label} />}
      />
    </KnobsPanel>
  )
}

export function WatchModeOverlay({ useWatchMode }: PropsHooks<{ watchMode: import('@deepseek-ai/dsh-client-ui-slots').HostObservable<boolean> }>) {
  const enabled = useWatchMode(value => value)
  if (!enabled) return null
  return <style data-dsh-watched-sessions-watch-mode-styles="">{buildWatchModeCss(WATCHED_ICON, WATCHED_ICON_TRIMMED)}</style>
}
