import {
  Aperture,
  Archive,
  BookOpen,
  CalendarDays,
  Camera,
  CloudUpload,
  FilePen,
  FolderClock,
  HardDrive,
  Home,
  Image,
  LayoutDashboard,
  Palette,
  PanelsTopLeft,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react'

export const menuGroups = [
  {
    id: 'workspace',
    label: '工作台',
    icon: LayoutDashboard,
    links: [['dashboard', '工作台', LayoutDashboard]],
  },
  {
    id: 'archive',
    label: '摄影档案',
    icon: Camera,
    links: [
      ['upload', '上传照片', CloudUpload],
      ['photos', '全部照片', Image],
      ['teacher', '周老师的镜头', Camera],
      ['young', '小小摄影师', Aperture],
      ['art', '绘画与手工', Palette],
      ['albums', '时光相册', CalendarDays],
      ['children', '成长小册', BookOpen],
    ],
  },
  {
    id: 'edit',
    label: '网站编辑',
    icon: PanelsTopLeft,
    links: [
      ['home', '首页管理', Home],
      ['pages', '页面管理', PanelsTopLeft],
      ['future', '写给未来', Send],
      ['settings', '导航与视觉设置', Settings],
    ],
  },
  {
    id: 'system',
    label: '系统管理',
    icon: Settings,
    links: [
      ['drafts', '草稿箱', FilePen],
      ['trash', '回收站', Trash2],
      ['logs', '发布记录', FolderClock],
      ['backup', '数据备份', Archive],
      ['storage', '存储管理', HardDrive],
      ['account', '账号设置', ShieldCheck],
    ],
  },
] as const

export type MenuGroup = (typeof menuGroups)[number]['id']
export type Section = (typeof menuGroups)[number]['links'][number][0]
export type SidebarMode = 'full' | 'compact' | 'hidden'

export function currentSection(): Section {
  const id = location.hash.slice(1).split('?')[0]
  return menuGroups.flatMap((group) => [...group.links]).find(([key]) => key === id)?.[0] ?? 'dashboard'
}

export function groupForSection(section: Section) {
  return menuGroups.find((group) => group.links.some(([key]) => key === section)) ?? menuGroups[0]
}

export function sidebarKey(userId: string) {
  return 'childhood-admin-sidebar:' + userId
}

export function savedSidebar(userId: string): SidebarMode {
  try {
    const mode = localStorage.getItem(sidebarKey(userId))
    if (mode === 'compact' || mode === 'hidden') return mode
  } catch {
    // Keep navigation available when storage is disabled.
  }
  return 'full'
}
