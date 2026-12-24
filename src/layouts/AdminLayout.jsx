
import { useEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import AdminSidebar from '../components/admin/AdminSidebar'
import AdminTopbar from '../components/admin/AdminTopbar'

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const menuTriggerRef = useRef(null)
  const mobileSidebarRef = useRef(null)

  useEffect(() => {
    if (!sidebarOpen) return undefined

    mobileSidebarRef.current?.querySelector('a, button')?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeMobileSidebar()
        return
      }

      if (event.key !== 'Tab') return

      const focusable = mobileSidebarRef.current?.querySelectorAll(
        'a[href], button:not([disabled])',
      )
      if (!focusable?.length) {
        event.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [sidebarOpen])

  function closeMobileSidebar() {
    setSidebarOpen(false)
    menuTriggerRef.current?.focus()
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F0F7F4]">
      {/* Desktop sidebar - keep existing green design */}
      <div className="hidden h-full shrink-0 lg:flex">
        <AdminSidebar />
      </div>

      {/* Mobile sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close sidebar"
            aria-hidden="true"
            tabIndex={-1}
            onClick={closeMobileSidebar}
            className="absolute inset-0 bg-black/40"
          />

          <div
            ref={mobileSidebarRef}
            id="mobile-admin-sidebar"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="relative z-10 h-full"
          >
            <AdminSidebar onNavigate={closeMobileSidebar} />
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Keep existing white topbar */}
        <AdminTopbar
          onMenuClick={() => setSidebarOpen(true)}
          menuTriggerRef={menuTriggerRef}
          menuExpanded={sidebarOpen}
        />

        {/* Only this admin content area changes in dark mode */}
      <main className="admin-content admin-main-scroll min-h-0 flex-1 overflow-y-auto bg-[#F0F7F4]">
  <div className="min-h-full p-4 sm:p-5 lg:p-7">
    <Outlet />
  </div>
</main>
        
      </div>
    </div>
  )
}
