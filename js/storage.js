/**
 * LocalStorage 永続化モジュール
 * - 進行中のラウンドデータ
 * - 保存済みラウンド履歴
 * - ユーザー登録マイコース
 */
window.GolfStorage = (function () {
  const KEYS = {
    ACTIVE_ROUND: 'golf_score_active_round_v1',
    HISTORY: 'golf_score_history_v1',
    CUSTOM_COURSES: 'golf_score_custom_courses_v1'
  };

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      console.warn('Failed to parse localStorage data:', e);
      return fallback;
    }
  }

  function saveActiveRound(round) {
    try {
      localStorage.setItem(KEYS.ACTIVE_ROUND, JSON.stringify(round));
    } catch (e) {
      console.warn('Could not save active round:', e);
    }
  }

  function loadActiveRound() {
    return safeParse(localStorage.getItem(KEYS.ACTIVE_ROUND), null);
  }

  function clearActiveRound() {
    localStorage.removeItem(KEYS.ACTIVE_ROUND);
  }

  function loadCustomCourses() {
    return safeParse(localStorage.getItem(KEYS.CUSTOM_COURSES), []);
  }

  function saveCustomCourse(courseObj) {
    const list = loadCustomCourses();
    const existingIdx = list.findIndex(
      (c) => c.name.trim() === courseObj.name.trim()
    );
    const record = {
      id: existingIdx >= 0 ? list[existingIdx].id : 'custom-' + Date.now(),
      name: courseObj.name.trim(),
      prefecture: courseObj.prefecture || 'マイコース',
      aliases: courseObj.aliases || [],
      out: [...courseObj.out],
      in: [...courseObj.in],
      updatedAt: new Date().toISOString()
    };

    if (existingIdx >= 0) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }

    localStorage.setItem(KEYS.CUSTOM_COURSES, JSON.stringify(list));
    return record;
  }

  function deleteCustomCourse(id) {
    const list = loadCustomCourses().filter((c) => c.id !== id);
    localStorage.setItem(KEYS.CUSTOM_COURSES, JSON.stringify(list));
    return list;
  }

  function loadHistory() {
    return safeParse(localStorage.getItem(KEYS.HISTORY), []);
  }

  function saveRoundToHistory(round) {
    const history = loadHistory();
    const copy = JSON.parse(JSON.stringify(round));
    copy.savedAt = new Date().toISOString();
    if (!copy.id) {
      copy.id = 'round-' + Date.now();
    }
    const existingIdx = history.findIndex((r) => r.id === copy.id);
    if (existingIdx >= 0) {
      history[existingIdx] = copy;
    } else {
      history.unshift(copy);
    }
    // 最新30件まで保持
    const trimmed = history.slice(0, 30);
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(trimmed));
    return trimmed;
  }

  function deleteHistoryRound(id) {
    const history = loadHistory().filter((r) => r.id !== id);
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(history));
    return history;
  }

  return {
    saveActiveRound,
    loadActiveRound,
    clearActiveRound,
    loadCustomCourses,
    saveCustomCourse,
    deleteCustomCourse,
    loadHistory,
    saveRoundToHistory,
    deleteHistoryRound
  };
})();
