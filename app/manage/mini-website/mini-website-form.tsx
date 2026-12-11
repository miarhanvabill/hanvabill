"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import { formatCurrency } from "@/lib/currency"
import {
  Globe,
  Palette,
  Image as ImageIcon,
  Eye,
  ArrowLeft,
  Copy,
  ExternalLink,
  Share2,
  Check,
  Scissors,
  ShoppingBag,
  Users,
  Star,
  Sparkles,
  Save,
} from "lucide-react"

const COLOR_PRESETS = [
  { name: "Midnight", hex: "#0f172a" },
  { name: "Indigo", hex: "#4f46e5" },
  { name: "Emerald", hex: "#059669" },
  { name: "Rose", hex: "#e11d48" },
  { name: "Amber", hex: "#d97706" },
  { name: "Violet", hex: "#7c3aed" },
]

export default function MiniWebsiteForm({
  initialData,
  previewData,
  saveAction,
}: {
  initialData: any
  previewData?: any
  saveAction: any
}) {
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const [formData, setFormData] = useState({
    custom_url_slug: initialData?.custom_url_slug || previewData?.suggestedSlug || "",
    theme_color: initialData?.theme_color || "#0f172a",
    show_services: initialData?.show_services ?? true,
    show_products: initialData?.show_products ?? true,
    show_staff: initialData?.show_staff ?? true,
    show_reviews: initialData?.show_reviews ?? true,
    banner_image_url: initialData?.banner_image_url || "",
  })

  const salonName = previewData?.salonName || "My Salon"
  const cleanPreviewSlug = (formData.custom_url_slug || "my-salon")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/^-+|-+$/g, "")
  const publicUrl = `https://biz.hanva.in/book/${cleanPreviewSlug || "my-salon"}`

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      toast({ title: "Link Copied", description: publicUrl })
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ title: "Copy failed", description: publicUrl, variant: "destructive" })
    }
  }

  const handleShareWhatsApp = () => {
    const text = `Book your next appointment at *${salonName}* online in seconds! ✨\n${publicUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer")
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const result = await saveAction(formData)
      if (result.success) {
        if (result.slug) {
          setFormData((prev) => ({ ...prev, custom_url_slug: result.slug }))
        }
        toast({
          title: "Settings Saved",
          description: "Your public booking mini-website is live and updated.",
        })
      } else {
        toast({
          title: "Error",
          description: result.error || "Failed to save settings",
          variant: "destructive",
        })
      }
    } catch {
      toast({
        title: "Error",
        description: "An unexpected error occurred",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const sampleServices =
    previewData?.services?.length > 0
      ? previewData.services
      : [
          { id: 1, name: "Signature Haircut & Styling", price: 350, duration: 30 },
          { id: 2, name: "Relaxing Head Massage", price: 450, duration: 45 },
        ]

  const sampleProducts =
    previewData?.products?.length > 0
      ? previewData.products
      : [
          { id: 1, name: "Argan Hair Serum", price: 650 },
          { id: 2, name: "Keratin Shampoo", price: 550 },
        ]

  const sampleStaff =
    previewData?.staff?.length > 0
      ? previewData.staff
      : [
          { id: 1, name: "Senior Stylist", role: "Stylist" },
          { id: 2, name: "Skin Expert", role: "Therapist" },
        ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/manage">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Mini Website</h1>
              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 text-[11px]">
                Live Booking Page
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Customize your public salon booking link, branding, and visible catalog sections
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleCopyUrl}>
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy Link"}
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleShareWhatsApp}>
            <Share2 className="h-4 w-4 text-emerald-600" />
            WhatsApp Share
          </Button>
          <a href={`/book/${cleanPreviewSlug || "my-salon"}`} target="_blank" rel="noopener noreferrer">
            <Button type="button" size="sm" className="h-9 gap-1.5">
              <ExternalLink className="h-4 w-4" />
              Open Live Page
            </Button>
          </a>
        </div>
      </div>

      {/* Main Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Settings Form */}
        <Card className="lg:col-span-7 py-0 gap-0 shadow-sm">
          <CardHeader className="px-6 py-4 border-b bg-slate-50/60">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Globe className="h-4 w-4 text-slate-600" />
              Website Configuration
            </CardTitle>
            <CardDescription className="text-xs">
              Changes reflect immediately in your live preview and public booking URL
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={onSubmit} className="space-y-6">
              {/* URL Slug */}
              <div className="space-y-2">
                <Label htmlFor="custom_url_slug" className="text-xs font-semibold text-slate-700">
                  Public Booking URL *
                </Label>
                <div className="flex items-center rounded-lg border bg-slate-50/70 overflow-hidden focus-within:ring-2 focus-within:ring-slate-900/10">
                  <span className="px-3 py-2 text-xs font-mono text-muted-foreground border-r bg-slate-100/80 shrink-0">
                    biz.hanva.in/book/
                  </span>
                  <Input
                    id="custom_url_slug"
                    placeholder="my-salon"
                    value={formData.custom_url_slug}
                    onChange={(e) => handleChange("custom_url_slug", e.target.value)}
                    className="border-0 bg-transparent shadow-none focus-visible:ring-0 h-9 font-mono text-sm"
                    required
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Share this link on Instagram bio, Google My Business, and WhatsApp auto-replies.
                </p>
              </div>

              {/* Theme Color */}
              <div className="space-y-2.5">
                <Label htmlFor="theme_color" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5" />
                  Brand Theme Color
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => handleChange("theme_color", preset.hex)}
                      title={preset.name}
                      className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-105 ${
                        formData.theme_color.toLowerCase() === preset.hex.toLowerCase()
                          ? "border-slate-900 ring-2 ring-slate-900/20 scale-105"
                          : "border-white shadow-sm"
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                  <div className="flex items-center gap-2 ml-1">
                    <Input
                      id="theme_color_picker"
                      type="color"
                      className="w-10 h-8 p-0.5 cursor-pointer"
                      value={formData.theme_color}
                      onChange={(e) => handleChange("theme_color", e.target.value)}
                    />
                    <Input
                      id="theme_color"
                      type="text"
                      placeholder="#0f172a"
                      value={formData.theme_color}
                      onChange={(e) => handleChange("theme_color", e.target.value)}
                      className="w-28 h-8 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Banner URL */}
              <div className="space-y-2">
                <Label htmlFor="banner_image_url" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  Cover Banner Image URL (Optional)
                </Label>
                <Input
                  id="banner_image_url"
                  placeholder="https://images.unsplash.com/..."
                  value={formData.banner_image_url}
                  onChange={(e) => handleChange("banner_image_url", e.target.value)}
                  className="h-9"
                />
              </div>

              {/* Visibility Toggles */}
              <div className="space-y-3 pt-4 border-t">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Visible Sections
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      key: "show_services",
                      label: "Services Menu",
                      desc: "Show service catalog & prices",
                      icon: Scissors,
                    },
                    {
                      key: "show_products",
                      label: "Retail Products",
                      desc: "Display salon products for sale",
                      icon: ShoppingBag,
                    },
                    {
                      key: "show_staff",
                      label: "Team & Stylists",
                      desc: "Let clients pick their stylist",
                      icon: Users,
                    },
                    {
                      key: "show_reviews",
                      label: "Client Reviews",
                      desc: "Showcase verified 5-star ratings",
                      icon: Star,
                    },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between rounded-xl border p-3 bg-slate-50/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div className="h-8 w-8 rounded-lg bg-white border flex items-center justify-center shrink-0 text-slate-600">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <Label htmlFor={item.key} className="text-xs font-semibold text-slate-800 cursor-pointer block">
                              {item.label}
                            </Label>
                            <p className="text-[11px] text-muted-foreground truncate">{item.desc}</p>
                          </div>
                        </div>
                        <Switch
                          id={item.key}
                          checked={(formData as any)[item.key]}
                          onCheckedChange={(val) => handleChange(item.key, val)}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t">
                <Button type="submit" disabled={loading} className="gap-2">
                  <Save className="h-4 w-4" />
                  {loading ? "Saving..." : "Save & Publish Changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Live Mobile Preview */}
        <div className="lg:col-span-5">
          <Card className="overflow-hidden border shadow-md sticky top-6 py-0 gap-0">
            <div className="bg-slate-100 px-4 py-2.5 border-b flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="text-[11px] font-mono text-slate-600 bg-white px-3 py-1 rounded-full border truncate max-w-[230px]">
                biz.hanva.in/book/{cleanPreviewSlug || "my-salon"}
              </div>
              <Eye className="h-3.5 w-3.5 text-slate-400" />
            </div>

            <div className="bg-white min-h-[520px]">
              {/* Banner */}
              <div
                className="h-32 w-full bg-cover bg-center flex items-center justify-center relative"
                style={{
                  backgroundColor: formData.theme_color,
                  backgroundImage: formData.banner_image_url ? `url(${formData.banner_image_url})` : undefined,
                }}
              >
                {!formData.banner_image_url && (
                  <div className="flex items-center gap-1.5 text-white/80 text-xs font-medium">
                    <Sparkles className="h-3.5 w-3.5" />
                    {salonName}
                  </div>
                )}
              </div>

              {/* Profile + CTA */}
              <div className="px-5 pb-6 space-y-5">
                <div className="text-center -mt-9 relative z-10">
                  <div className="w-16 h-16 bg-white rounded-2xl mx-auto border-4 border-white flex items-center justify-center shadow-md">
                    <span className="font-bold text-2xl" style={{ color: formData.theme_color }}>
                      {salonName.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <h3 className="font-bold text-lg text-slate-900 mt-2">{salonName}</h3>
                  <p className="text-xs text-muted-foreground">
                    {previewData?.address || "Book your appointment online in seconds"}
                  </p>

                  <Button
                    type="button"
                    className="mt-3.5 w-full rounded-full text-white shadow-sm"
                    style={{ backgroundColor: formData.theme_color }}
                  >
                    Book Appointment Now
                  </Button>
                </div>

                {/* Sections */}
                <div className="space-y-4">
                  {formData.show_services && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-xs uppercase tracking-wider text-slate-500">
                        Popular Services
                      </h4>
                      <div className="space-y-1.5">
                        {sampleServices.slice(0, 3).map((s: any) => (
                          <div
                            key={s.id}
                            className="flex justify-between items-center text-xs px-3 py-2 rounded-lg bg-slate-50 border"
                          >
                            <div>
                              <div className="font-medium text-slate-900">{s.name}</div>
                              <div className="text-[10px] text-muted-foreground">{s.duration || 30} min</div>
                            </div>
                            <span className="font-semibold text-slate-900">{formatCurrency(s.price)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {formData.show_products && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-xs uppercase tracking-wider text-slate-500">
                        Retail Products
                      </h4>
                      <div className="grid grid-cols-3 gap-2">
                        {sampleProducts.slice(0, 3).map((prod: any) => (
                          <div key={prod.id} className="p-2 rounded-lg bg-slate-50 border text-center">
                            <div className="text-[11px] font-medium text-slate-800 truncate">{prod.name}</div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">
                              {formatCurrency(prod.price)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {formData.show_staff && (
                    <div className="space-y-2">
                      <h4 className="font-semibold text-xs uppercase tracking-wider text-slate-500">Our Stylists</h4>
                      <div className="flex items-center gap-3 overflow-x-auto pb-1">
                        {sampleStaff.slice(0, 4).map((st: any) => (
                          <div key={st.id} className="flex flex-col items-center space-y-1 shrink-0">
                            <div
                              className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-white"
                              style={{ backgroundColor: formData.theme_color }}
                            >
                              {String(st.name || "S").charAt(0).toUpperCase()}
                            </div>
                            <span className="text-[10px] font-medium text-slate-700 max-w-[60px] truncate">
                              {st.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {formData.show_reviews && (
                    <div className="space-y-1.5">
                      <h4 className="font-semibold text-xs uppercase tracking-wider text-slate-500">
                        Client Reviews
                      </h4>
                      <div className="p-3 bg-amber-50/60 border border-amber-200/70 rounded-xl text-xs text-slate-700">
                        <div className="flex items-center gap-0.5 text-amber-500 mb-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className="h-3 w-3 fill-amber-400" />
                          ))}
                        </div>
                        "Amazing service and super clean salon! Highly recommended."
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
