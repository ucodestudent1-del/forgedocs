"use client"

import React, { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  LayoutDashboard,
  FileText,
  FolderOpen,
  FilePen,
  FileStack,
  Wrench,
  RefreshCw,
  Bot,
  FileSignature,
  FileImage,
  PenTool,
  Share2,
  History,
  Bell,
  CreditCard,
  Settings,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  X,
  Home,
  Upload,
  Download,
  Search,
  Zap,
  Shield,
  Users,
  Archive,
  Building2,
  Plus,
} from "lucide-react"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api-client"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
  badge?: string
  children?: NavItem[]
}

interface NavSection {
  title: string
  icon?: React.ElementType
  items: NavItem[]
}

export function Sidebar({
  isOpen,
  onClose,
  userEmail,
  userInitial = "U",
}: {
  isOpen: boolean
  onClose: () => void
  userEmail?: string | null
  userInitial?: string
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [expandedSections, setExpandedSections] = useState<string[]>([])
  const [isClient, setIsClient] = useState(false)
  const [navSearch, setNavSearch] = useState("")
  const [workspaces, setWorkspaces] = useState<{ id: string; name: string }[]>([])
  const [activeWorkspace, setActiveWorkspace] = useState<{ id: string; name: string } | null>(null)
  const [workspacesLoading, setWorkspacesLoading] = useState(true)
  const { toast } = useToast()

  const NAV_SECTIONS: NavSection[] = [
    {
      title: "Workspace",
      icon: Home,
      items: [
        { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { href: "/dashboard/documents", label: "Documents", icon: FileText },
        { href: "/dashboard/files", label: "My Files", icon: FolderOpen },
        { href: "/editor", label: "Editor", icon: FilePen },
        { href: "/dashboard/templates", label: "Templates", icon: FileStack },
        { href: "/dashboard/tools", label: "Tools", icon: Wrench },
      ],
    },
    {
      title: "Conversion & AI",
      icon: Zap,
      items: [
        { href: "/dashboard/conversion", label: "Conversion", icon: RefreshCw },
        { href: "/dashboard/ai-assistant", label: "AI Assistant", icon: Bot },
        { href: "/dashboard/pdf-tools", label: "PDF Tools", icon: FileImage },
        { href: "/dashboard/e-signatures", label: "E-Signatures", icon: FileSignature },
      ],
    },
    {
      title: "Manage",
      icon: Users,
      items: [
        { href: "/dashboard/shared", label: "Shared", icon: Share2 },
        { href: "/dashboard/activity", label: "Activity", icon: History },
        { href: "/dashboard/notifications", label: "Notifications", icon: Bell, badge: "3" },
        { href: "/dashboard/usage", label: "Usage", icon: CreditCard },
      ],
    },
    {
      title: "Other",
      icon: Shield,
      items: [
        { href: "/dashboard/settings", label: "Settings", icon: Settings },
        { href: "/help", label: "Help", icon: HelpCircle },
      ],
    },
  ]

  useEffect(() => {
    setExpandedSections(NAV_SECTIONS.map((s) => s.title))
  }, [])

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function loadWorkspaces() {
      try {
        const res = await apiFetch("/api/accounts")
        if (res.ok && !cancelled) {
          const data = await res.json()
          const accounts = (data.accounts || []).map((a: { id: string; name: string }) => ({ id: a.id, name: a.name }))
          setWorkspaces(accounts)
          if (accounts.length > 0 && !activeWorkspace) {
            setActiveWorkspace(accounts[0])
          }
        }
      } catch {
        // Workspace load failure is non-fatal
      } finally {
        if (!cancelled) setWorkspacesLoading(false)
      }
    }
    loadWorkspaces()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (pathname) onClose()
  }, [pathname, onClose])

  const toggleSection = (title: string) => {
    setExpandedSections((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]
    )
  }

  const isActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard"
    return pathname.startsWith(href)
  }

  const isMobile = isClient && typeof window !== "undefined" && window.innerWidth < 1024

  if (!isOpen && isMobile) {
    return null
  }

  return (
    <>
      {isOpen && isMobile ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className="fixed lg:static left-0 top-0 z-50 h-full border-r bg-card flex flex-col lg:z-auto w-64"
      >
        <div className="flex items-center justify-between h-16 px-3 border-b">
          <div className="flex items-center gap-2">
            <span className="font-bold text-lg tracking-tight text-primary">
              ForgeDocs
            </span>
          </div>
          <div className="flex items-center gap-1">
            {workspacesLoading ? (
              <div className="h-8 w-8 rounded-full bg-muted animate-pulse" />
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 w-8 gap-1 p-0">
                    <Building2 className="h-4 w-4" />
                    <span className="hidden sm:inline text-xs font-medium truncate max-w-[80px]">
                      {activeWorkspace?.name ?? "Workspace"}
                    </span>
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem className="text-xs">
                    {workspaces.length === 0 ? "No workspaces" : workspaces.length + " workspace" + (workspaces.length !== 1 ? "s" : "")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {workspaces.map((ws) => (
                    <DropdownMenuItem
                      key={ws.id}
                      onClick={() => setActiveWorkspace(ws)}
                      className={`flex items-center gap-2 text-xs ${activeWorkspace?.id === ws.id ? "bg-primary/10 text-primary" : ""}`}
                    >
                      <Building2 className="h-3 w-3" />
                      {ws.name}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => {
                    // Create new workspace
                  }} className="text-xs">
                    <Plus className="h-3 w-3 mr-1" /> New workspace
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          {isMobile ? (
            <button
              onClick={onClose}
              className="p-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main navigation">
          <div className="mb-4">
            <Input
              placeholder="Search navigation..."
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              className="text-xs h-8 px-2"
            />
          </div>
          {NAV_SECTIONS.map((section) => {
            const filteredItems = section.items.filter((item) =>
              item.label.toLowerCase().includes(navSearch.toLowerCase())
            )
            if (navSearch && filteredItems.length === 0) return null
            const isExpanded = expandedSections.includes(section.title) || !navSearch
            return (
              <div key={section.title} className="space-y-1">
                <button
                  onClick={() => toggleSection(section.title)}
                  className={`flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground transition-colors`}
                  aria-expanded={isExpanded}
                >
                  {section.icon && (
                    <section.icon className="h-4 w-4" />
                  )}
                  <span className="flex-1 text-left">{section.title}</span>
                  <span className="ml-auto flex items-center gap-1">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 transition-transform" />
                    ) : (
                      <ChevronRight className="h-4 w-4 transition-transform" />
                    )}
                  </span>
                </button>

                <div
                  data-expanded={isExpanded}
                  className={cn(
                    "overflow-hidden transition-all duration-300",
                    isExpanded ? "max-h-[500px]" : "max-h-0"
                  )}
                >
                  {filteredItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        onClose()
                      }}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        isActive(item.href)
                          ? "bg-primary/10 text-primary border-l-2 border-primary pl-2.5"
                          : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      }`}
                      aria-current={isActive(item.href) ? "page" : undefined}
                    >
                      <item.icon
                        className={`h-5 w-5 flex-shrink-0 ${
                          isActive(item.href) ? "text-primary" : ""
                        }`}
                      />
                      <>
                        <span className="truncate">{item.label}</span>
                        {item.badge && (
                          <span className="ml-auto px-1.5 py-0.5 text-xs font-medium bg-primary/10 text-primary rounded-full">
                            {item.badge}
                          </span>
                        )}
                      </>
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
        </nav>

        <div className="p-3 border-t">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary">
              {userInitial}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">
                {userEmail || "User"}
              </p>
              <p className="text-xs text-muted-foreground truncate">Signed in</p>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={async () => {
                try {
                  await fetch("/api/auth/login", { method: "DELETE" })
                } catch {
                  // ignore
                }
                router.push("/login")
              }}
              className={`p-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors`}
              aria-label="Sign out"
            >
              <Download className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
