"use client"

import React, { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { apiFetch } from "@/lib/api-client"
import { formatDate, formatBytes } from "@/lib/utils"
import { Clock, RefreshCw, X, ArrowLeft, FileText, Check } from "lucide-react"

interface Version {
  id: string
  version: number
  title: string
  format: string
  file_size: number | null
  changed_by: string | null
  created_at: string
}

interface VersionHistoryModalProps {
  documentId: string
  onClose: () => void
  onVersionRestored?: () => void
}

export function VersionHistoryModal({ documentId, onClose, onVersionRestored }: VersionHistoryModalProps) {
  const [versions, setVersions] = useState<Version[]>([])
  const [loading, setLoading] = useState(true)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [selectedVersion, setSelectedVersion] = useState<Version | null>(null)
  const { toast } = useToast()

  const fetchVersions = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/versions`)
      if (!res.ok) {
        throw new Error("Failed to load versions")
      }
      const data = await res.json()
      setVersions(data.versions ?? [])
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Failed to load version history", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }, [documentId, toast])

  useEffect(() => {
    fetchVersions()
  }, [fetchVersions])

  const handleRestore = async (version: Version) => {
    setRestoring(version.id)
    try {
      const res = await apiFetch(`/api/documents/${documentId}/versions/${version.version}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Restore failed")
      }
      toast({ title: "Version restored", variant: "success" })
      onVersionRestored?.()
      onClose()
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Restore failed", variant: "destructive" })
    } finally {
      setRestoring(null)
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
        <div className="bg-card rounded-lg p-6 w-full max-w-md">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading version history...</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-xl border border-border p-0 w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="text-lg font-semibold">Version History</h3>
          <button onClick={onClose} className="p-2 rounded hover:bg-accent">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {versions.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <FileText className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>No version history available</p>
            </div>
          ) : (
            <div className="space-y-3">
              {versions.map((v) => (
                <div
                  key={v.id}
                  onClick={() => setSelectedVersion(v)}
                  className={`cursor-pointer p-3 rounded-lg border transition-colors ${
                    selectedVersion?.id === v.id ? "bg-primary/5 border-primary" : "hover:bg-accent border-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium ${
                        v.version % 2 === 0 ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700"
                      }`}
                      >
                        #{v.version}
                      </div>
                      <span className="font-medium text-foreground">{v.title}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{formatDate(v.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{v.format.toUpperCase()}</span>
                    <span>{formatBytes(v.file_size ?? 0)}</span>
                    <span>{v.changed_by ?? "Unknown"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {selectedVersion && (
          <div className="border-t px-6 py-4 bg-muted/30">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">Restore version #{selectedVersion.version}</span>
              </div>
              <Button variant="outline" size="sm" onClick={() => setSelectedVersion(null)}>
                Cancel
              </Button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Restoring this version will replace the current document content. A new version will be created.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedVersion(null)}>
                Cancel
              </Button>
              <Button onClick={() => handleRestore(selectedVersion)} disabled={restoring === selectedVersion.id}>
                {restoring === selectedVersion.id ? "Restoring..." : <><Check className="h-4 w-4 mr-2" />Restore this version</>}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
