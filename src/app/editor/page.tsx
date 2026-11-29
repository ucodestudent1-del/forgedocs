"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import dynamic from "next/dynamic"
import { Button } from "@/components/ui/button"
import { FileText, Plus, Loader2, MessageCircle, Link2 } from "lucide-react"
import { useToast } from "@/components/ui/use-toast"
import { ScrollIndicator } from "@/components/ui/scroll-indicator"
import { createBrowserSupabaseClient } from "@/lib/supabase-browser"
import { YjsProvider } from "@/components/collaboration/YjsProvider"
import { CommentThread } from "@/components/documents/CommentThread"
import { ShareDialog } from "@/components/documents/ShareDialog"

const RichEditor = dynamic(() => import("@/components/editor/RichEditor").then((mod) => mod.RichEditor), {
  loading: () => (
    <div className="h-64 bg-muted rounded-lg border border-input flex items-center justify-center animate-pulse">
      <Loader2 className="h-8 w-8 text-primary animate-spin" />
    </div>
  ),
  ssr: false,
})

export default function EditorPage() {
  const [documentId, setDocumentId] = useState<string | null>(null)
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [userName, setUserName] = useState<string | null>(null)
  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null)
  const [collabUsers, setCollabUsers] = useState<any[]>([])
  const [yjsConnected, setYjsConnected] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const isMounted = useRef(false)
  const { toast } = useToast()
  const supabase = createBrowserSupabaseClient()

  useEffect(() => {
    const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "")
    const id = params.get("id")
    if (id) {
      setDocumentId(id)
      loadDocument(id)
    } else {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, avatar_url")
          .eq("id", user.id)
          .single()
        setUserName(profile?.full_name ?? user.email ?? "Anonymous")
        setUserAvatarUrl(profile?.avatar_url ?? null)
      }
    })
  }, [])

  async function loadDocument(id: string) {
    try {
      const res = await fetch(`/api/documents/${id}`)
      const data = await res.json()
      if (data.document) {
        const docContent = data.document.content || ""
        // If content is JSON (Lexical format), convert to HTML
        const html = typeof docContent === "object" ? convertLexicalToHtml(docContent) : docContent
        setContent(html)
        // Seed Y.js with the current content on mount (non-Y.js path fallback)
        if (!isMounted.current) {
          isMounted.current = true
        }
      }
    } catch (e) {
      console.error(e)
      toast({ title: "Failed to load document", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }

  async function handleSave(htmlContent: string) {
    if (!documentId) return
    setSaving(true)
    try {
      // Get CSRF token
      const csrfRes = await fetch("/api/csrf")
      const csrfData = await csrfRes.json()

      const res = await fetch(`/api/documents/${documentId}/content`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(csrfData.csrf_token ? { "X-CSRF-Token": csrfData.csrf_token } : {}),
        },
        body: JSON.stringify({ content: htmlContent }),
      })

      if (!res.ok) throw new Error("Save failed")
      toast({ title: "Document saved", variant: "success" })
    } catch (e) {
      console.error("Save failed:", e)
      toast({
        title: "Failed to save document",
        description: "Your changes may not be saved. Please try again.",
        variant: "destructive",
        action: {
          label: "Retry",
          onClick: () => handleSave(content),
        },
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleExport(format: "pdf" | "docx" | "html" | "md") {
    if (!documentId) return

    try {
      const res = await fetch(`/api/documents/${documentId}/export?format=${format}`)
      const data = await res.json()
      if (data.download_url) {
        window.location.href = data.download_url
      } else if (data.content) {
        // Fallback: download content directly
        const blob = new Blob([data.content], { type: getMimeType(format) })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `document.${format}`
        a.click()
        URL.revokeObjectURL(url)
      }
      toast({ title: `Exported as ${format.toUpperCase()}`, variant: "success" })
    } catch (e) {
      console.error("Export failed:", e)
      toast({ title: "Export failed", variant: "destructive" })
    }
  }

  function getMimeType(format: string) {
    const types: Record<string, string> = {
      pdf: "application/pdf",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      html: "text/html",
      md: "text/markdown",
    }
    return types[format] || "text/plain"
  }

  function convertLexicalToHtml(lexicalContent: any): string {
    if (!lexicalContent || !lexicalContent.children) return ""

    function convertNode(node: any): string {
      switch (node.type) {
        case "paragraph":
          if (!node.children || node.children.length === 0) return "<p><br></p>"
          return `<p>${node.children.map(convertNode).join("")}</p>`
        case "text":
          let text = node.text || ""
          if (node.bold) text = `<strong>${text}</strong>`
          if (node.italic) text = `<em>${text}</em>`
          if (node.underline) text = `<u>${text}</u>`
          if (node.strikethrough) text = `<s>${text}</s>`
          if (node.code) text = `<code>${text}</code>`
          if (node.link) text = `<a href="${node.link.url}" target="_blank" rel="noopener noreferrer">${text}</a>`
          return text
        case "heading":
          const tag = `h${node.tag || 1}`
          return `<${tag}>${node.children?.map(convertNode).join("") || ""}</${tag}>`
        case "blockquote":
          return `<blockquote>${node.children?.map(convertNode).join("") || ""}</blockquote>`
        case "list":
          const listTag = node.listType === "number" ? "ol" : "ul"
          return `<${listTag}>${node.children?.map(convertNode).join("") || ""}</${listTag}>`
        case "listitem":
          return `<li>${node.children?.map(convertNode).join("") || ""}</li>`
        case "code":
          return `<pre><code>${node.children?.map(convertNode).join("") || ""}</code></pre>`
        case "link":
          return `<a href="${node.url}" target="_blank" rel="noopener noreferrer">${node.children?.map(convertNode).join("") || ""}</a>`
        case "image":
          return `<img src="${node.src}" alt="${node.alt || ""}" style="max-width:100%;height:auto;">`
        default:
          return node.children?.map(convertNode).join("") || ""
      }
    }

    return lexicalContent.children.map(convertNode).join("")
  }

  if (loading) {
    return (
      <div className="flex dv-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="flex dv-screen bg-background">
      <button
        onClick={() => setCommentsOpen((prev) => !prev)}
        className={`fixed right-4 top-4 z-40 px-3 py-1.5 rounded-full border border-input bg-background text-xs font-medium shadow-md transition-transform ${
          commentsOpen ? "-translate-x-[340px]" : ""
        }`}
        aria-label={commentsOpen ? "Hide comments" : "Show comments"}
      >
        <MessageCircle className="h-4 w-4 mr-1" />
        {commentsOpen ? "Hide Comments" : "Show Comments"}
      </button>
      <button
        onClick={() => setShareOpen(true)}
        className="fixed right-4 top-14 z-40 px-3 py-1.5 rounded-full border border-input bg-background text-xs font-medium shadow-md"
        aria-label="Share document"
      >
        <Link2 className="h-4 w-4 mr-1" />
        Share
      </button>
      {shareOpen && <ShareDialog documentId={documentId!} onClose={() => setShareOpen(false)} />}
      <aside
        className={`fixed right-0 top-0 bottom-0 z-50 w-[360px] border-l border-input bg-background shadow-xl flex flex-col transform transition-transform duration-300 ${
          commentsOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <CommentThread documentId={documentId!} />
      </aside>
      <div className="flex-1 overflow-auto relative">
        <ScrollIndicator position="right" className="opacity-50" />
        {documentId ? (
          <>
            <YjsProvider
              documentId={documentId}
              userName={userName ?? "Anonymous"}
              userColor="#3b82f6"
              value={content}
              onUpdate={(next) => setContent(next)}
              onAwarenessUpdate={(users) => setCollabUsers(users)}
            />
            <RichEditor
              documentId={documentId}
              initialContent={content}
              userName={userName}
              userAvatarUrl={userAvatarUrl}
              onSave={handleSave}
              onExport={handleExport}
            />
          </>
        ) : (
          <div className="flex flex-col items-center justify-center dv-screen text-muted-foreground">
            <FileText className="h-16 w-16 mb-4 opacity-50" />
            <h2 className="text-xl font-medium mb-2">No Document Selected</h2>
            <p className="mb-4">Select a document from the dashboard or create a new one.</p>
            <div className="flex gap-3">
              <Button asChild>
                <a href="/dashboard">
                  <FileText className="h-4 w-4 mr-2" />
                  Documents
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href="/dashboard/document-generator">
                  <Plus className="h-4 w-4 mr-2" />
                  Create New Document
                </a>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}