"use client"

import React, { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { apiFetch } from "@/lib/api-client"
import { useToast } from "@/components/ui/use-toast"
import { formatDate } from "@/lib/utils"
import { MessageCircle, X, Clock, User, Check, CheckCheck } from "lucide-react"

interface CommentAuthor {
  id: string
  full_name: string | null
  avatar_url: string | null
  email: string | null
}

interface Comment {
  id: string
  document_id: string
  author_id: string
  content: string
  position: any
  parent_id: string | null
  resolved: boolean
  created_at: string
  updated_at: string
  profiles: CommentAuthor | null
}

interface CommentThreadProps {
  documentId: string
  onCommentAdded?: () => void
}

export function CommentThread({ documentId, onCommentAdded }: CommentThreadProps) {
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [content, setContent] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyContent, setReplyContent] = useState("")
  const { toast } = useToast()

  const fetchComments = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/comments`)
      if (!res.ok) throw new Error("Failed to load comments")
      const data = await res.json()
      setComments(data.comments ?? [])
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to load comments", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }, [documentId, toast])

  useEffect(() => {
    fetchComments()
  }, [fetchComments])

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!content.trim()) return
    setSubmitting(true)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: content.trim() }),
      })
      if (!res.ok) throw new Error("Failed to create comment")
      const data = await res.json()
      setComments((prev) => [data.comment, ...prev])
      setContent("")
      onCommentAdded?.()
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to add comment", variant: "destructive" })
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleResolve = async (comment: Comment) => {
    try {
      const res = await apiFetch(`/api/documents/${documentId}/comments/${comment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolved: !comment.resolved }),
      })
      if (!res.ok) throw new Error("Failed to update comment")
      const data = await res.json()
      setComments((prev) => prev.map((c) => (c.id === comment.id ? data.comment : c)))
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to update comment", variant: "destructive" })
    }
  }

  const handleSubmitReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault()
    if (!replyContent.trim()) return
    setSubmitting(true)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: replyContent.trim(), parent_id: parentId }),
      })
      if (!res.ok) throw new Error("Failed to add reply")
      const data = await res.json()
      setComments((prev) => [...prev, data.comment])
      setReplyingTo(null)
      setReplyContent("")
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to add reply", variant: "destructive" })
    } finally {
      setSubmitting(false)
    }
  }

  const topLevelComments = comments.filter((c) => !c.parent_id)

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 animate-spin" />
          <span className="text-sm text-muted-foreground">Loading comments...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full border-l border-input bg-muted/50">
      <div className="flex items-center justify-between px-4 py-3 border-b border-input bg-background/50">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5" />
          <h3 className="font-semibold">Comments</h3>
        </div>
        <BadgeCount resolved={comments.filter((c) => c.resolved).length} total={comments.length} />
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {topLevelComments.length === 0 && (
          <div className="text-center py-10 text-muted-foreground">
            <p className="text-sm">No comments yet</p>
          </div>
        )}
        {topLevelComments.map((comment) => (
          <div key={comment.id} className="space-y-2">
            <CommentItem
              comment={comment}
              documentId={documentId}
              onResolve={handleToggleResolve}
              onReply={() => setReplyingTo(comment.id)}
              comments={comments}
            />
            {replyingTo === comment.id && (
              <div className="ml-4 space-y-2">
                <form onSubmit={(e) => handleSubmitReply(e, comment.id)} className="space-y-2">
                  <Textarea
                    value={replyContent}
                    onChange={(e) => setReplyContent(e.target.value)}
                    placeholder="Write a reply..."
                    className="min-h-[60px]"
                  />
                  <Button type="submit" size="sm" disabled={submitting || !replyContent.trim()}>
                    {submitting ? "Sending..." : "Reply"}
                  </Button>
                </form>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-input p-3">
        <form onSubmit={handleAddComment} className="space-y-3">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Add a comment..."
            className="min-h-[80px] resize-none"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={submitting || !content.trim()}>
              {submitting ? "Posting..." : "Post"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function BadgeCount({ resolved, total }: { resolved: number; total: number }) {
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-full border">
      {total} {total === 1 ? "comment" : "comments"} · {resolved} resolved
    </span>
  )
}

function CommentItem({
  comment,
  documentId,
  onResolve,
  onReply,
  comments,
}: {
  comment: Comment
  documentId: string
  onResolve: (comment: Comment) => void
  onReply: () => void
  comments: Comment[]
}) {
  const author = comment.profiles
  const replies = comments.filter((c) => c.parent_id === comment.id)
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="p-3 rounded-lg border border-input/50 bg-background shadow-sm">
      <div className="flex items-start gap-2">
        <div className="flex items-center gap-1">
          <User className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-medium">{author?.full_name ?? author?.email ?? "Unknown"}</span>
        </div>
        <span className="ml-auto text-xs text-muted-foreground">{formatDate(comment.created_at)}</span>
        {comment.resolved ? (
          <CheckCheck className="h-4 w-4 text-green-500" aria-label="Resolved" />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onResolve(comment)}
            className="text-xs p-1"
            title={comment.resolved ? "Reopen" : "Resolve"}
          >
            {comment.resolved ? <Check className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
          </Button>
        )}
      </div>
      <p className="text-sm mt-1 whitespace-pre-wrap">{comment.content}</p>
      {replies.length > 0 && (
        <div className="mt-2 pl-4 border-l border-input/30">
          {replies.map((reply) => (
            <div key={reply.id} className="p-2 rounded bg-muted/30 my-1">
              <div className="flex items-start gap-2 mb-1">
                <span className="text-xs font-medium text-primary">
                  {reply.profiles?.full_name ?? reply.profiles?.email ?? "Unknown"}
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(reply.created_at)}</span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{reply.content}</p>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExpanded(!expanded)}
            className="mt-1 w-full"
          >
            {expanded ? "Hide replies" : "Show replies"} ({replies.length})
          </Button>
        </div>
      )}
      {!comment.resolved && (
        <div className="mt-3 flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onReply} className="text-xs">
            <MessageCircle className="h-3 w-3 mr-1" />
            Reply
          </Button>
        </div>
      )}
    </div>
  )
}
