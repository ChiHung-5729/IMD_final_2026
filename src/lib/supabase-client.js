/**
 * ============================================================================
 * Supabase 雲端資料讀寫與即時多人互動模組（supabase-client.js）
 * ============================================================================
 *
 * 【安全金鑰架構說明】
 * - `SUPABASE_SECRET_KEY`（`sb_secret_...`）：僅存放於 `.env.local` 並由 Next.js Server 端
 *   `/api/robots` 安全存取資料庫，**絕對不會暴露到前端瀏覽器**。
 * - `SUPABASE_ANON_KEY`（`NEXT_PUBLIC_SUPABASE_ANON_KEY`）：**僅可填入 `anon public` 或
 *   `sb_publishable_...` 公開金鑰**，供瀏覽器開啟 Supabase Realtime（線上人數 Presence、
 *   點擊聚焦 Broadcast 與即時 INSERT 推播）。
 * - 若尚未填入任何有效金鑰，則自動降級使用本地預設範例機器人，確保網頁不會報錯。
 *
 * 【Supabase SQL Editor 建立 `robots` 資料表與 Realtime 參考指令】
 *   create table if not exists public.robots (
 *     id uuid primary key default gen_random_uuid(),
 *     created_at timestamptz not null default now(),
 *     robot_type text not null default 'wheeler',
 *     color text not null default '#D7987D',
 *     author_title text not null,
 *     project_url text not null,
 *     description text not null
 *   );
 *   alter table public.robots enable row level security;
 *   create policy "Public read robots" on public.robots for select using (true);
 *   create policy "Public insert robots" on public.robots for insert with check (true);
 *   alter publication supabase_realtime add table public.robots;
 */

// ============================================================================
// ▼ 公開金鑰設定（僅可填入 anon public / sb_publishable_ 公開金鑰，嚴禁放 secret key）
// ============================================================================
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'YOUR_SUPABASE_URL';

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_PUBLIC_KEY';
// ============================================================================

const SUPABASE_ESM_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const ROBOTS_TABLE = 'robots';
const REALTIME_CHANNEL = 'plaza-room';
const LOCAL_STORAGE_KEY = 'interdisciplinary_media_final_robots_v2';
const SERVER_POLL_INTERVAL_MS = 8000;

import {
  MODEL_LABELS,
  MODEL_DEFAULT_COLORS,
  DEFAULT_SAMPLE_ROBOTS,
} from './robotStore';

const LEGACY_MODEL_MAP = {
  astronaut: 'wheeler',
  boxbot: 'canister',
  crawler: 'subfish',
};

/**
 * 檢查是否已填入瀏覽器端可用的公開金鑰（用於 Supabase Realtime）
 */
export function isSupabaseAnonConfigured() {
  const isFilled = (val) =>
    typeof val === 'string' &&
    val.trim().length > 0 &&
    !val.includes('YOUR_') &&
    !val.includes('REPLACE_');

  if (!isFilled(SUPABASE_URL) || !isFilled(SUPABASE_ANON_KEY)) return false;
  // 防呆：絕不允許將 sb_secret_ 金鑰傳給瀏覽器端 SDK
  if (SUPABASE_ANON_KEY.trim().startsWith('sb_secret_')) return false;

  try {
    const parsed = new URL(SUPABASE_URL.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 驗證並自動補齊網址前綴（若無 http:// 或 https:// 則自動補上 https://）
 */
export function normalizeProjectUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { valid: false, url: '' };

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    const validProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const validHost =
      parsed.hostname === 'localhost' ||
      (parsed.hostname.includes('.') && !parsed.hostname.endsWith('.'));
    if (!validProtocol || !validHost) {
      return { valid: false, url: withProtocol };
    }
    return { valid: true, url: parsed.href };
  } catch {
    return { valid: false, url: withProtocol };
  }
}

function normalizeRobotRow(row, fallbackId = '') {
  const rawType = row?.robot_type || row?.modelType;
  const modelType = MODEL_LABELS[rawType]
    ? rawType
    : LEGACY_MODEL_MAP[rawType] || 'wheeler';

  const defaultColor = MODEL_DEFAULT_COLORS[modelType] || '#D7987D';
  const rawColor = String(row?.color || '').trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toUpperCase() : defaultColor;

  const rawDate = row?.created_at ?? row?.createdAt;
  const createdAt =
    typeof rawDate === 'number' ? rawDate : Date.parse(rawDate || '') || Date.now();

  return {
    id: String(row?.id || fallbackId || `robot-${createdAt}`),
    modelType,
    color,
    title: String(row?.author_title ?? row?.title ?? '未命名作品').trim().slice(0, 48),
    url: String(row?.project_url ?? row?.url ?? 'https://example.com').trim(),
    description: String(row?.description || '').trim().slice(0, 150),
    createdAt,
    isSample: Boolean(row?.isSample),
  };
}

function readLocalRobots() {
  if (typeof window === 'undefined') return DEFAULT_SAMPLE_ROBOTS;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_SAMPLE_ROBOTS));
      return DEFAULT_SAMPLE_ROBOTS.map((r) => normalizeRobotRow(r, r.id));
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_SAMPLE_ROBOTS));
      return DEFAULT_SAMPLE_ROBOTS.map((r) => normalizeRobotRow(r, r.id));
    }
    const sampleColorMap = new Map(DEFAULT_SAMPLE_ROBOTS.map((s) => [s.id, s.color]));
    let updated = false;
    const normalized = parsed.map((r, idx) => {
      const item = normalizeRobotRow(r, r.id || `local-${idx}`);
      if (item.isSample && sampleColorMap.has(item.id)) {
        const freshColor = sampleColorMap.get(item.id);
        if (item.color !== freshColor) {
          item.color = freshColor;
          updated = true;
        }
      }
      return item;
    });
    if (updated) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return DEFAULT_SAMPLE_ROBOTS.map((r) => normalizeRobotRow(r, r.id));
  }
}

function writeLocalRobots(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 忽略隱私模式配額錯誤
  }
}

function createSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `visitor-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function loadSupabaseCreateClient() {
  const mod = await import(/* webpackIgnore: true */ SUPABASE_ESM_CDN);
  if (typeof mod?.createClient !== 'function') {
    throw new Error('Failed to load createClient from @supabase/supabase-js@2 CDN');
  }
  return mod.createClient;
}

/**
 * 連線至展示廣場資料層與即時多人頻道（plaza-room）：
 * 1. 若已設定 NEXT_PUBLIC_SUPABASE_ANON_KEY：啟用完整 Supabase 讀寫 + Realtime（INSERT / Presence / Broadcast）
 * 2. 若僅設定伺服器端 SUPABASE_SECRET_KEY：透過 Next.js `/api/robots` 安全讀寫 Supabase `robots` 表並定期同步
 * 3. 若皆未設定或資料表尚未建立：自動降級為本機範例模式，不報錯
 */
export function connectSupabasePlaza({
  onRobotsChange,
  onStatusChange,
  onOnlineCountChange,
  onRemoteFocusChange,
}) {
  const sessionId = createSessionId();

  let disposed = false;
  let mode = 'local'; // 'supabase' | 'server-api' | 'local'
  let supabase = null;
  let roomChannel = null;
  let localBroadcast = null;
  let onStorageListener = null;
  let pollTimer = null;

  const robotsById = new Map();
  const remoteFocusMap = new Map();
  let currentViewingRobotId = null;

  const emitRobots = () => {
    if (disposed || typeof onRobotsChange !== 'function') return;
    const sorted = Array.from(robotsById.values()).sort((a, b) => a.createdAt - b.createdAt);
    onRobotsChange(sorted);
  };

  const emitRemoteFocus = () => {
    if (disposed || typeof onRemoteFocusChange !== 'function') return;
    const activeIds = new Set();
    for (const [peerSession, rId] of remoteFocusMap.entries()) {
      if (peerSession !== sessionId && rId) {
        activeIds.add(rId);
      }
    }
    onRemoteFocusChange(activeIds);
  };

  const emitStatus = (nextMode, label) => {
    mode = nextMode;
    if (!disposed && typeof onStatusChange === 'function') {
      onStatusChange({ mode: nextMode, label });
    }
  };

  const emitOnlineCount = (count) => {
    if (!disposed && typeof onOnlineCountChange === 'function') {
      onOnlineCountChange(Math.max(1, Number(count) || 1));
    }
  };

  const upsertRobot = (robot) => {
    const alreadyExists = robotsById.has(robot.id);
    robotsById.set(robot.id, robot);
    if (!alreadyExists) {
      emitRobots();
    }
  };

  const setupLocalBroadcast = () => {
    if (localBroadcast || typeof BroadcastChannel === 'undefined') return;
    localBroadcast = new BroadcastChannel('plaza-room-local');
    localBroadcast.onmessage = (evt) => {
      const msg = evt?.data;
      if (!msg || msg.sessionId === sessionId) return;
      if (msg.type === 'robot-focus') {
        if (msg.robotId) {
          remoteFocusMap.set(msg.sessionId, msg.robotId);
        } else {
          remoteFocusMap.delete(msg.sessionId);
        }
        emitRemoteFocus();
      }
    };
  };

  const startLocalFallback = () => {
    if (disposed) return;
    supabase = null;
    roomChannel = null;
    emitStatus('local', '本機範例模式');
    emitOnlineCount(1);

    robotsById.clear();
    for (const r of readLocalRobots()) {
      robotsById.set(r.id, r);
    }
    emitRobots();

    onStorageListener = (event) => {
      if (event.key === LOCAL_STORAGE_KEY && mode === 'local') {
        robotsById.clear();
        for (const r of readLocalRobots()) {
          robotsById.set(r.id, r);
        }
        emitRobots();
      }
    };
    window.addEventListener('storage', onStorageListener);
    setupLocalBroadcast();
  };

  const applyFetchedRows = (rows) => {
    if (Array.isArray(rows) && rows.length > 0) {
      let changed = false;
      // 若原本僅載入本機範例，收到雲端真實資料時移除範例占位
      for (const [id, r] of Array.from(robotsById.entries())) {
        if (r.isSample) {
          robotsById.delete(id);
          changed = true;
        }
      }
      for (const row of rows) {
        const normalized = normalizeRobotRow(row);
        if (!robotsById.has(normalized.id)) {
          robotsById.set(normalized.id, normalized);
          changed = true;
        }
      }
      if (changed) emitRobots();
    } else if (robotsById.size === 0) {
      for (const sample of DEFAULT_SAMPLE_ROBOTS) {
        const normalized = normalizeRobotRow(sample, sample.id);
        robotsById.set(normalized.id, normalized);
      }
      emitRobots();
    }
  };

  const tryServerApiMode = async () => {
    try {
      const res = await fetch('/api/robots', { cache: 'no-store' });
      const json = await res.json();
      if (disposed) return false;

      if (!res.ok || !json?.configured) {
        if (json?.detail) {
          console.warn('[Supabase Server API] 尚未就緒（請確認已建立 robots 資料表）：', json.detail);
        }
        return false;
      }

      emitStatus('server-api', 'Supabase 雲端同步');
      emitOnlineCount(1);
      applyFetchedRows(json.robots);
      setupLocalBroadcast();

      // 在尚未填入前端 Anon Key 啟用 WebSocket 前，於分頁可見時輕量輪詢新機器人
      pollTimer = setInterval(async () => {
        if (disposed || document.hidden || mode !== 'server-api') return;
        try {
          const pollRes = await fetch('/api/robots', { cache: 'no-store' });
          if (!pollRes.ok) return;
          const pollJson = await pollRes.json();
          if (Array.isArray(pollJson?.robots)) {
            applyFetchedRows(pollJson.robots);
          }
        } catch {
          // 忽略單次輪詢網路波動
        }
      }, SERVER_POLL_INTERVAL_MS);

      return true;
    } catch {
      return false;
    }
  };

  const init = async () => {
    emitStatus('connecting', '雲端連線中...');

    // 優先路徑 A：已設定瀏覽器公開金鑰 -> 啟用完整 Supabase 讀寫 + Realtime Presence & Broadcast
    if (isSupabaseAnonConfigured()) {
      try {
        const createClient = await loadSupabaseCreateClient();
        if (disposed) return;

        supabase = createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim(), {
          realtime: { params: { eventsPerSecond: 10 } },
        });

        // 讀取 robots（優先嘗試 Server API 以相容嚴格 RLS，失敗再退回 anon select）
        let initialRows = null;
        try {
          const apiRes = await fetch('/api/robots', { cache: 'no-store' });
          if (apiRes.ok) {
            const apiJson = await apiRes.json();
            if (apiJson?.configured && Array.isArray(apiJson.robots)) {
              initialRows = apiJson.robots;
            }
          }
        } catch {
          // fallback below
        }

        if (initialRows === null) {
          const { data, error } = await supabase
            .from(ROBOTS_TABLE)
            .select('id, created_at, robot_type, color, author_title, project_url, description')
            .order('created_at', { ascending: true });
          if (disposed) return;
          if (error) {
            console.warn('[Supabase] 讀取 robots 失敗，改以備援模式：', error.message);
            startLocalFallback();
            return;
          }
          initialRows = data || [];
        }

        applyFetchedRows(initialRows);

        roomChannel = supabase.channel(REALTIME_CHANNEL, {
          config: {
            presence: { key: sessionId },
            broadcast: { self: false },
          },
        });

        roomChannel.on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: ROBOTS_TABLE },
          (payload) => {
            if (disposed || !payload?.new) return;
            const incoming = normalizeRobotRow(payload.new);
            if (robotsById.has(incoming.id)) return;
            // 收到第一筆雲端資料時清除預設範例占位
            for (const [id, r] of Array.from(robotsById.entries())) {
              if (r.isSample) robotsById.delete(id);
            }
            upsertRobot(incoming);
          }
        );

        roomChannel.on('presence', { event: 'sync' }, () => {
          if (disposed || !roomChannel) return;
          const state = roomChannel.presenceState();
          const activeKeys = new Set(Object.keys(state));
          emitOnlineCount(activeKeys.size);

          for (const key of Array.from(remoteFocusMap.keys())) {
            if (!activeKeys.has(key)) remoteFocusMap.delete(key);
          }
          for (const [key, presences] of Object.entries(state)) {
            if (key === sessionId) continue;
            const latest = Array.isArray(presences) ? presences[presences.length - 1] : null;
            if (latest && 'viewingRobotId' in latest) {
              if (latest.viewingRobotId) {
                remoteFocusMap.set(key, latest.viewingRobotId);
              } else {
                remoteFocusMap.delete(key);
              }
            }
          }
          emitRemoteFocus();
        });

        roomChannel.on('broadcast', { event: 'robot-focus' }, ({ payload }) => {
          if (disposed || !payload || payload.sessionId === sessionId) return;
          if (payload.robotId) {
            remoteFocusMap.set(payload.sessionId, payload.robotId);
          } else {
            remoteFocusMap.delete(payload.sessionId);
          }
          emitRemoteFocus();
        });

        roomChannel.subscribe(async (status) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') {
            emitStatus('supabase', 'Supabase 即時同步');
            try {
              await roomChannel.track({
                sessionId,
                online_at: new Date().toISOString(),
                viewingRobotId: currentViewingRobotId,
              });
            } catch {
              // ignore
            }
          }
        });
        return;
      } catch (err) {
        console.warn('[Supabase Realtime] 初始化失敗，嘗試伺服器 API 模式：', err);
      }
    }

    // 路徑 B：使用 Next.js Server 端 `/api/robots`（透過 SUPABASE_SECRET_KEY 安全連線）
    const okServer = await tryServerApiMode();
    if (okServer || disposed) return;

    // 路徑 C：自動降級本機範例模式
    startLocalFallback();
  };

  init();

  async function createRobot(input) {
    const modelType = MODEL_LABELS[input.modelType] ? input.modelType : 'wheeler';
    const color = String(input.color || MODEL_DEFAULT_COLORS[modelType]).toUpperCase();
    const authorTitle = String(input.title || '').trim().slice(0, 48);
    const description = String(input.description || '').trim().slice(0, 150);

    const { valid, url: normalizedUrl } = normalizeProjectUrl(input.url);
    if (!valid) {
      throw new Error('網址格式不正確');
    }

    const insertRow = {
      robot_type: modelType,
      color,
      author_title: authorTitle,
      project_url: normalizedUrl,
      description,
    };

    if (mode === 'server-api' || mode === 'supabase') {
      // 優先透過 Next.js Server API 安全寫入（支援 SUPABASE_SECRET_KEY）
      const apiRes = await fetch('/api/robots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(insertRow),
      });

      if (apiRes.ok) {
        const json = await apiRes.json();
        const created = normalizeRobotRow(json.robot);
        for (const [id, r] of Array.from(robotsById.entries())) {
          if (r.isSample) robotsById.delete(id);
        }
        upsertRobot(created);
        return created;
      }

      // 若無伺服器金鑰但前端 anon key 可直接寫入，退回瀏覽器端 insert
      if (mode === 'supabase' && supabase) {
        const { data, error } = await supabase
          .from(ROBOTS_TABLE)
          .insert(insertRow)
          .select('id, created_at, robot_type, color, author_title, project_url, description')
          .single();
        if (error) throw error;
        const created = normalizeRobotRow(data);
        for (const [id, r] of Array.from(robotsById.entries())) {
          if (r.isSample) robotsById.delete(id);
        }
        upsertRobot(created);
        return created;
      }

      const errJson = await apiRes.json().catch(() => ({}));
      throw new Error(errJson?.error || `寫入失敗 (${apiRes.status})`);
    }

    // 本機降級模式
    const id = `robot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const record = normalizeRobotRow(
      { id, created_at: new Date().toISOString(), ...insertRow },
      id
    );
    const nextList = [...readLocalRobots(), record];
    writeLocalRobots(nextList);
    upsertRobot(record);
    return record;
  }

  function broadcastFocus(robotId) {
    const nextId = robotId ? String(robotId) : null;
    if (currentViewingRobotId === nextId) return;
    currentViewingRobotId = nextId;

    if (mode === 'supabase' && roomChannel) {
      roomChannel
        .send({
          type: 'broadcast',
          event: 'robot-focus',
          payload: { sessionId, robotId: nextId },
        })
        .catch(() => {});

      roomChannel
        .track({
          sessionId,
          online_at: new Date().toISOString(),
          viewingRobotId: nextId,
        })
        .catch(() => {});
    } else if (localBroadcast) {
      localBroadcast.postMessage({
        type: 'robot-focus',
        sessionId,
        robotId: nextId,
      });
    }
  }

  function disconnect() {
    disposed = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (onStorageListener) {
      window.removeEventListener('storage', onStorageListener);
      onStorageListener = null;
    }
    if (localBroadcast) {
      localBroadcast.postMessage({
        type: 'robot-focus',
        sessionId,
        robotId: null,
      });
      localBroadcast.close();
      localBroadcast = null;
    }
    if (supabase && roomChannel) {
      supabase.removeChannel(roomChannel);
      roomChannel = null;
    }
  }

  return { createRobot, broadcastFocus, disconnect };
}
