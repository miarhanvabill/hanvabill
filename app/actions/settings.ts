// app/actions/settings.ts

"use server"

import { withTenantAuth } from "@/lib/withTenantAuth"
import type { BusinessSettings } from "@/types/settings"
import { cacheFetch, cacheDel } from '@/lib/cache'
import { revalidatePath } from "next/cache"

const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  profile: {
    salonName: "Hanva salon",
    ownerName: "Gaurav",
    email: "gaurav@hanva.com",
    phone: "+919321501389",
    address: "123 Main Street, City, State 12345",
    website: "www.hanva.com",
    googleMyBusinessUrl: "",
    description: "Premium salon services with affordable pricing",
    logo: "",
    coverImage: "",
    socialMedia: {
      facebook: "",
      instagram: "",
      twitter: "",
      whatsapp: "+919321501289",
    },
  },
  business: {
    openTime: "09:00",
    closeTime: "20:00",
    workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"],
    appointmentDuration: 30,
    advanceBookingDays: 30,
    cancellationPolicy: "24 hours advance notice required",
    taxRate: 18,
    serviceCharge: 0,
    currency: "INR",
    timezone: "Asia/Kolkata",
    language: "English",
    dateFormat: "DD/MM/YYYY",
    timeFormat: "12-hour",
  },
  notifications: {
    emailNotifications: true,
    smsNotifications: true,
    pushNotifications: true,
    appointmentReminders: true,
    paymentAlerts: true,
    lowStockAlerts: true,
    customerBirthdays: true,
    marketingEmails: false,
    staffNotifications: true,
    reviewAlerts: true,
    reminderTiming: "24",
    emailTemplate: "default",
    smsTemplate: "default",
  },
  payments: {
    acceptCash: true,
    acceptCards: true,
    acceptUPI: true,
    acceptWallets: true,
    autoInvoicing: true,
    paymentTerms: "immediate",
    lateFee: 0,
    discountLimit: 20,
    taxInclusive: true,
    roundingRules: "nearest",
    receiptTemplate: "default",
    paymentGateway: "razorpay",
  },
  whatsapp: {
    enabled: false,
    userid: "",
    password: "",
    wabaNumber: "",
    wabaId: "",
    fonadaAccountId: "",
    resellerToken: "",
    phoneNumberId: "",
    autoInvoice: false,
    autoReminder: false,
    openaiApiKey: "",
  },
  security: {
    twoFactorAuth: false,
    sessionTimeout: 60,
    passwordExpiry: 90,
    loginAttempts: 5,
    dataBackup: true,
    auditLog: true,
    ipRestriction: false,
    encryptData: true,
    autoLogout: true,
    securityAlerts: true,
    dataRetention: 365,
    backupFrequency: "daily",
  },
  appearance: {
    theme: "light",
    primaryColor: "#3B82F6",
    secondaryColor: "#6B7280",
    accentColor: "#10B981",
    fontSize: "medium",
    compactMode: false,
    showAnimations: true,
    customLogo: "",
    brandColors: true,
    sidebarStyle: "expanded",
    headerStyle: "default",
    cardStyle: "elevated",
  },
  integrations: {
    googleCalendar: false,
    whatsappBusiness: false,
    emailMarketing: false,
    smsGateway: false,
    paymentGateway: false,
    socialMedia: false,
    analytics: false,
    cloudStorage: false,
    apiAccess: false,
    webhooks: false,
  },
  system: {
    autoBackup: true,
    backupLocation: "cloud",
    dataSync: true,
    offlineMode: false,
    cacheSize: "medium",
    performanceMode: "balanced",
    debugMode: false,
    maintenanceMode: false,
    updateChannel: "stable",
    errorReporting: true,
  },
}

async function ensureStoreSettingsTable(sql: any) {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS store_settings (
        id SERIAL PRIMARY KEY,
        tenant_id VARCHAR(100) NOT NULL DEFAULT '1',
        setting_key VARCHAR(100) NOT NULL,
        setting_value TEXT,
        setting_type VARCHAR(20) DEFAULT 'text',
        description TEXT,
        is_public BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `.catch(() => {});
    await sql`ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(100) DEFAULT '1';`.catch(() => {});
    await sql`CREATE INDEX IF NOT EXISTS idx_store_settings_tenant_key ON store_settings(tenant_id, setting_key);`.catch(() => {});
  } catch (error) {
    console.warn("ensureStoreSettingsTable non-fatal error:", error);
  }
}

export async function getBusinessSettings(): Promise<BusinessSettings> {
  try {
    return await withTenantAuth(async ({ sql, tenantId }) => {
      try {
        const tid = String(tenantId).trim()
        return await cacheFetch(`business_settings:${tid}`, async () => {
          try {
            await ensureStoreSettingsTable(sql)

            const rows = await sql`
              SELECT setting_key, setting_value, setting_type
              FROM store_settings
              WHERE tenant_id = ${tid}
              ORDER BY setting_key
            `.catch(() => [])

            const settings: BusinessSettings = JSON.parse(JSON.stringify(DEFAULT_BUSINESS_SETTINGS))

            if (!Array.isArray(rows) || rows.length === 0) {
              return settings
            }

            for (const row of rows) {
              try {
                if (!row || typeof row !== "object") continue

                const { setting_key, setting_value, setting_type } = row

                if (!setting_key || typeof setting_key !== "string" || setting_key.trim() === "") {
                  continue
                }

                if (setting_value === null || setting_value === undefined) {
                  continue
                }

                const keys = setting_key.includes(".") ? setting_key.split(".") : []

                if (keys.length < 2 || keys.length > 3) {
                  continue
                }

                if (keys.length === 2) {
                  const [section, key] = keys

                  if (!section || !key || !settings[section as keyof BusinessSettings]) {
                    continue
                  }

                  let value = setting_value

                  try {
                    if (setting_type === "boolean") {
                      value = setting_value === "true" || setting_value === true
                    } else if (setting_type === "number") {
                      const numValue = Number.parseFloat(setting_value)
                      value = isNaN(numValue) ? 0 : numValue
                    } else if (setting_type === "json") {
                      try {
                        value = JSON.parse(setting_value)
                      } catch {
                        value = setting_value
                      }
                    }
                  } catch {
                    value = setting_value
                  }

                  const sectionObj = settings[section as keyof BusinessSettings] as any
                  if (sectionObj && typeof sectionObj === "object") {
                    sectionObj[key] = value
                  }
                } else if (keys.length === 3) {
                  const [section, subsection, key] = keys

                  if (!section || !subsection || !key) continue

                  const sectionObj = settings[section as keyof BusinessSettings] as any
                  if (!sectionObj || typeof sectionObj !== "object") continue

                  if (!sectionObj[subsection] || typeof sectionObj[subsection] !== "object") continue

                  let value = setting_value

                  try {
                    if (setting_type === "boolean") {
                      value = setting_value === "true" || setting_value === true
                    } else if (setting_type === "number") {
                      const numValue = Number.parseFloat(setting_value)
                      value = isNaN(numValue) ? 0 : numValue
                    } else if (setting_type === "json") {
                      try {
                        value = JSON.parse(setting_value)
                      } catch {
                        value = setting_value
                      }
                    }
                  } catch {
                    value = setting_value
                  }

                  sectionObj[subsection][key] = value
                }
              } catch (rowError) {
                console.warn("Error processing settings row:", rowError)
                continue
              }
            }

            // Do not leak shared platform WABA credentials to client bundles
            if (settings.whatsapp) {
              settings.whatsapp.userid = ""
              settings.whatsapp.password = ""
            }
            return settings
          } catch (error) {
            console.error("Error fetching business settings rows:", error)
            return DEFAULT_BUSINESS_SETTINGS
          }
        }, 300)
      } catch (cacheErr) {
        console.warn("[getBusinessSettings] Cache/fetch error:", cacheErr)
        return DEFAULT_BUSINESS_SETTINGS
      }
    })
  } catch (authErr) {
    console.warn("[getBusinessSettings] Auth/tenant error, returning fallback:", authErr)
    return DEFAULT_BUSINESS_SETTINGS
  }
}

export async function updateBusinessSettings(
  section: string,
  data: any,
): Promise<{ success: boolean; message: string }> {
  return await withTenantAuth(async ({ sql, tenantId, userId }) => {
    try {
      if (!userId) {
        return { success: false, message: "Unauthorized: Please sign in to update settings" }
      }

      if (!section || typeof section !== "string" || section.trim() === "") {
        console.warn("Invalid section name provided:", section)
        return { success: false, message: "Invalid section name" }
      }

      if (!data || typeof data !== "object") {
        console.warn("Invalid data provided for section:", section)
        return { success: false, message: "Invalid data provided" }
      }

      const tid = String(tenantId).trim()
      await ensureStoreSettingsTable(sql)

      const flattenData = (obj: any, prefix = ""): Array<{ key: string; value: any; type: string }> => {
        const flattened: Array<{ key: string; value: any; type: string }> = []

        try {
          if (!obj || typeof obj !== "object") {
            console.warn("Invalid object provided to flattenData:", obj)
            return flattened
          }

          for (const [key, value] of Object.entries(obj)) {
            if (!key || typeof key !== "string" || key.trim() === "") {
              console.warn("Invalid key found in data:", key)
              continue
            }

            const fullKey = prefix ? `${prefix}.${key}` : key

            if (value === null || value === undefined) {
              continue
            }

            // Never overwrite shared WhatsApp gateway credentials with blank strings from frontend forms
            if ((fullKey === "whatsapp.userid" || fullKey === "whatsapp.password") && String(value).trim() === "") {
              continue
            }

            if (typeof value === "object" && !Array.isArray(value)) {
              try {
                const nestedResults = flattenData(value, fullKey)
                flattened.push(...nestedResults)
              } catch (nestedError) {
                console.warn(
                  `Error flattening nested object for key ${fullKey}:`,
                  nestedError instanceof Error ? nestedError.message : "Unknown error",
                )
              }
            } else {
              let type = "text"
              let stringValue = ""

              try {
                if (typeof value === "boolean") {
                  type = "boolean"
                  stringValue = value ? "true" : "false"
                } else if (typeof value === "number" && !isNaN(value)) {
                  type = "number"
                  stringValue = String(value)
                } else if (Array.isArray(value)) {
                  type = "json"
                  stringValue = JSON.stringify(value)
                } else {
                  stringValue = String(value)
                }

                if (stringValue.length > 5000000) {
                  console.warn(`Value too long for key ${fullKey}, truncating`)
                  stringValue = stringValue.substring(0, 5000000)
                }

                flattened.push({ key: fullKey, value: stringValue, type })
              } catch (valueError) {
                console.warn(
                  `Error processing value for key ${fullKey}:`,
                  valueError instanceof Error ? valueError.message : "Unknown error",
                )
              }
            }
          }
        } catch (iterationError) {
          console.error(
            "Error iterating over data object:",
            iterationError instanceof Error ? iterationError.message : "Unknown error",
          )
        }

        return flattened
      }

      const settingsToUpdate = flattenData(data, section)

      if (settingsToUpdate.length === 0) {
        console.warn("No valid settings to update for section:", section)
        return { success: false, message: "No valid settings to update" }
      }

      let successCount = 0
      let errorCount = 0
      const errors: string[] = []

      for (const setting of settingsToUpdate) {
        try {
          if (!setting.key || typeof setting.key !== "string") {
            console.warn("Invalid setting key:", setting.key)
            errorCount++
            continue
          }

          const updateResult = await sql`
            UPDATE store_settings 
            SET setting_value = ${setting.value}, setting_type = ${setting.type}, updated_at = NOW()
            WHERE setting_key = ${setting.key} AND tenant_id = ${tid}
            RETURNING id
          `

          if (updateResult.length === 0) {
            await sql`
              INSERT INTO store_settings (tenant_id, setting_key, setting_value, setting_type, created_at, updated_at)
              VALUES (${tid}, ${setting.key}, ${setting.value}, ${setting.type}, NOW(), NOW())
            `
          }

          successCount++
        } catch (settingError) {
          errorCount++
          const errorMessage = settingError instanceof Error ? settingError.message : "Unknown error"
          console.error(`Failed to update setting ${setting.key}:`, errorMessage)
          errors.push(`${setting.key}: ${errorMessage}`)
        }
      }

      if (successCount > 0) {
        const message =
          errorCount > 0
            ? `${section} settings partially updated (${successCount} success, ${errorCount} failed)`
            : `${section} settings updated successfully`

        await cacheDel(`business_settings:${tid}`);
        revalidatePath("/manage/store-settings");
        revalidatePath("/settings");
        return { success: true, message }
      } else {
        return {
          success: false,
          message: `Failed to update ${section} settings. Errors: ${errors.slice(0, 3).join(", ")}${errors.length > 3 ? "..." : ""}`,
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error"
      console.error("Error updating settings:", {
        error: errorMessage,
        section,
        timestamp: new Date().toISOString(),
      })
      return { success: false, message: `Failed to update ${section} settings: ${errorMessage}` }
    }
  })
}

export async function updateAllSettings(settings: BusinessSettings): Promise<{ success: boolean; message: string }> {
  return await withTenantAuth(async ({ sql, tenantId, userId }) => {
    try {
      if (!userId) {
        return { success: false, message: "Unauthorized: Please sign in to update settings" }
      }
      const tid = String(tenantId).trim()
      await ensureStoreSettingsTable(sql)

      for (const [section, data] of Object.entries(settings)) {
        await updateBusinessSettings(section, data)
      }

      await cacheDel(`business_settings:${tid}`);
      revalidatePath("/manage/store-settings");
      revalidatePath("/settings");
      return { success: true, message: "All settings updated successfully" }
    } catch (error) {
      console.error("Error updating all settings:", error)
      return { success: false, message: "Failed to update settings" }
    }
  })
}

export async function getSalonGeofenceSettings(): Promise<{
  latitude: number | null
  longitude: number | null
  radius: number
  enabled: boolean
}> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const tid = String(tenantId).trim()
      await ensureStoreSettingsTable(sql)
      const rows = await sql`
        SELECT setting_key, setting_value
        FROM store_settings
        WHERE tenant_id = ${tid}
          AND setting_key IN (
            'salon.latitude', 'salon.longitude', 'salon.geofence_radius',
            'geofence.latitude', 'geofence.longitude', 'geofence.radius',
            'geofence.enabled', 'location.latitude', 'location.longitude'
          )
      `.catch(() => [])

      let latitude: number | null = null
      let longitude: number | null = null
      let radius = 500
      let enabled = false

      for (const r of rows) {
        const k = String(r.setting_key).toLowerCase()
        const v = String(r.setting_value || "").trim()
        if (k.includes("latitude") && v) latitude = parseFloat(v)
        if (k.includes("longitude") && v) longitude = parseFloat(v)
        if (k.includes("radius") && v) radius = parseFloat(v) || 500
        if (k.includes("enabled")) enabled = v === "true" || v === "1"
      }

      return { latitude, longitude, radius, enabled }
    } catch {
      return { latitude: null, longitude: null, radius: 500, enabled: false }
    }
  })
}

export async function updateSalonGeofenceSettings(data: {
  latitude: number | null
  longitude: number | null
  radius: number
  enabled: boolean
}): Promise<{ success: boolean; message: string }> {
  return await withTenantAuth(async ({ sql, tenantId, userId }) => {
    try {
      if (!userId) {
        return { success: false, message: "Unauthorized: Please sign in to update settings" }
      }
      const tid = String(tenantId).trim()
      await ensureStoreSettingsTable(sql)

      const settingsMap = [
        { key: "salon.latitude", value: data.latitude !== null ? String(data.latitude) : "", type: "number" },
        { key: "salon.longitude", value: data.longitude !== null ? String(data.longitude) : "", type: "number" },
        { key: "salon.geofence_radius", value: String(data.radius || 500), type: "number" },
        { key: "geofence.enabled", value: data.enabled ? "true" : "false", type: "boolean" },
      ]

      for (const s of settingsMap) {
        const existing = await sql`
          SELECT id FROM store_settings
          WHERE tenant_id = ${tid} AND setting_key = ${s.key}
          LIMIT 1
        `.catch(() => [])

        if (existing.length > 0) {
          await sql`
            UPDATE store_settings
            SET setting_value = ${s.value},
                setting_type = ${s.type},
                updated_at = NOW()
            WHERE id = ${existing[0].id}
          `.catch(() => {})
        } else {
          await sql`
            INSERT INTO store_settings (
              tenant_id, setting_key, setting_value, setting_type, created_at, updated_at
            ) VALUES (
              ${tid}, ${s.key}, ${s.value}, ${s.type}, NOW(), NOW()
            )
          `.catch(() => {})
        }
      }

      await cacheDel(`business_settings:${tid}`)
      try {
        revalidatePath("/settings")
        revalidatePath("/staff-portal")
        revalidatePath("/attendance")
      } catch {}

      return { success: true, message: "Salon geofence and location settings saved successfully" }
    } catch (err: any) {
      return { success: false, message: err?.message || "Failed to update salon geofence settings" }
    }
  })
}
