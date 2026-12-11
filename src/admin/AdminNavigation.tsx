import {
  Aperture,
  ArrowUpRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  PanelLeftDashed,
  X,
} from 'lucide-react'
import {
  menuGroups,
  groupForSection,
  type MenuGroup,
  type Section,
  type SidebarMode,
} from './navigation'

type Props = {
  section: Section
  expanded: MenuGroup | null
  setExpanded: (group: MenuGroup | null) => void
  narrow: boolean
  mode: SidebarMode
  setMode: (mode: SidebarMode) => void
  closeMobile: () => void
}

export default function AdminNavigation({
  section,
  expanded,
  setExpanded,
  narrow,
  mode,
  setMode,
  closeMobile,
}: Props) {
  const activeGroup = groupForSection(section).id
  const compact = !narrow && mode === 'compact'

  return (
    <aside
      className="cms-rail"
      data-view={compact ? 'compact' : 'full'}
      id="cms-sidebar"
      aria-label="后台导航"
    >
      <header className="cms-rail-top">
        {!compact && (
          <a className="cms-brand" href="#dashboard" onClick={closeMobile}>
            <Aperture size={24} aria-hidden="true" />
            <span>童年有光</span>
          </a>
        )}
        {narrow ? (
          <button type="button" onClick={closeMobile} aria-label="关闭导航" title="关闭导航">
            <X size={17} aria-hidden="true" />
          </button>
        ) : (
          <div className="cms-rail-controls">
            <button
              type="button"
              onClick={() => setMode(compact ? 'full' : 'compact')}
              aria-label={compact ? '展开完整导航' : '切换紧凑导航'}
              title={compact ? '展开完整导航' : '切换紧凑导航'}
            >
              {compact ? (
                <PanelLeftOpen size={18} aria-hidden="true" />
              ) : (
                <PanelLeftClose size={17} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMode('hidden')}
              aria-label="隐藏导航"
              title="隐藏导航"
            >
              <PanelLeftDashed size={17} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>
      <nav aria-label="后台功能">
        {menuGroups.map(({ id, label, icon: Icon, links }) => (
          <div className="cms-menu-group" key={id} data-active={activeGroup === id}>
            {id === 'workspace' ? (
              <a
                className="cms-menu-heading"
                href="#dashboard"
                onClick={closeMobile}
                aria-current={section === 'dashboard' ? 'page' : undefined}
                title={label}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </a>
            ) : (
              <>
                <button
                  type="button"
                  className="cms-menu-heading"
                  onClick={() => setExpanded(expanded === id ? null : id)}
                  aria-expanded={expanded === id}
                  aria-controls={'cms-group-' + id}
                  title={label}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                  <ChevronDown size={14} aria-hidden="true" className="cms-menu-chevron" />
                </button>
                <div className="cms-menu-links" id={'cms-group-' + id} hidden={expanded !== id}>
                  {links.map(([key, name, LinkIcon]) => (
                    <a
                      href={'#' + key}
                      key={key}
                      onClick={closeMobile}
                      aria-current={section === key ? 'page' : undefined}
                      title={name}
                    >
                      <LinkIcon size={16} aria-hidden="true" />
                      <span>{name}</span>
                    </a>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </nav>
      <a
        className="cms-visit"
        href={import.meta.env.BASE_URL}
        target="_blank"
        rel="noreferrer"
        title="打开摄影展"
      >
        <ArrowUpRight size={17} aria-hidden="true" />
        <span>打开摄影展</span>
      </a>
    </aside>
  )
}
