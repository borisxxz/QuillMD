// Top bar: mobile menu button, tab strip, new/split/image-host/palette buttons,
// and the Windows window controls. Extracted verbatim in behavior from App.jsx
// (phase-2 refactor, US-7).
import Tabs from '../Tabs.jsx'
import { Icon } from '../icons.jsx'
import ImageHostButton from '../ImageHostButton.jsx'
import WindowControls from '../WindowControls.jsx'
import { labelWithShortcut } from '../../lib/commands/shortcut-labels.js'

export default function Topbar({
  isMobile,
  readOnly,
  t,
  tabs,
  activeId,
  splitId,
  focusedPane,
  split,
  imageUploadCommand,
  imageHostDisabled = false,
  effectiveKeybindings,
  onActivate,
  onClose,
  onNew,
  onCloseOthers,
  onOpenRight,
  onCompareTab,
  onRename,
  onDuplicate,
  onDelete,
  onExportPdf,
  onExportHtml,
  onExportImage,
  onExportPandoc,
  onShowHistory,
  onReorder,
  onToggleSidebar,
  onToggleReadOnly,
  onToggleImmersive,
  onToggleSplit,
  formatToolbarOpen = false,
  onToggleFormatToolbar,
  onImageHostChange,
  onOpenPalette
}) {
  return (
    <div className="topbar">
      {isMobile && (
        <button
          className="icon-btn drag-no hm-menu-btn"
          title={t('cmd.files')}
          aria-label={t('cmd.files')}
          onClick={onToggleSidebar}
        >
          <Icon name="menu" size={20} />
        </button>
      )}
      <Tabs
        tabs={tabs}
        activeId={activeId}
        splitId={splitId}
        focusedPane={focusedPane}
        onActivate={onActivate}
        onClose={onClose}
        onNew={onNew}
        onCloseOthers={onCloseOthers}
        onOpenRight={onOpenRight}
        onCompareTab={onCompareTab}
        onRename={onRename}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onExportPdf={onExportPdf}
        onExportHtml={onExportHtml}
        onExportImage={onExportImage}
        onExportPandoc={onExportPandoc}
        onShowHistory={onShowHistory}
        onReorder={onReorder}
        effectiveKeybindings={effectiveKeybindings}
      />
      <div className="topbar-spacer" />
      {isMobile && (
        <button
          className={`icon-btn drag-no hm-readonly-btn${readOnly ? ' active' : ''}`}
          title={readOnly ? t('mobile.readOnlyOff') : t('mobile.readOnlyOn')}
          aria-label={readOnly ? t('mobile.readOnlyOff') : t('mobile.readOnlyOn')}
          aria-pressed={readOnly}
          onClick={onToggleReadOnly}
        >
          <Icon name={readOnly ? 'lock' : 'unlock'} size={18} />
        </button>
      )}
      <button
        className="icon-btn drag-no"
        title={labelWithShortcut(t('welcome.newFile'), 'file.new', effectiveKeybindings)}
        aria-label={t('welcome.newFile')}
        onClick={onNew}
      >
        <Icon name="plus" size={18} />
      </button>
      {!isMobile && onToggleFormatToolbar && (
        <button
          className={`icon-btn drag-no${formatToolbarOpen ? ' active' : ''}`}
          title={formatToolbarOpen ? '隐藏格式工具栏 / Hide Formatting Toolbar' : '显示格式工具栏 / Show Formatting Toolbar'}
          aria-pressed={formatToolbarOpen}
          onClick={onToggleFormatToolbar}
          style={{ fontSize: '12px', fontWeight: 700, fontFamily: 'Georgia, serif' }}
        >
          Aa
        </button>
      )}
      {!isMobile && (
        <button
          className={`icon-btn drag-no${split ? ' active' : ''}`}
          title={split ? t('split.close') : t('split.toggle')}
          aria-label={split ? t('split.close') : t('split.toggle')}
          aria-pressed={split}
          onClick={onToggleSplit}
        >
          <Icon name="columns" size={16} />
        </button>
      )}
      {!isMobile && (
        <ImageHostButton
          t={t}
          command={imageUploadCommand}
          onChange={onImageHostChange}
          disabled={imageHostDisabled}
        />
      )}
      {onToggleImmersive && (
        <button
          className="icon-btn drag-no hm-immersive-btn"
          title={labelWithShortcut(t('cmd.immersive'), 'view.immersive', effectiveKeybindings)}
          aria-label={t('cmd.immersive')}
          onClick={onToggleImmersive}
        >
          <Icon name="expand" size={16} />
        </button>
      )}
      <button
        className="icon-btn drag-no"
        title={labelWithShortcut(t('cmd.palette'), 'view.commandPalette', effectiveKeybindings)}
        aria-label={t('cmd.palette')}
        onClick={onOpenPalette}
      >
        <Icon name="command" size={16} />
      </button>
      {(window.api.platform === 'win32' || window.api.platform === 'linux') && <WindowControls t={t} />}
    </div>
  )
}
