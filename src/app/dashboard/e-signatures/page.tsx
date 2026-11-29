"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { DashboardHeader } from "@/components/dashboard/header"
import { useToast } from "@/components/ui/toast"
import { apiFetch } from "@/lib/api-client"
import {
  FileSignature,
  PenTool,
  UserPlus,
  Mail,
  Eye,
  Download,
  Trash2,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Plus,
  Upload,
  Send,
  Settings,
  RefreshCw,
  Loader2,
} from "lucide-react"

const STATUS_COLORS = {
  pending: "bg-yellow-100 text-yellow-700",
  sent: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  expired: "bg-red-100 text-red-700",
  declined: "bg-red-100 text-red-700",
}

export default function ESignaturesPage() {
  const [activeTab, setActiveTab] = useState<"dashboard" | "create" | "manage">("dashboard")
  const [signingRequests, setSigningRequests] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const { toast } = useToast()

  // ---- Dashboard tab: fetch real signature requests ----
  async function fetchSignatureRequests() {
    setLoading(true)
    try {
      const res = await apiFetch("/api/e-signatures/list")
      if (!res.ok) throw new Error("Failed to load signature requests")
      const data = await res.json()
      setSigningRequests(data.signature_requests || [])
    } catch (e) {
      toast({ title: "Failed to load signature requests", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }

  async function handleCancel(id: string) {
    if (!confirm("Cancel this signature request? This cannot be undone.")) return
    setActionLoading(id)
    try {
      const res = await apiFetch(`/api/e-signatures/${id}/cancel`, { method: "POST" })
      if (!res.ok) throw new Error("Failed to cancel")
      setSigningRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status: "cancelled" } : r)))
      toast({ title: "Signature request cancelled", variant: "success" })
    } catch {
      toast({ title: "Failed to cancel", variant: "destructive" })
    } finally {
      setActionLoading(null)
    }
  }

  async function handleRemind(id: string) {
    setActionLoading(id)
    try {
      const res = await apiFetch(`/api/e-signatures/${id}/remind`, { method: "POST" })
      if (!res.ok) throw new Error("Failed to remind")
      toast({ title: "Reminder sent", variant: "success" })
    } catch {
      toast({ title: "Failed to send reminder", variant: "destructive" })
    } finally {
      setActionLoading(null)
    }
  }

  async function handleDownload(id: string, name: string) {
    setActionLoading(id)
    try {
      const res = await apiFetch(`/api/e-signatures/${id}/download`)
      if (!res.ok) throw new Error("Failed to get download URL")
      const data = await res.json()
      window.location.href = data.downloadUrl
      toast({ title: `Downloading ${name}`, variant: "success" })
    } catch {
      toast({ title: "Failed to download", variant: "destructive" })
    } finally {
      setActionLoading(null)
    }
  }

  useEffect(() => {
    if (activeTab === "dashboard") {
      fetchSignatureRequests()
    }
  }, [activeTab])

  if (activeTab === "dashboard") {
    return (
      <div className="space-y-6">
        <DashboardHeader
          title="E-Signatures"
          description="Send, track, and manage document signing requests"
          action={
            <Button onClick={() => setActiveTab("create")}>
              <Plus className="h-4 w-4 mr-2" />
              New Signature Request
            </Button>
          }
        />

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard title="Total Requests" value={signingRequests.length} icon={FileSignature} />
          <StatCard title="Pending" value={signingRequests.filter((r) => r.status === "pending").length} icon={Clock} color="yellow" />
          <StatCard title="Completed" value={signingRequests.filter((r) => r.status === "completed").length} icon={CheckCircle} color="green" />
          <StatCard title="Expired" value={signingRequests.filter((r) => r.status === "expired").length} icon={AlertTriangle} color="red" />
        </div>

        {/* Recent Requests */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Signature Requests</CardTitle>
              <CardDescription>Track the status of your signing requests</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setActiveTab("manage")}>
              View All
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-md border">
              <div className="bg-muted px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider grid grid-cols-12">
                <div className="col-span-4">Document</div>
                <div className="col-span-3">Signers</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2">Created</div>
                <div className="col-span-1">Actions</div>
              </div>
              <div className="divide-y">
                {signingRequests.slice(0, 5).map((request) => (
                  <div key={request.id} className="grid grid-cols-12 items-center px-4 py-3 gap-4">
                    <div className="col-span-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center">
                          <FileSignature className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="font-medium truncate">{request.document_name}</p>
                          <p className="text-xs text-muted-foreground">{request.signature_request_signers?.length || 0} signer(s)</p>
                        </div>
                      </div>
                    </div>
                    <div className="col-span-3">
                      <div className="flex flex-wrap gap-1">
                        {(request.signature_request_signers || []).map((signer: any, i: number) => (
                          <Badge key={i} variant="secondary" className="text-xs">
                            {signer.name} ({signer.status})
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <Badge className={STATUS_COLORS[request.status as keyof typeof STATUS_COLORS]}>
                        {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
                      </Badge>
                    </div>
                    <div className="col-span-2 text-sm text-muted-foreground">
                      {new Date(request.created_at).toLocaleDateString()}
                    </div>
                    <div className="col-span-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="View signature request">
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                {signingRequests.length === 0 && (
                  <div className="p-8 text-center text-muted-foreground">
                    <p>No signature requests yet.</p>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (activeTab === "create") {
    const [documentFile, setDocumentFile] = useState<File | null>(null)
    const [signers, setSigners] = useState<Array<{ name: string; email: string; order: number }>>([{ name: "", email: "", order: 1 }])
    const [message, setMessage] = useState("")

    const addSigner = () => {
      setSigners([...signers, { name: "", email: "", order: signers.length + 1 }])
    }

    const removeSigner = (index: number) => {
      if (signers.length <= 1) return
      setSigners(signers.filter((_, i) => i !== index))
    }

    const handleSend = async () => {
      if (!documentFile) {
        toast({ title: "Please upload a document", variant: "destructive" })
        return
      }
      if (signers.some((s) => !s.name || !s.email)) {
        toast({ title: "Please fill in all signer details", variant: "destructive" })
        return
      }

      setLoading(true)
      try {
        const formData = new FormData()
        formData.append("document", documentFile)
        formData.append("signers", JSON.stringify(signers))
        formData.append("message", message)

        const res = await apiFetch("/api/e-signatures/send", {
          method: "POST",
          body: formData,
        })

        if (!res.ok) {
          const err = await res.json()
          throw new Error(err.error || "Failed to send signature request")
        }

        toast({ title: "Signature request sent!", variant: "success" })
        setActiveTab("dashboard")
        setDocumentFile(null)
        setSigners([{ name: "", email: "", order: 1 }])
        setMessage("")
      } catch (e) {
        toast({ title: "Failed to send request", variant: "destructive" })
      } finally {
        setLoading(false)
      }
    }

    return (
      <div className="space-y-6">
        <DashboardHeader
          title="Create Signature Request"
          description="Upload a document and add signers"
          action={
            <Button variant="outline" onClick={() => setActiveTab("dashboard")}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Back to Dashboard
            </Button>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Document Upload */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileSignature className="h-5 w-5" />
                Document
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                  documentFile ? "border-primary bg-primary/5" : "border-input hover:border-primary/50"
                }`}
                onClick={() => document.getElementById("esign-file-input")?.click()}
              >
                <input
                  id="esign-file-input"
                  type="file"
                  accept=".pdf,.docx,.doc"
                  onChange={(e) => setDocumentFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <FileSignature className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                <p className="text-muted-foreground mb-2">
                  {documentFile ? documentFile.name : "Click to upload document (PDF, DOCX)"}
                </p>
                <p className="text-xs text-muted-foreground">Drag and drop or click to browse</p>
              </div>

              {documentFile && (
                <Button variant="outline" onClick={() => setDocumentFile(null)} className="w-full">
                  <Upload className="h-4 w-4 mr-2" />
                  Change Document
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Signers */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="h-5 w-5" />
                Signers
              </CardTitle>
              <Button variant="outline" size="sm" onClick={addSigner}>
                <Plus className="h-4 w-4 mr-2" />
                Add Signer
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {signers.map((signer, index) => (
                <div key={index} className="flex items-center gap-4 p-4 bg-muted/50 rounded-lg">
                  <span className="text-sm font-medium text-muted-foreground w-8">#{signer.order}</span>
                  <div className="flex-1">
                    <Input placeholder="Full Name" value={signer.name} onChange={(e) => {
                      setSigners(signers.map((s, i) => i === index ? { ...s, name: e.target.value } : s))
                    }} />
                  </div>
                  <div className="flex-1">
                    <Input type="email" placeholder="Email Address" value={signer.email} onChange={(e) => {
                      setSigners(signers.map((s, i) => i === index ? { ...s, email: e.target.value } : s))
                    }} />
                  </div>
                  {signers.length > 1 && (
                    <Button variant="ghost" size="icon" onClick={() => removeSigner(index)} aria-label="Remove signer">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Message */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Message to Signers
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Add a personal message (optional)..."
                className="min-h-[100px]"
              />
            </CardContent>
          </Card>

          {/* Send Button */}
          <div className="lg:col-span-2 flex justify-end">
            <Button onClick={handleSend} disabled={loading} size="lg" className="w-[300px]">
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
              Send for Signature
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <DashboardHeader
        title="Manage Requests"
        description="View and manage all signature requests"
        action={
          <Button variant="outline" onClick={() => setActiveTab("dashboard")}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        }
      />

      <Card>
        <CardContent>
          <div className="overflow-hidden rounded-md border">
            <div className="bg-muted px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider grid grid-cols-12">
              <div className="col-span-3">Document</div>
              <div className="col-span-3">Signers</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-2">Created</div>
              <div className="col-span-2">Actions</div>
            </div>
            <div className="divide-y">
              {signingRequests.map((request) => (
                <div key={request.id} className="grid grid-cols-12 items-center px-4 py-3 gap-4">
                  <div className="col-span-3">
                    <p className="font-medium">{request.document_name}</p>
                  </div>
                  <div className="col-span-3">
                    <div className="flex flex-wrap gap-1">
                      {(request.signature_request_signers || []).map((signer: any, i: number) => (
                        <Badge key={i} variant="secondary" className="text-xs">
                          {signer.name} - {signer.status}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <Badge className={STATUS_COLORS[request.status as keyof typeof STATUS_COLORS]}>
                      {request.status}
                    </Badge>
                  </div>
                  <div className="col-span-2 text-sm text-muted-foreground">
                    {new Date(request.created_at).toLocaleDateString()}
                  </div>
                  <div className="col-span-2 flex items-center gap-2">
                    <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); handleDownload(request.id, request.document_name) }} aria-label="Download document" disabled={actionLoading === request.id}>
                      <Download className="h-4 w-4" />
                    </Button>
                    {request.status === "pending" && (
                      <>
                        <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); handleRemind(request.id) }} aria-label="Remind signers" disabled={actionLoading === request.id}>
                          <Clock className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="text-destructive" onClick={(e) => { e.stopPropagation(); handleCancel(request.id) }} aria-label="Cancel signature request" disabled={actionLoading === request.id}>
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {signingRequests.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  <p>No signature requests yet.</p>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function StatCard({ title, value, icon: Icon, color = "blue" }: { title: string; value: number; icon: React.ElementType; color?: string }) {
  const colors = {
    blue: "bg-blue-100 text-blue-600",
    green: "bg-green-100 text-green-600",
    yellow: "bg-yellow-100 text-yellow-600",
    red: "bg-red-100 text-red-600",
  }
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${colors[color as keyof typeof colors]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold">{value}</div>
      </CardContent>
    </Card>
  )
}
