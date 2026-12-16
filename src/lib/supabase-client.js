/**
 * ============================================================================
 * Supabase 雲端資料讀寫與即時多人互動模組（supabase-client.js）
 * ============================================================================
 *
 * 【安全提醒（極重要）】
 * 1. 下方 `SUPABASE_ANON_KEY` **僅可填入 Supabase 專案的 `anon public` 公開金鑰**！
 * 2. **嚴禁**填入 `service_role` 或 `secret` 權限金鑰至前端程式碼或環境變數中。
 * 3. 若尚未填入有效金鑰，程式會自動降級為「本機範例模式」，載入預設 4 隻範例機器人且不會報錯。
 *
 * 【如何填入設定（二擇一）】
 * 方式 A（推薦 Vercel / Next.js）：複製 `.env.local.example` 為 `.env.local` 並填入：
 *   NEXT_PUBLIC_SUPABASE_URL=https://你的專案.supabase.co
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY=你的_anon_public_金鑰
 * 方式 B：直接替換下方常數的預設字串。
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
// ▼ 請填入您的 Supabase 專案網址與 anon public 金鑰（切勿使用 service_role / secret）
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
 * 檢查是否已填入有效的 Supabase URL 與 anon public 金鑰
 */
export function isSupabaseConfigured() {
  const isFilled = (val) =>
    typeof val === 'string' &&
    val.trim().length > 0 &&
    !val.includes('YOUR_') &&
    !val.includes('REPLACE_');

  if (!isFilled(SUPABASE_URL) || !isFilled(SUPABASE_ANON_KEY)) return false;

  try {
    const parsed = new URL(SUPABASE_URL.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 驗證並自動補齊網址前綴（若使用者未輸入 http:// 或 https://，自動補上 https://）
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

/**
 * 將 Supabase `robots` 資料列或本機資料統一轉換為應用程式內部格式
 * 資料表欄位對應：
 *   id, created_at, robot_type, color, author_title, project_url, description
 */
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

/**
 * 透過原生 ES Modules CDN 動態引入 `@supabase/supabase-js@2`
 * 使用 webpackIgnore 避免 Next.js 嘗試在建置期離線打包外部 CDN 模組
 */
async function loadSupabaseCreateClient() {
  const mod = await import(/* webpackIgnore: true */ SUPABASE_ESM_CDN);
  if (typeof mod?.createClient !== 'function') {
    throw new Error('Failed to load createClient from @supabase/supabase-js@2 CDN');
  }
  return mod.createClient;
}

/**
 * 連線至展示廣場資料層與 Realtime 多人頻道（plaza-room）
 * 自動判斷使用 Supabase 雲端同步或降級為本機範例模式
 */
export function connectSupabasePlaza({
  onRobotsChange,
  onStatusChange,
  onOnlineCountChange,
  onRemoteFocusChange,
}) {
  const sessionId = createSessionId();

  let disposed = false;
  let mode = 'local'; // 'supabase' | 'local'
  let supabase = null;
  let roomChannel = null;
  let localBroadcast = null;
  let onStorageListener = null;

  // 維護目前場上機器人 Map（嚴格以 robot.id 去重，避免自己新增時重複生成兩次）
  const robotsById = new Map();
  // 維護其他線上使用者的聚焦狀態：sessionId -> robotId | null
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
    // 若清單目前僅為預設範例且迎來第一筆雲端真實資料，保留不衝突；同 ID 嚴格去重
    const alreadyExists = robotsById.has(robot.id);
    robotsById.set(robot.id, robot);
    if (!alreadyExists) {
      emitRobots();
    }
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

    // 本機多分頁備援廣播（未填金鑰時也能跨分頁測試「瀏覽中」標籤）
    if (typeof BroadcastChannel !== 'undefined') {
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
    }
  };

  const initSupabase = async () => {
    if (!isSupabaseConfigured()) {
      startLocalFallback();
      return;
    }

    emitStatus('connecting', '雲端連線中...');

    try {
      const createClient = await loadSupabaseCreateClient();
      if (disposed) return;

      supabase = createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim(), {
        realtime: {
          params: { eventsPerSecond: 10 },
        },
      });

      // 1. 初始化讀取 `robots` 資料表所有已建立的機器人
      const { data, error } = await supabase
        .from(ROBOTS_TABLE)
        .select('id, created_at, robot_type, color, author_title, project_url, description')
        .order('created_at', { ascending: true });

      if (disposed) return;
      if (error) {
        console.warn('[Supabase] 讀取 robots 資料表失敗，降級為本機範例模式：', error.message);
        startLocalFallback();
        return;
      }

      robotsById.clear();
      if (Array.isArray(data) && data.length > 0) {
        for (const row of data) {
          const normalized = normalizeRobotRow(row);
          robotsById.set(normalized.id, normalized);
        }
      } else {
        // 資料表尚無紀錄時顯示本地預設範例，確保 3D 廣場初始不空蕩
        for (const sample of DEFAULT_SAMPLE_ROBOTS) {
          const normalized = normalizeRobotRow(sample, sample.id);
          robotsById.set(normalized.id, normalized);
        }
      }
      emitRobots();

      // 2. 建立 Realtime 頻道 `plaza-room`（整合 Postgres INSERT + Presence + Broadcast）
      roomChannel = supabase.channel(REALTIME_CHANNEL, {
        config: {
          presence: { key: sessionId },
          broadcast: { self: false },
        },
      });

      // 2a. 訂閱 `robots` 資料表 INSERT 即時事件（透過 robot.id 去重避免自己重複生成）
      roomChannel.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: ROBOTS_TABLE },
        (payload) => {
          if (disposed || !payload?.new) return;
          const incoming = normalizeRobotRow(payload.new);
          if (robotsById.has(incoming.id)) return;
          upsertRobot(incoming);
        }
      );

      // 2b. Presence：同步線上逛展人數，並在有人離線時自動清除其「瀏覽中」狀態
      roomChannel.on('presence', { event: 'sync' }, () => {
        if (disposed || !roomChannel) return;
        const state = roomChannel.presenceState();
        const activeSessionKeys = new Set(Object.keys(state));
        emitOnlineCount(activeSessionKeys.size);

        // 同步所有在線使用者的聚焦目標，移除已斷線訪客
        for (const key of Array.from(remoteFocusMap.keys())) {
          if (!activeSessionKeys.has(key)) {
            remoteFocusMap.delete(key);
          }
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

      // 2c. Broadcast：即時接收其他訪客點擊聚焦／取消聚焦機器人的廣播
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
          } catch (trackErr) {
            console.warn('[Supabase] Presence track 失敗：', trackErr);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[Supabase] Realtime 頻道連線異常：', status);
        }
      });
    } catch (err) {
      console.warn('[Supabase] 初始化失敗，自動降級為本機範例模式：', err);
      startLocalFallback();
    }
  };

  initSupabase();

  /**
   * 新增作品機器人（自動補齊網址 https:// 並寫入 Supabase `robots` 資料表或本機備援）
   */
  async function createRobot(input) {
    const modelType = MODEL_LABELS[input.modelType] ? input.modelType : 'wheeler';
    const color = String(input.color || MODEL_DEFAULT_COLORS[modelType]).toUpperCase();
    const authorTitle = String(input.title || '').trim().slice(0, 48);
    const description = String(input.description || '').trim().slice(0, 150);

    const { valid, url: normalizedUrl } = normalizeProjectUrl(input.url);
    if (!valid) {
      throw new Error('網址格式不正確');
    }

    if (mode === 'supabase' && supabase) {
      const insertRow = {
        robot_type: modelType,
        color,
        author_title: authorTitle,
        project_url: normalizedUrl,
        description,
      };

      const { data, error } = await supabase
        .from(ROBOTS_TABLE)
        .insert(insertRow)
        .select('id, created_at, robot_type, color, author_title, project_url, description')
        .single();

      if (error) {
        throw error;
      }

      const created = normalizeRobotRow(data);
      // 立即寫入本地 Map，之後收到自己的 Realtime INSERT 事件時會依 robot.id 自動忽略去重
      upsertRobot(created);
      return created;
    }

    // 本機降級模式
    const id = `robot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const record = normalizeRobotRow(
      {
        id,
        created_at: new Date().toISOString(),
        robot_type: modelType,
        color,
        author_title: authorTitle,
        project_url: normalizedUrl,
        description,
      },
      id
    );

    const nextList = [...readLocalRobots(), record];
    writeLocalRobots(nextList);
    upsertRobot(record);
    return record;
  }

  /**
   * 廣播目前點擊聚焦的機器人 ID（傳入 null 表示取消聚焦）
   */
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
