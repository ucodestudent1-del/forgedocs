"use client"

import React, { useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api-client"
import { useToast } from "@/components/ui/use-toast"
import { Link2, X, Copy, Check, Clock } from "lucide-react"

interface ShareDialogProps {
  documentId: string
  onClose: () => void
}

export function ShareDialog({ documentId, onClose }: ShareDialogProps) {
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [shareUrl, setShareUrl] = useState("")
  const [expiresInDays, setExpiresInDays] = useState(7)
  const [submitted, setSubmitted] = useState(false)
  const { toast } = useToast()

  const handleCreateShare = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expires_in_days: expiresInDays }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Failed to create share link")
      }
      const data = await res.json()
      setShareUrl(data.shareUrl)
      setSubmitted(true)
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to create share link", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }, [documentId, expiresInDays, toast])

  const handleCopy = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ title: "Failed to copy link", variant: "destructive" })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-xl border border-border w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">Share Document</h3>
          <button onClick={onClose} className="p-2 rounded hover:bg-accent">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!submitted ? (
          <form onSubmit={handleCreateShare} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Link expires in</label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min="1"
                  max="365"
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Math.min(365, Math.max(1, parseInt(e.target.value) || 1)))}
                  className="w-20"
                />
                <span className="text-xs text-muted-foreground">days</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Anyone with the link can view the document until it expires.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? <Clock className="h-4 w-4 mr-2 animate-spin" /> : <Link2 className="h-4 w-4 mr-2" />}
                Create Link
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/50">
              <div className="flex items-center gap-3">
                <input
                  id="share-url"
                  readOnly
                  value={shareUrl}
                  className="flex-1 bg-transparent text-sm text-foreground"
                />
                <Button
                  size="icon"
                  onClick={handleCopy}
                  className="h-8 w-8"
                  title="Copy link"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Share this link with others. Expires in {expiresInDays} day{expiresInDays !== 1 ? "s" : ""}.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
