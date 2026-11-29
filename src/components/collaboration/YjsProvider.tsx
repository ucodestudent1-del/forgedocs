"use client"

import { useEffect, useState, useRef, useCallback } from "react"
import * as Y from "yjs"
import { WebsocketProvider } from "y-websocket"

interface YjsProviderProps {
  documentId: string
  userName: string
  userColor: string
  onUpdate: (content: string) => void
  value: string
  onAwarenessUpdate?: (users: any[]) => void
}

export function YjsProvider({
  documentId,
  userName,
  userColor,
  onUpdate,
  value,
  onAwarenessUpdate,
}: YjsProviderProps) {
  const [connected, setConnected] = useState(false)
  const docRef = useRef<Y.Doc | null>(null)
  const textRef = useRef<Y.Text | null>(null)
  const providerRef = useRef<WebsocketProvider | null>(null)
  const awarenessUsersRef = useRef<Map<string, any>>(new Map())

  const wsUrl = process.env.NEXT_PUBLIC_COLLAB_WS_URL
    ? String(process.env.NEXT_PUBLIC_COLLAB_WS_URL)
    : (() => {
        if (typeof window === "undefined") return ""
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
        return `${protocol}//${window.location.host}/api/collab/${documentId}`
      })()

  useEffect(() => {
    const ydoc = new Y.Doc()
    const ytext = ydoc.getText("content")
    docRef.current = ydoc
    textRef.current = ytext

    ytext.observe((event: Y.YTextEvent) => {
      const content = ytext.toString()
      onUpdate(content)
    })

    const provider = new WebsocketProvider(wsUrl, documentId, ydoc, {
      params: {
        userName,
        userColor,
      },
    })
    providerRef.current = provider

    provider.on("status", (event: { status: string }) => {
      setConnected(event.status === "connected")
    })

    const awareness = provider.awareness
    awareness.on("update", () => {
      const states = Array.from(awareness.getStates().values())
      if (onAwarenessUpdate) {
        onAwarenessUpdate(states)
      }
    })

    // Initialize content from prop if Y text is empty
    if (ytext.toString() === "" && value) {
      ytext.insert(0, value)
    }

    return () => {
      provider.destroy()
      ydoc.destroy()
      docRef.current = null
      textRef.current = null
      providerRef.current = null
    }
  }, [documentId, wsUrl, userName, userColor, onUpdate, value, onAwarenessUpdate])

  const applyUpdate = useCallback((update: Uint8Array) => {
    if (docRef.current) {
      Y.applyUpdate(docRef.current, update)
    }
  }, [])

  const sendAwareness = useCallback((cursor: number, selection: { start: number; end: number }) => {
    const provider = providerRef.current
    if (!provider) return
    provider.awareness.setLocalStateField("user", {
      name: userName,
      color: userColor,
      cursor,
      selection,
    })
  }, [userName, userColor])

  return null
}

export { Y }
