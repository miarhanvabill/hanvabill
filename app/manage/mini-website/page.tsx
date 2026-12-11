import { Suspense } from "react"
import { getMiniWebsiteSettings, saveMiniWebsiteSettings } from "./actions"
import MiniWebsiteForm from "./mini-website-form"
import { PageLoader } from "@/components/ui/page-loader"

export const dynamic = "force-dynamic"

export default async function MiniWebsitePage() {
  const settingsResult: any = await getMiniWebsiteSettings()
  const initialData = settingsResult?.success ? settingsResult.data : null
  const previewData = settingsResult?.success ? settingsResult.preview : null

  return (
    <div className="max-w-7xl mx-auto">
      <Suspense fallback={<PageLoader fullScreen label="Loading Mini Website builder..." />}>
        <MiniWebsiteForm
          initialData={initialData}
          previewData={previewData}
          saveAction={saveMiniWebsiteSettings}
        />
      </Suspense>
    </div>
  )
}
