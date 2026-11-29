"use client"

import { createBrowserSupabaseClient } from "@/lib/supabase-browser"
import { useEffect, useState, useRef, useCallback } from "react"
import { UserCircle } from "lucide-react"

interface CollaborativePresenceProps {
  documentId: string
  userName: string
  userAvatarUrl?: string | null
}

interface PresenceUser {
  user_id: string
  user_name: string | null
  user_avatar_url: string | null
  cursor_position: { x: number; y: number } | null
  selection: { start: number; end: number } | null
  last_seen_at: string
  color?: string
}

const USER_COLORS = [
  "#ef4444", "#f97316", "#facc15", "#22c55e", "#06b6d4",
  "#3b82f6", "#8b5cf6", "#d946ef", "#ec4899", "#14b8a6",
]

export function CollaborativePresence({
  documentId,
  userName,
  userAvatarUrl,
}: CollaborativePresenceProps) {
  const [users, setUsers] = useState<PresenceUser[]>([])
  const [cursorPosition, setCursorPosition] = useState<{ x: number; y: number } | null>(null)
  const supabase = createBrowserSupabaseClient()
  const channelRef = useRef<any>(null)
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const colorRef = useRef(USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)])

  const sendHeartbeat = useCallback(async () => {
    try {
      await fetch("/api/collaboration/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: documentId,
          user_name: userName,
          user_avatar_url: userAvatarUrl,
          cursor_position: cursorPosition ?? { x: 0, y: 0 },
          selection: {},
        }),
      })
    } catch {
      // heartbeat failures are non-fatal
    }
  }, [documentId, userName, userAvatarUrl, cursorPosition])

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const editor = document.querySelector('[role="textbox"]')
    if (!editor) return
    const rect = editor.getBoundingClientRect()
    setCursorPosition({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    })
  }, [])

  useEffect(() => {
    const editor = document.querySelector('[role="textbox"]')
    editor?.addEventListener("mousemove" as any, handleMouseMove)
    return () => editor?.removeEventListener("mousemove" as any, handleMouseMove)
  }, [handleMouseMove])

  useEffect(() => {
    if (!documentId) return

    const channel = supabase.channel(`document:${documentId}`)

    channel
      .subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") {
          await (channel.presence as any).track({
            user_id: userName,
            user_name: userName,
            user_avatar_url: userAvatarUrl ?? null,
            cursor_position: { x: 0, y: 0 },
            selection: {},
            color: colorRef.current,
          })
        }
      })

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState()
        const presenceList = (Object.values(state) as any[][]).flat()
        setUsers(presenceList as unknown as PresenceUser[])
      })

    channelRef.current = channel

    sendHeartbeat()
    heartbeatRef.current = setInterval(sendHeartbeat, 15000)

    fetch(`/api/collaboration/presence?document_id=${documentId}`)
      .then((res) => res.json())
      .then((data) => setUsers(data.presence ?? []))
      .catch(() => {})

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current)
      supabase.removeChannel(channel)
    }
  }, [documentId, sendHeartbeat, supabase])

  return (
    <div className="flex items-center gap-2 px-3 py-1 bg-muted/50 rounded-full border border-input/50" aria-label="Document collaborators">
      <div className="flex items-center gap-1">
        <UserCircle className="h-4 w-4 text-muted-foreground" />
        <span className="text-xs font-medium text-muted-foreground">
          {users.length} viewer{users.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="flex gap-1">
        {users.map((u) => (
          <div
            key={u.user_id}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border"
            title={u.user_name ?? "Unknown user"}
            aria-label={`Collaborator: ${u.user_name ?? "Anonymous"}`}
            style={{
              backgroundColor: `${u.color ?? colorRef.current}15`,
              borderColor: `${u.color ?? colorRef.current}40`,
              color: u.color ?? colorRef.current,
            }}
          >
            <div
              className="h-2 w-2 rounded-full border border-white border-1"
              style={{ backgroundColor: u.color ?? colorRef.current }}
            />
            <span>{u.user_name ?? "Anonymous"}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
