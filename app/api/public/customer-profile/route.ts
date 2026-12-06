import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { verifyCustomerToken } from '@/lib/customer-jwt'

export const dynamic = 'force-dynamic'

async function getPayload(req: NextRequest) {
  const auth = req.headers.get('authorization') || ''
  const token = auth.replace('Bearer ', '').trim()
  if (!token) return null
  return verifyCustomerToken(token)
}

export async function GET(req: NextRequest) {
  try {
    const payload = await getPayload(req)
    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { customerId, tenantId } = payload

    // Customer details
    const customerRows = await sql`
      SELECT id, full_name, phone_number, email, date_of_birth, date_of_anniversary, gender
      FROM customers
      WHERE id = ${customerId} AND tenant_id = ${tenantId}
      LIMIT 1
    `
    if (customerRows.length === 0) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }
    const customer = customerRows[0]

    // Loyalty points balance
    const loyaltyRows = await sql`
      SELECT
        COALESCE(SUM(CASE 
          WHEN transaction_type IN ('earned', 'bonus', 'referral', 'welcome') THEN points 
          WHEN transaction_type IN ('redeemed', 'expired') THEN -points 
          ELSE 0 
        END), 0) AS current_points,
        COALESCE(SUM(CASE WHEN transaction_type = 'earned' THEN points ELSE 0 END), 0) AS total_earned
      FROM loyalty_transactions
      WHERE customer_id = ${customerId} AND tenant_id = ${tenantId}
        AND (expires_at IS NULL OR expires_at > NOW())
    `.catch(() => [{ current_points: 0, total_earned: 0 }])
    const loyalty = loyaltyRows[0] || { current_points: 0, total_earned: 0 }

    // Booking history (last 10)
    const bookings = await sql`
      SELECT
        b.id, b.booking_number, b.booking_date, b.booking_time,
        b.status, b.total_amount,
        s.name AS staff_name,
        STRING_AGG(DISTINCT sv.name, ', ') AS service_names
      FROM bookings b
      LEFT JOIN staff s ON b.staff_id = s.id AND s.tenant_id = ${tenantId}
      LEFT JOIN booking_services bs ON b.id = bs.booking_id
      LEFT JOIN services sv ON bs.service_id = sv.id AND sv.tenant_id = ${tenantId}
      WHERE b.customer_id = ${customerId} AND b.tenant_id = ${tenantId}
      GROUP BY b.id, b.booking_number, b.booking_date, b.booking_time, b.status, b.total_amount, s.name
      ORDER BY b.booking_date DESC, b.booking_time DESC
      LIMIT 10
    `.catch(() => [])

    // Active memberships
    const memberships = await sql`
      SELECT cm.id, mp.name, mp.description, cm.start_date, cm.end_date, cm.status
      FROM customer_memberships cm
      JOIN membership_plans mp ON (cm.membership_plan_id = mp.id)
      WHERE cm.customer_id = ${customerId} AND cm.tenant_id = ${tenantId}
        AND cm.status = 'active'
        AND (cm.end_date IS NULL OR cm.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
    `.catch(async () => {
      return await sql`
        SELECT cm.id, mp.name, mp.description, cm.start_date, cm.end_date, cm.status
        FROM customer_memberships cm
        JOIN membership_plans mp ON (cm.plan_id = mp.id)
        WHERE cm.customer_id = ${customerId} AND cm.tenant_id = ${tenantId}
          AND cm.status = 'active'
          AND (cm.end_date IS NULL OR cm.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
      `.catch(() => [])
    })

    // Active packages
    const packageRows = await sql`
      SELECT cp.id, sp.name, cp.remaining_services, cp.total_services, cp.expires_at
      FROM customer_packages cp
      JOIN service_packages sp ON cp.package_id = sp.id
      WHERE cp.customer_id = ${customerId} AND cp.tenant_id = ${tenantId}
        AND cp.is_active = true
        AND (cp.expires_at IS NULL OR cp.expires_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
    `.catch(() => [])

    const packages = packageRows.map((p: any) => {
      let sessions_remaining = 0;
      try {
        const rem = typeof p.remaining_services === 'string' ? JSON.parse(p.remaining_services) : p.remaining_services;
        if (Array.isArray(rem)) {
          sessions_remaining = rem.reduce((sum: number, item: any) => sum + (Number(item.quantity) || 1), 0);
        } else if (typeof rem === 'number') {
          sessions_remaining = rem;
        } else if (rem && typeof rem === 'object') {
          sessions_remaining = Object.values(rem).reduce((sum: number, val: any) => sum + (Number(val) || 0), 0);
        }
      } catch (e) {}
      return {
        id: p.id,
        name: p.name,
        sessions_remaining: sessions_remaining > 0 ? sessions_remaining : 1,
        expiry_date: p.expires_at
      };
    })

    // Wallet balance
    const walletRows = await sql`
      SELECT COALESCE(SUM(
        CASE WHEN type IN ('earned', 'bonus', 'refund') THEN points
             WHEN type IN ('redeemed') THEN -points
             ELSE 0 END
      ), 0) AS balance
      FROM wallet_transactions
      WHERE customer_id = ${customerId} AND tenant_id = ${tenantId}
    `.catch(() => [{ balance: 0 }])

    // Referral code & stats
    const referralCode = `REF${String(customerId).padStart(4, '0')}${String(payload.phone).slice(-4)}`

    // Fetch referral live stats from referral_records or referrals table
    const refStats = await sql`
      SELECT 
        COUNT(*)::int as invited,
        COUNT(CASE WHEN status = 'completed' THEN 1 END)::int as visited,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN reward_amount ELSE 0 END), 0)::numeric as earned
      FROM referral_records
      WHERE referrer_id = ${customerId} AND tenant_id = ${tenantId}
    `.catch(async () => {
      return await sql`
        SELECT 
          COUNT(*)::int as invited,
          COUNT(CASE WHEN status = 'completed' THEN 1 END)::int as visited,
          COALESCE(SUM(reward_paid), 0)::numeric as earned
        FROM referrals
        WHERE referrer_id = ${customerId} AND tenant_id = ${tenantId}
      `.catch(() => [{ invited: 0, visited: 0, earned: 0 }])
    })

    const friendsInvited = Number(refStats[0]?.invited || 0)
    const friendsVisited = Number(refStats[0]?.visited || 0)
    const totalEarned = Number(refStats[0]?.earned || 0)

    return NextResponse.json({
      success: true,
      customer,
      loyalty: {
        current_points: Math.max(0, Number(loyalty.current_points)),
        total_earned: Number(loyalty.total_earned)
      },
      bookings,
      memberships,
      packages,
      wallet_balance: Math.max(0, Number(walletRows[0]?.balance || 0)),
      referral: {
        code: referralCode,
        referrals_count: friendsInvited,
        friends_invited: friendsInvited,
        friends_visited: friendsVisited,
        total_earned: totalEarned
      }
    })
  } catch (error: any) {
    console.error('[Customer Profile GET] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const payload = await getPayload(req)
    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { customerId, tenantId } = payload
    const body = await req.json()
    const { name, email, date_of_birth, date_of_anniversary, gender } = body

    await sql`
      UPDATE customers SET
        full_name = COALESCE(NULLIF(${name || ''}, ''), full_name),
        email = COALESCE(NULLIF(${email || ''}, ''), email),
        date_of_birth = CASE WHEN ${date_of_birth || ''} != '' THEN ${date_of_birth || null}::date ELSE date_of_birth END,
        date_of_anniversary = CASE WHEN ${date_of_anniversary || ''} != '' THEN ${date_of_anniversary || null}::date ELSE date_of_anniversary END,
        gender = COALESCE(NULLIF(${gender || ''}, ''), gender),
        updated_at = NOW()
      WHERE id = ${customerId} AND tenant_id = ${tenantId}
    `

    return NextResponse.json({ success: true, message: 'Profile updated successfully' })
  } catch (error: any) {
    console.error('[Customer Profile PATCH] Error:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
