import { useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { SideNav } from '@renderer/components/SideNav'
import { AboutPopup } from '@renderer/popups/AboutPopup'
import { useSettings } from '@renderer/features/settings/settings-context'
import { appClient } from '@renderer/features/app/app.api'

import {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarSeparator,
  MenubarShortcut
} from '@renderer/shadcn/ui/menubar'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

function AppMenuBar({ className }: { className?: string }): React.JSX.Element {
  const [aboutDialogOpen, setAboutDialogOpen] = useState<boolean>(false)
  const navigate = useNavigate()
  const { colorScheme, toggleColorSchemeMode } = useSettings()

  return (
    <>
      <Menubar className={['shrink-0 p-1 rounded-none', className].filter(Boolean).join(' ')}>
        <MenubarMenu>
          <MenubarTrigger className="py-0.5">File</MenubarTrigger>
          <MenubarContent>
            <MenubarGroup>
              <MenubarItem>
                New Tab <MenubarShortcut>⌘T</MenubarShortcut>
              </MenubarItem>
              <MenubarItem>New Window</MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem onClick={() => appClient.exit()}>Exit</MenubarItem>
            </MenubarGroup>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger className="py-0.5">View</MenubarTrigger>
          <MenubarContent>
            <MenubarGroup>
              <MenubarItem onClick={() => toggleColorSchemeMode()}>
                {colorScheme.mode === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </MenubarItem>
            </MenubarGroup>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger className="py-0.5">Help</MenubarTrigger>
          <MenubarContent>
            <MenubarGroup>
              <MenubarItem onClick={() => setAboutDialogOpen(true)}>About</MenubarItem>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem>License</MenubarItem>
            </MenubarGroup>
            {import.meta.env.DEV ? (
              <>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem onClick={() => void navigate({ to: '/ui-kit' })}>UI Kit</MenubarItem>
                </MenubarGroup>
              </>
            ) : null}
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <AboutPopup open={aboutDialogOpen} onOpenChange={setAboutDialogOpen} />
    </>
  )
}

export function AppLayout(): React.JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const mainScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const viewport = mainScrollRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]'
    )
    if (viewport) {
      viewport.scrollTop = 0
    }
  }, [pathname])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <AppMenuBar />
      <div className="flex min-h-0 grow flex-row">
        <SideNav />
        <ScrollArea ref={mainScrollRef} className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <main className="min-w-0 p-6">
            <Outlet />
          </main>
        </ScrollArea>
      </div>
    </div>
  )
}
