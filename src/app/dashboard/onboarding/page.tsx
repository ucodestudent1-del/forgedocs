import { createRouteClient } from "@/lib/supabase"
import { redirect } from "next/navigation"
import OnboardingClient from "./onboarding-client"

export const dynamic = "force-dynamic"

export default async function OnboardingPage() {
  const supabase = await createRouteClient()

  let user = null
  try {
    const { data, error } = await supabase.auth.getUser()
    user = data?.user ?? null
    if (error) throw error
  } catch {
    redirect("/login")
  }

  if (!user) {
    redirect("/login")
  }

  let profile = null
  try {
    const { data: profileData } = await supabase
      .from("profiles")
      .select("onboarding_step, onboarding_completed, onboarding_responses, full_name, email")
      .eq("id", user.id)
      .single()
    profile = profileData
  } catch {
    profile = null
  }

  const onboardingCompleted = profile?.onboarding_completed ?? false

  // If onboarding already completed, bypass to dashboard
  if (onboardingCompleted) {
    redirect("/dashboard")
  }

  return (
    <OnboardingClient
      currentStep={profile?.onboarding_step ?? 1}
      completed={false}
      userEmail={user.email ?? null}
      userFullName={profile?.full_name ?? null}
      userId={user.id}
      existingResponses={(profile?.onboarding_responses as Record<string, any> | null) ?? {}}
    />
  )
}
