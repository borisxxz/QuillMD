import { labelWithShortcut } from '../../lib/commands/shortcut-labels.js'
// Left activity bar: Home / Files / Outline / Search / collapse. Extracted
// verbatim in behavior from App.jsx (phase-2 refactor, US-7).
import { Icon } from '../icons.jsx'
import logoUrl from '../../assets/logo.png'

export default function ActivityBar({ home, sidebarMode, sidebarOpen, settingsActive, effectiveKeybindings, t, onHome, onFiles, onOutline, onSearch, onSettings, onToggleSidebar }) {
  return (
    <div className="activity-bar">
      <button
        className={`activity-item activity-home${home ? ' active' : ''}`}
        title={t('nav.home')}
        aria-label={t('nav.home')}
        aria-pressed={home}
        onClick={onHome}
      >
        <img className="activity-logo" src={logoUrl} alt="QuillMD" />
      </button>
      <button
        className={`activity-item${sidebarMode === 'files' ? ' active' : ''}`}
        title={labelWithShortcut(t('cmd.files'), 'view.showFiles', effectiveKeybindings)}
        aria-label={t('cmd.files')}
        aria-pressed={sidebarOpen && sidebarMode === 'files'}
        onClick={onFiles}
      >
        <Icon name="folder" size={20} />
      </button>
      <button
        className={`activity-item${sidebarMode === 'outline' ? ' active' : ''}`}
        title={labelWithShortcut(t('outline.title'), 'view.showOutline', effectiveKeybindings)}
        aria-label={t('outline.title')}
        aria-pressed={sidebarOpen && sidebarMode === 'outline'}
        onClick={onOutline}
      >
        <Icon name="outline" size={20} />
      </button>
      <button
        className={`activity-item${sidebarMode === 'search' ? ' active' : ''}`}
        title={labelWithShortcut(t('cmd.globalSearch'), 'view.globalSearch', effectiveKeybindings)}
        aria-label={t('cmd.globalSearch')}
        aria-pressed={sidebarOpen && sidebarMode === 'search'}
        onClick={onSearch}
      >
        <Icon name="search" size={20} />
      </button>
      <div className="activity-spacer" />
      <button
        className={`activity-item${settingsActive ? ' active' : ''}`}
        title={t('nav.settings')}
        aria-label={t('nav.settings')}
        aria-pressed={settingsActive}
        onClick={onSettings}
      >
        <Icon name="gear" size={20} />
      </button>
      <button
        className="activity-item"
        title={sidebarOpen ? t('side.collapsePane') : t('side.expandPane')}
        aria-expanded={sidebarOpen}
        aria-label={sidebarOpen ? t('side.collapsePane') : t('side.expandPane')}
        onClick={onToggleSidebar}
      >
        <Icon name={sidebarOpen ? 'panel-left-close' : 'panel-left-open'} size={20} />
      </button>
    </div>
  )
}
