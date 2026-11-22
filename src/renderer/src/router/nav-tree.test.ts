import { describe, expect, it } from 'vitest'
import { Home, Lock, Settings, Wrench } from 'lucide-react'
import { buildNavTree } from './nav-tree'
import type { NavSourceRoute } from './types'

function createSampleRouteTree(): NavSourceRoute {
  return {
    id: '__root__',
    children: {
      SettingsRoute: {
        id: '/settings',
        path: '/settings',
        fullPath: '/settings',
        options: {
          staticData: {
            nav: {
              label: 'Settings',
              icon: Settings,
              order: 3
            }
          }
        }
      },
      HomeRoute: {
        id: '/',
        path: '/',
        fullPath: '/',
        options: {
          staticData: {
            nav: {
              label: 'Home',
              icon: Home,
              order: 1
            }
          }
        }
      },
      ToolsRoute: {
        id: '/tools',
        path: '/tools',
        fullPath: '/tools',
        options: {
          staticData: {
            nav: {
              label: 'Tools',
              icon: Wrench,
              order: 2,
              badge: 'New'
            }
          }
        },
        children: [
          {
            id: '/tools/locked',
            path: 'locked',
            fullPath: '/tools/locked',
            options: {
              staticData: {
                nav: {
                  label: 'Locked Tool',
                  icon: Lock,
                  disabled: true,
                  order: 2
                }
              }
            }
          },
          {
            id: '/tools/formatter',
            path: 'formatter',
            fullPath: '/tools/formatter',
            options: {
              staticData: {
                nav: {
                  label: 'Formatter',
                  order: 1
                }
              }
            }
          },
          {
            id: '/tools/secret',
            path: 'secret',
            fullPath: '/tools/secret',
            options: {
              staticData: {
                nav: {
                  label: 'Hidden Tool',
                  visible: false
                }
              }
            }
          }
        ]
      },
      HiddenRoute: {
        id: '/hidden',
        path: '/hidden',
        fullPath: '/hidden',
        options: {
          staticData: {
            nav: {
              label: 'Hidden Root',
              visible: false
            }
          }
        }
      },
      NoMetaLayoutRoute: {
        id: '/_layout',
        children: [
          {
            id: '/_layout/about',
            path: '/about',
            fullPath: '/about',
            options: {
              staticData: {
                nav: {
                  label: 'About',
                  order: 4
                }
              }
            }
          }
        ]
      },
      NoNavRoute: {
        id: '/callback',
        path: '/callback',
        fullPath: '/callback'
      }
    }
  }
}

describe('buildNavTree', () => {
  it('filters hidden routes, skips routes without nav metadata, sorts by order, and preserves nested children', () => {
    const tree = buildNavTree(createSampleRouteTree())

    expect(tree.map((node) => node.meta.label)).toEqual(['Home', 'Tools', 'Settings', 'About'])
    expect(tree[0].meta.icon).toBe(Home)
    expect(tree[1].meta.badge).toBe('New')

    expect(tree[1].children.map((child) => child.meta.label)).toEqual(['Formatter', 'Locked Tool'])
    expect(tree[1].children[1].meta.disabled).toBe(true)
  })

  it('includes hidden routes when includeHidden is true', () => {
    const tree = buildNavTree(createSampleRouteTree(), { includeHidden: true })

    expect(tree.map((node) => node.meta.label)).toContain('Hidden Root')
    const toolsNode = tree.find((node) => node.id === '/tools')
    expect(toolsNode?.children.map((child) => child.meta.label)).toContain('Hidden Tool')
  })
})
