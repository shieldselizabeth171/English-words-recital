import type {
  CheckinRecord,
  PassageItem,
  SyncPayload,
  UserSettings,
  WordProgress,
  WordbookData,
} from '../types/vocab';

const GIST_FILENAME = 'lexicontext-sync.json';
const GIST_DESCRIPTION = 'LexiContext 词境 · 跨端私有学习同步数据（iPhone / iPad / Desktop）';

/**
 * Strip device-local secrets/metadata that shouldn't leak or overwrite local dict config on sync.
 */
export function stripLocalOnlySettings(settings: UserSettings): Partial<UserSettings> {
  return {
    selectedBookIds: settings.selectedBookIds,
    dailyNewLimit: settings.dailyNewLimit,
    dailyReviewLimitOverride: settings.dailyReviewLimitOverride,
    vocabFilterLevel: settings.vocabFilterLevel,
    rankingStrategy: settings.rankingStrategy,
    preferredAccent: settings.preferredAccent,
    theme: settings.theme,
    highlightMode: settings.highlightMode,
    preferredPassageStyle: settings.preferredPassageStyle,
    hkuTargetDate: settings.hkuTargetDate,
    hkuGoalTitle: settings.hkuGoalTitle,
    updatedAt: settings.updatedAt,
  };
}

/**
 * Deterministic CRDT-inspired merge between local and remote payloads so
 * concurrent study on iPhone and iPad never loses progress or check-in counts.
 */
export function mergeSyncPayloads(local: SyncPayload, remote: SyncPayload): SyncPayload {
  // 1. Merge word progress by updatedAt (LWW) while preserving notes/starred intelligently
  const mergedProgress: Record<string, WordProgress> = { ...local.progress };
  for (const [word, rItem] of Object.entries(remote.progress || {})) {
    const lItem = mergedProgress[word];
    if (!lItem) {
      mergedProgress[word] = rItem;
      continue;
    }
    const remoteNewer = (rItem.updatedAt || '') > (lItem.updatedAt || '');
    const winner = remoteNewer ? rItem : lItem;
    const loser = remoteNewer ? lItem : rItem;
    mergedProgress[word] = {
      ...winner,
      note: winner.note || loser.note || '',
      contextSentence: winner.contextSentence || loser.contextSentence || '',
      reviewCount: Math.max(winner.reviewCount || 0, loser.reviewCount || 0),
    };
  }

  // 2. Merge daily checkins by taking max metrics per day
  const mergedCheckins: Record<string, CheckinRecord> = { ...local.checkins };
  for (const [date, rRec] of Object.entries(remote.checkins || {})) {
    const lRec = mergedCheckins[date];
    if (!lRec) {
      mergedCheckins[date] = rRec;
      continue;
    }
    mergedCheckins[date] = {
      date,
      newWordsCount: Math.max(lRec.newWordsCount || 0, rRec.newWordsCount || 0),
      reviewWordsCount: Math.max(lRec.reviewWordsCount || 0, rRec.reviewWordsCount || 0),
      passagesRead: Math.max(lRec.passagesRead || 0, rRec.passagesRead || 0),
      minutesSpent: Math.max(lRec.minutesSpent || 0, rRec.minutesSpent || 0),
      goalCompleted: Boolean(lRec.goalCompleted || rRec.goalCompleted),
      updatedAt:
        (rRec.updatedAt || '') > (lRec.updatedAt || '') ? rRec.updatedAt : lRec.updatedAt,
    };
  }

  // 3. Merge custom books by ID
  const booksMap = new Map<string, WordbookData>();
  for (const b of local.customBooks || []) booksMap.set(b.id, b);
  for (const b of remote.customBooks || []) {
    if (!booksMap.has(b.id)) booksMap.set(b.id, b);
  }

  // 4. Merge custom passages by ID
  const passagesMap = new Map<string, PassageItem>();
  for (const p of local.customPassages || []) passagesMap.set(p.id, p);
  for (const p of remote.customPassages || []) {
    if (!passagesMap.has(p.id)) passagesMap.set(p.id, p);
  }

  // 5. Merge settings by updatedAt
  const remoteSettingsNewer =
    (remote.settings?.updatedAt || '') > (local.settings?.updatedAt || '');
  const mergedSettings = remoteSettingsNewer
    ? { ...local.settings, ...remote.settings }
    : { ...remote.settings, ...local.settings };

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: mergedSettings,
    progress: mergedProgress,
    checkins: mergedCheckins,
    customBooks: Array.from(booksMap.values()),
    customPassages: Array.from(passagesMap.values()),
  };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Find an existing LexiContext sync gist on the user's GitHub account.
 */
async function findExistingSyncGist(token: string): Promise<string | null> {
  const res = await fetch('https://api.github.com/gists?per_page=50', {
    headers: githubHeaders(token),
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('GitHub Token 无效或已过期，请重新生成并勾选 gist 权限。');
    throw new Error(`查询 GitHub Gist 失败（HTTP ${res.status}）`);
  }
  const gists = (await res.json()) as { id: string; files?: Record<string, unknown> }[];
  const found = gists.find((g) => g.files && GIST_FILENAME in g.files);
  return found ? found.id : null;
}

/**
 * Perform full bidirectional sync against a private GitHub Gist.
 */
export async function syncWithGitHubGist(
  token: string,
  knownGistId: string,
  localPayload: SyncPayload
): Promise<{ gistId: string; merged: SyncPayload; syncedAt: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('请先填写 GitHub Personal Access Token（仅需勾选 gist 权限）。');
  }

  let gistId = knownGistId.trim();
  if (!gistId) {
    gistId = (await findExistingSyncGist(cleanToken)) || '';
  }

  let remotePayload: SyncPayload | null = null;

  if (gistId) {
    const getRes = await fetch(`https://api.github.com/gists/${gistId}`, {
      headers: githubHeaders(cleanToken),
    });
    if (getRes.ok) {
      const gistData = await getRes.json();
      const fileObj = gistData?.files?.[GIST_FILENAME];
      let rawText: string = fileObj?.content || '';
      if (fileObj?.truncated && fileObj?.raw_url) {
        const rawRes = await fetch(fileObj.raw_url);
        if (rawRes.ok) rawText = await rawRes.text();
      }
      if (rawText) {
        try {
          remotePayload = JSON.parse(rawText) as SyncPayload;
        } catch {
          remotePayload = null;
        }
      }
    } else if (getRes.status === 404) {
      gistId = '';
    } else if (getRes.status === 401) {
      throw new Error('GitHub Token 认证失败，请确认已勾选 gist 权限。');
    } else {
      throw new Error(`拉取云端同步数据失败（HTTP ${getRes.status}）`);
    }
  }

  const merged = remotePayload ? mergeSyncPayloads(localPayload, remotePayload) : localPayload;
  const serialized = JSON.stringify(merged);

  if (!gistId) {
    const createRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: githubHeaders(cleanToken),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
    if (!createRes.ok) {
      throw new Error(`创建私有同步 Gist 失败（HTTP ${createRes.status}），请确认 Token 拥有 gist 写入权限。`);
    }
    const created = await createRes.json();
    gistId = created.id;
  } else {
    const patchRes = await fetch(`https://api.github.com/gists/${gistId}`, {
      method: 'PATCH',
      headers: githubHeaders(cleanToken),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
    if (!patchRes.ok) {
      throw new Error(`推送同步数据到 Gist 失败（HTTP ${patchRes.status}）`);
    }
  }

  return {
    gistId,
    merged,
    syncedAt: new Date().toISOString(),
  };
}
