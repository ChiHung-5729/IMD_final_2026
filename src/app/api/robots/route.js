import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const VALID_ROBOT_TYPES = new Set(['wheeler', 'subfish', 'canister', 'rabbit']);
const DEFAULT_COLORS = {
  wheeler: '#D7987D',
  subfish: '#2E6B75',
  canister: '#92C3BE',
  rabbit: '#F9DED4',
};

function getServerSupabaseConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const isValid = (v) =>
    v.length > 0 && !v.includes('YOUR_') && !v.includes('REPLACE_');

  if (!isValid(url) || !isValid(secretKey)) return null;
  return { url, secretKey };
}

/**
 * 依據金鑰格式建立正確的 Supabase REST 請求標頭：
 * - 新版 sb_secret_... 僅能透過 apikey 標頭傳送（不可放進 Authorization: Bearer）
 * - 舊版 JWT service_role key 則同時傳送 apikey 與 Authorization: Bearer
 */
function buildSupabaseHeaders(secretKey, extra = {}) {
  const headers = {
    apikey: secretKey,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (!secretKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${secretKey}`;
  }
  return headers;
}

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { valid: false, url: '' };
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    const okProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const okHost =
      parsed.hostname === 'localhost' ||
      (parsed.hostname.includes('.') && !parsed.hostname.endsWith('.'));
    return okProtocol && okHost
      ? { valid: true, url: parsed.href }
      : { valid: false, url: withProtocol };
  } catch {
    return { valid: false, url: withProtocol };
  }
}

/**
 * GET /api/robots — 由 Next.js Server 端安全讀取 Supabase `robots` 資料表
 */
export async function GET() {
  const cfg = getServerSupabaseConfig();
  if (!cfg) {
    return NextResponse.json({ configured: false, robots: [] }, { status: 200 });
  }

  try {
    const endpoint =
      `${cfg.url}/rest/v1/robots` +
      `?select=id,created_at,robot_type,color,author_title,project_url,description` +
      `&order=created_at.asc`;

    const res = await fetch(endpoint, {
      method: 'GET',
      headers: buildSupabaseHeaders(cfg.secretKey),
      cache: 'no-store',
    });

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { configured: true, error: `Supabase GET 失敗 (${res.status})`, detail },
        { status: res.status }
      );
    }

    const robots = await res.json();
    return NextResponse.json({ configured: true, robots: Array.isArray(robots) ? robots : [] });
  } catch (err) {
    return NextResponse.json(
      { configured: true, error: '無法連線至 Supabase', detail: String(err?.message || err) },
      { status: 502 }
    );
  }
}

/**
 * POST /api/robots — 由 Next.js Server 端驗證並安全寫入 Supabase `robots` 資料表
 */
export async function POST(request) {
  const cfg = getServerSupabaseConfig();
  if (!cfg) {
    return NextResponse.json(
      { error: '伺服器尚未設定 NEXT_PUBLIC_SUPABASE_URL 與 SUPABASE_SECRET_KEY' },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '請求 JSON 格式錯誤' }, { status: 400 });
  }

  const robotType = VALID_ROBOT_TYPES.has(body?.robot_type) ? body.robot_type : 'wheeler';
  const rawColor = String(body?.color || '').trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(rawColor)
    ? rawColor.toUpperCase()
    : DEFAULT_COLORS[robotType];
  const authorTitle = String(body?.author_title || '').trim().slice(0, 48);
  const description = String(body?.description || '').trim().slice(0, 150);
  const { valid, url: projectUrl } = normalizeUrl(body?.project_url);

  if (!authorTitle) {
    return NextResponse.json({ error: '請輸入作者名稱' }, { status: 400 });
  }
  if (!valid) {
    return NextResponse.json({ error: '網址格式不正確' }, { status: 400 });
  }
  if (!description) {
    return NextResponse.json({ error: '請輸入 150 字以內的簡介' }, { status: 400 });
  }

  try {
    const endpoint =
      `${cfg.url}/rest/v1/robots` +
      `?select=id,created_at,robot_type,color,author_title,project_url,description`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: buildSupabaseHeaders(cfg.secretKey, {
        Prefer: 'return=representation',
      }),
      body: JSON.stringify({
        robot_type: robotType,
        color,
        author_title: authorTitle,
        project_url: projectUrl,
        description,
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      return NextResponse.json(
        { error: `Supabase INSERT 失敗 (${res.status})`, detail },
        { status: res.status }
      );
    }

    const rows = await res.json();
    const created = Array.isArray(rows) ? rows[0] : rows;
    return NextResponse.json({ robot: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: '寫入 Supabase 失敗', detail: String(err?.message || err) },
      { status: 502 }
    );
  }
}
