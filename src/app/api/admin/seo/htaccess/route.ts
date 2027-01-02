import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { siteSettings } from '@/db/schema';
import { getCurrentSession } from '@/lib/auth';

const SETTINGS_KEY = 'htaccess_config';
const MAX_BYTES = 64 * 1024;
const ALLOWED_ROLES = new Set(['super_admin', 'admin', 'seo_manager']);

interface StoredHtaccessConfig {
  content: string;
  updatedAt: string | null;
}

function parseStored(raw: string | null | undefined): StoredHtaccessConfig {
  if (!raw) return { content: '', updatedAt: null };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredHtaccessConfig>;
    return {
      content: typeof parsed.content === 'string' ? parsed.content : '',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return { content: raw, updatedAt: null };
  }
}

async function requireSeoAdmin() {
  const session = await getCurrentSession();
  if (!session) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!ALLOWED_ROLES.has(session.role)) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { session };
}

export async function GET() {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const [row] = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, SETTINGS_KEY))
      .limit(1);

    const data = parseStored(row?.value);
    const bytes = Buffer.byteLength(data.content, 'utf8');
    const lines = data.content ? data.content.split(/\r?\n/).length : 0;

    return NextResponse.json({
      success: true,
      content: data.content,
      updatedAt: data.updatedAt,
      bytes,
      maxBytes: MAX_BYTES,
      lines,
      configured: data.content.trim().length > 0,
    });
  } catch (err) {
    console.error('[htaccess GET]', err);
    return NextResponse.json(
      { error: 'Unable to load .htaccess configuration.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireSeoAdmin();
  if (auth.error) return auth.error;

  try {
    const body = (await request.json().catch(() => null)) as { content?: unknown } | null;
    if (!body || typeof body.content !== 'string') {
      return NextResponse.json({ error: 'Invalid content payload.' }, { status: 400 });
    }

    const content = body.content;
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > MAX_BYTES) {
      return NextResponse.json(
        { error: `.htaccess content exceeds maximum size of 64 KB (${bytes} bytes).` },
        { status: 413 }
      );
    }

    const now = new Date().toISOString();
    const payload = JSON.stringify({ content, updatedAt: now });

    const [existing] = await db
      .select({ id: siteSettings.id })
      .from(siteSettings)
      .where(eq(siteSettings.key, SETTINGS_KEY))
      .limit(1);

    if (existing) {
      await db
        .update(siteSettings)
        .set({ value: payload })
        .where(eq(siteSettings.key, SETTINGS_KEY));
    } else {
      await db.insert(siteSettings).values({ key: SETTINGS_KEY, value: payload });
    }

    const lines = content ? content.split(/\r?\n/).length : 0;

    return NextResponse.json({
      success: true,
      content,
      updatedAt: now,
      bytes,
      maxBytes: MAX_BYTES,
      lines,
      configured: content.trim().length > 0,
    });
  } catch (err) {
    console.error('[htaccess PUT]', err);
    return NextResponse.json(
      { error: 'Unable to save .htaccess configuration.' },
      { status: 500 }
    );
  }
}
