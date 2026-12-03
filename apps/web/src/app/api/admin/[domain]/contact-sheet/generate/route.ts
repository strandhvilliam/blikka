import { NextRequest, NextResponse } from 'next/server'
import { appRouter, createCallerFactory, createTRPCContext } from '@blikka/api/trpc'
import { TRPCError } from '@trpc/server'
import { serverRuntime } from '@/lib/server-runtime'

export const runtime = 'nodejs'
export const maxDuration = 180

const createCaller = createCallerFactory(appRouter)

/**
 * Dedicated high-memory (4096 MB) endpoint for manual admin contact-sheet generation so the main
 * `/api/trpc` function stays at default memory (1024 MB) for all other traffic.
 */
export async function POST(
  request: NextRequest,
  routeContext: { params: Promise<{ domain: string }> },
) {
  const { domain } = await routeContext.params

  let reference: string
  try {
    const body = (await request.json()) as { reference?: unknown }
    if (typeof body?.reference !== 'string' || !body.reference.trim()) {
      return NextResponse.json({ error: 'Participant reference is required' }, { status: 400 })
    }
    reference = body.reference.trim()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  try {
    const headers = new Headers(request.headers)
    headers.set('x-marathon-domain', domain)

    const ctx = await createTRPCContext({
      runtime: serverRuntime,
      headers,
    })
    const caller = createCaller(ctx)
    const result = await caller.contactSheets.generateContactSheet({ domain, reference })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof TRPCError) {
      const status =
        error.code === 'UNAUTHORIZED'
          ? 401
          : error.code === 'FORBIDDEN'
            ? 403
            : error.code === 'NOT_FOUND'
              ? 404
              : error.code === 'BAD_REQUEST'
                ? 400
                : 500
      return NextResponse.json({ error: error.message }, { status })
    }
    console.error(error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate contact sheet' },
      { status: 500 },
    )
  }
}
