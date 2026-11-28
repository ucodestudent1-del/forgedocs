"use client"

import * as React from "react"
import { useEffect, useState, useRef } from "react"
import { X, Search, Keyboard, Command, ChevronRight } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface CommandItem {
  id: string
  label: string
  description: string
  shortcut: string
  href?: string
  onClick?: () => void
  icon?: React.ElementType
}

const COMMAND_ITEMS: CommandItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    description: "View your workspace overview",
    shortcut: "Ctrl+D",
    href: "/dashboard",
    icon: Keyboard,
  },
  {
    id: "editor",
    label: "Editor",
    description: "Open the document editor",
    shortcut: "Ctrl+E",
    href: "/editor",
    icon: Keyboard,
  },
  {
    id: "documents",
    label: "Documents",
    description: "Browse your documents",
    shortcut: "Ctrl+D",
    href: "/dashboard/documents",
    icon: Keyboard,
  },
  {
    id: "templates",
    label: "Templates",
    description: "Browse document templates",
    shortcut: "Ctrl+T",
    href: "/dashboard/templates",
    icon: Keyboard,
  },
  {
    id: "conversion",
    label: "Conversion",
    description: "Convert documents between formats",
    shortcut: "Ctrl+C",
    href: "/dashboard/conversion",
    icon: Keyboard,
  },
  {
    id: "settings",
    label: "Settings",
    description: "Manage your account settings",
    shortcut: "Ctrl+S",
    href: "/dashboard/settings",
    icon: Keyboard,
  },
  {
    id: "help",
    label: "Help Center",
    description: "Get help and support",
    shortcut: "Ctrl+H",
    href: "/help",
    icon: Keyboard,
  },
]

export function CommandPalette({
  isOpen,
  onClose,
}: {
  isOpen: boolean
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const [filtered, setFiltered] = useState<CommandItem[]>(COMMAND_ITEMS)

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus()
      setFiltered(COMMAND_ITEMS)
    }
  }, [isOpen])

  useEffect(() => {
    setFiltered(
      COMMAND_ITEMS.filter((item) =>
        item.label.toLowerCase().includes(query.toLowerCase()) ||
        item.description.toLowerCase().includes(query.toLowerCase())
      )
    )
  }, [query])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="bg-background border border-input rounded-xl shadow-2xl w-full max-w-md mx-4 p-1"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-input">
          <CardTitle className="text-lg">Commands</CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-4 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              id="command-search"
              placeholder="Type a command..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9 min-h-[44px]"
              autoFocus
            />
          </div>
          <Card>
            <CardContent className="p-2">
              <div className="space-y-1">
                {filtered.length > 0 ? (
                  filtered.map((item) => (
                    <Button
                      key={item.id}
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (item.href) {
                          window.location.href = item.href
                        }
                        if (item.onClick) {
                          item.onClick()
                        }
                        onClose()
                      }}
                      className="flex items-center justify-between w-full text-left min-h-[44px] px-3 py-2"
                    >
                      <div className="flex items-center gap-3">
                        {item.icon && <item.icon className="h-4 w-4 text-muted-foreground" />}
                        <div>
                          <div className="font-medium">{item.label}</div>
                          <div className="text-xs text-muted-foreground">{item.description}</div>
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground">{item.shortcut}</span>
                    </Button>
                  ))
                ) : (
                  <div className="p-4 text-center text-muted-foreground text-sm">
                    No commands found
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
          <div className="text-xs text-muted-foreground text-center">
            Press ⌘K to open
          </div>
        </div>
      </div>
    </div>
  )
}
