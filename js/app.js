/**
 * GREEN CARD — ゴルフスコア管理アプリ メインロジック
 */
(function () {
  'use strict';

  const PLAYER_COLORS = ['#1b6543', '#235789', '#b87d14', '#9e324a'];

  // ==================== State ====================
  let state = {
    view: 'setup', // 'setup' | 'scoring' | 'scorecard'
    currentHole: 0, // 0..17
    sortMode: 'order', // 'order' | 'rank'
    showPutts: true,
    showFwGir: true,
    showPenalties: false,
    openMemos: {}, // key: `${playerId}-${holeIdx}` -> boolean
    round: null,
    customCourses: [],
    history: [],
    acHighlightIdx: -1,
    resetConfirmPending: false
  };

  let toastTimer = null;
  let resetConfirmTimer = null;
  let deferredInstallPrompt = null;

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function createEmptyHoleRecord() {
    return {
      score: null,
      putts: null,
      fw: null, // 'keep' | 'left' | 'right' | 'miss' | null
      gir: null, // true | false | null
      girManual: false,
      ob: 0,
      bunker: false,
      penalty: 0,
      memo: ''
    };
  }

  function createDefaultRound() {
    const defaultCourse = window.GolfCourses.BUILTIN_COURSES[0];
    return {
      id: 'round-' + Date.now(),
      courseName: '',
      courseId: null,
      date: todayIso(),
      startSide: 'OUT',
      pars: [...defaultCourse.out, ...defaultCourse.in],
      players: [0, 1, 2, 3].map((idx) => ({
        id: idx,
        name: `プレーヤー ${idx + 1}`,
        active: true,
        color: PLAYER_COLORS[idx]
      })),
      scores: [0, 1, 2, 3].map(() =>
        Array.from({ length: 18 }, () => createEmptyHoleRecord())
      )
    };
  }

  // ==================== Helpers ====================
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, 2600);
  }

  function saveState() {
    window.GolfStorage.saveActiveRound(state.round);
    updateHeaderSummary();
  }

  function getActivePlayers() {
    const active = state.round.players.filter((p) => p.active);
    return active.length > 0 ? active : [state.round.players[0]];
  }

  function getHoleSequence() {
    if (state.round.startSide === 'IN') {
      return [9, 10, 11, 12, 13, 14, 15, 16, 17, 0, 1, 2, 3, 4, 5, 6, 7, 8];
    }
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  }

  function recalcAutoGir(rec, par) {
    if (rec.girManual) return;
    if (rec.score !== null && rec.putts !== null) {
      rec.gir = rec.score - rec.putts <= par - 2;
    } else {
      rec.gir = null;
    }
  }

  function getScoreMeta(score, par) {
    if (score === null || score === undefined) {
      return { symbol: '—', label: '未入力', cls: 'is-empty', diff: null };
    }
    const diff = score - par;
    if (score === 1) return { symbol: '◎', label: 'ホールインワン', cls: 'is-eagle', diff };
    if (diff <= -3) return { symbol: '◎', label: 'アルバトロス', cls: 'is-eagle', diff };
    if (diff === -2) return { symbol: '◎', label: 'イーグル', cls: 'is-eagle', diff };
    if (diff === -1) return { symbol: '○', label: 'バーディ', cls: 'is-birdie', diff };
    if (diff === 0) return { symbol: '−', label: 'パー', cls: 'is-par', diff };
    if (diff === 1) return { symbol: '△', label: 'ボギー', cls: 'is-bogey', diff };
    if (diff === 2) return { symbol: '□', label: 'ダブルボギー', cls: 'is-double', diff };
    return { symbol: `+${diff}`, label: `+${diff}`, cls: 'is-over', diff };
  }

  function formatToPar(diff) {
    if (diff === null || diff === undefined) return '—';
    if (diff === 0) return 'E';
    return diff > 0 ? `+${diff}` : `${diff}`;
  }

  function computePlayerStats(playerId) {
    const records = state.round.scores[playerId] || [];
    const pars = state.round.pars;

    let outScore = 0, outHoles = 0, outPutts = 0, outPuttHoles = 0;
    let inScore = 0, inHoles = 0, inPutts = 0, inPuttHoles = 0;
    let playedPar = 0;
    let fwOpportunities = 0, fwKeep = 0, fwLeft = 0, fwRight = 0, fwMiss = 0;
    let girOpportunities = 0, girHit = 0;
    let obTotal = 0, bunkerTotal = 0, penaltyTotal = 0;
    let birdieOrBetter = 0, parsCount = 0, bogeys = 0, doubleOrWorse = 0;

    for (let h = 0; h < 18; h++) {
      const rec = records[h];
      const par = pars[h];
      if (!rec) continue;

      if (rec.score !== null) {
        playedPar += par;
        if (h < 9) {
          outScore += rec.score;
          outHoles++;
        } else {
          inScore += rec.score;
          inHoles++;
        }
        const diff = rec.score - par;
        if (diff <= -1) birdieOrBetter++;
        else if (diff === 0) parsCount++;
        else if (diff === 1) bogeys++;
        else doubleOrWorse++;
      }

      if (rec.putts !== null) {
        if (h < 9) {
          outPutts += rec.putts;
          outPuttHoles++;
        } else {
          inPutts += rec.putts;
          inPuttHoles++;
        }
      }

      if (par >= 4 && rec.fw) {
        fwOpportunities++;
        if (rec.fw === 'keep') fwKeep++;
        else if (rec.fw === 'left') fwLeft++;
        else if (rec.fw === 'right') fwRight++;
        else if (rec.fw === 'miss') fwMiss++;
      }

      if (rec.gir !== null) {
        girOpportunities++;
        if (rec.gir === true) girHit++;
      }

      obTotal += rec.ob || 0;
      if (rec.bunker) bunkerTotal++;
      penaltyTotal += rec.penalty || 0;
    }

    const totalHoles = outHoles + inHoles;
    const totalScore = totalHoles > 0 ? outScore + inScore : null;
    const toPar = totalHoles > 0 ? totalScore - playedPar : null;
    const totalPuttHoles = outPuttHoles + inPuttHoles;
    const totalPutts = totalPuttHoles > 0 ? outPutts + inPutts : null;
    const avgPutts = totalPuttHoles > 0 ? (totalPutts / totalPuttHoles).toFixed(2) : null;
    const fwRate = fwOpportunities > 0 ? Math.round((fwKeep / fwOpportunities) * 1000) / 10 : null;
    const girRate = girOpportunities > 0 ? Math.round((girHit / girOpportunities) * 1000) / 10 : null;

    return {
      outScore: outHoles > 0 ? outScore : null,
      outHoles,
      outPutts: outPuttHoles > 0 ? outPutts : null,
      inScore: inHoles > 0 ? inScore : null,
      inHoles,
      inPutts: inPuttHoles > 0 ? inPutts : null,
      totalScore,
      totalHoles,
      toPar,
      totalPutts,
      avgPutts,
      fwOpportunities,
      fwKeep,
      fwLeft,
      fwRight,
      fwMiss,
      fwRate,
      girOpportunities,
      girHit,
      girRate,
      obTotal,
      bunkerTotal,
      penaltyTotal,
      birdieOrBetter,
      parsCount,
      bogeys,
      doubleOrWorse
    };
  }

  function getCompletedHolesCount() {
    const active = getActivePlayers();
    let count = 0;
    for (let h = 0; h < 18; h++) {
      const allScored = active.every((p) => state.round.scores[p.id][h].score !== null);
      if (allScored) count++;
    }
    return count;
  }

  function updateHeaderSummary() {
    const el = document.getElementById('header-course-summary');
    if (!el) return;
    const name = state.round.courseName.trim() || 'コース未設定';
    const parInfo = window.GolfCourses.getParSummary(state.round.pars);
    el.textContent = `${name}（Par ${parInfo.total}）`;
  }

  // ==================== Navigation ====================
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    const target = document.getElementById('view-' + viewName);
    if (target) target.classList.add('is-active');

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });

    if (viewName === 'setup') {
      renderSetupView();
    } else if (viewName === 'scoring') {
      renderScoringView();
    } else if (viewName === 'scorecard') {
      renderScorecardView();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==================== VIEW 1: SETUP ====================
  function showCourseBanner(type, message) {
    const banner = document.getElementById('course-status-banner');
    if (!banner) return;
    banner.hidden = false;
    banner.className = `status-banner ${type === 'success' ? 'is-success' : 'is-info'}`;
    banner.textContent = message;
  }

  function applyCourseSelection(course) {
    state.round.courseName = course.name;
    state.round.courseId = course.id;
    state.round.pars = [...course.out, ...course.in];

    // 既存入力があるホールの自動パーオンを再計算
    for (let p = 0; p < 4; p++) {
      for (let h = 0; h < 18; h++) {
        const rec = state.round.scores[p][h];
        if (state.round.pars[h] === 3) rec.fw = null;
        recalcAutoGir(rec, state.round.pars[h]);
      }
    }

    const input = document.getElementById('course-name-input');
    if (input) input.value = course.name;

    const sum = window.GolfCourses.getParSummary(state.round.pars);
    showCourseBanner(
      'success',
      `✓ 「${course.name}」のPar（OUT ${sum.outTotal} / IN ${sum.inTotal}・計 Par ${sum.total}）を自動セットしました`
    );

    closeCourseDropdown();
    saveState();
    renderSetupParGrid();
  }

  function autoSetCourseFromInput() {
    const input = document.getElementById('course-name-input');
    const raw = (input ? input.value : '').trim();
    if (!raw) {
      showToast('コース名を入力してください');
      if (input) input.focus();
      return;
    }

    const match = window.GolfCourses.findExactOrBestMatch(raw, state.customCourses);
    if (match) {
      applyCourseSelection(match);
      showToast(`${match.name} のParをセットしました`);
    } else {
      // 未登録コースの場合は標準Par 72をセット
      state.round.courseName = raw;
      state.round.courseId = null;
      const preset = window.GolfCourses.PAR_PRESETS[72];
      state.round.pars = [...preset.out, ...preset.in];
      for (let p = 0; p < 4; p++) {
        for (let h = 0; h < 18; h++) {
          recalcAutoGir(state.round.scores[p][h], state.round.pars[h]);
        }
      }
      showCourseBanner(
        'info',
        `「${raw}」は内蔵リストに未登録のため、標準Par 72（OUT 36 / IN 36）をセットしました。下の各ホールParをタップして調整し「マイコースに保存」できます。`
      );
      closeCourseDropdown();
      saveState();
      renderSetupParGrid();
    }
  }

  function renderCourseDropdown(query) {
    const dropdown = document.getElementById('course-dropdown');
    if (!dropdown) return;

    const matches = window.GolfCourses.searchCourses(query, state.customCourses);
    state.acHighlightIdx = -1;

    if (matches.length === 0) {
      dropdown.innerHTML = `
        <div class="ac-empty">
          一致するコースが見つかりません。「Par自動セット」を押すと標準Par 72でセットされ、各ホールParを自由に調整できます。
        </div>
      `;
      dropdown.hidden = false;
      return;
    }

    dropdown.innerHTML = matches
      .map((c, idx) => {
        const outSum = c.out.reduce((a, b) => a + b, 0);
        const inSum = c.in.reduce((a, b) => a + b, 0);
        const total = outSum + inSum;
        return `
          <button type="button" class="ac-item" data-course-idx="${idx}" role="option">
            <div>
              <div class="ac-item-name">${escapeHtml(c.name)}</div>
              <div class="ac-item-meta">
                ${c.isCustom ? '<span class="ac-custom-pill">マイコース</span>' : ''}
                <span>${escapeHtml(c.prefecture || '')}</span>
                <span>OUT ${outSum} / IN ${inSum}</span>
              </div>
            </div>
            <span class="ac-par-tag">PAR ${total}</span>
          </button>
        `;
      })
      .join('');

    dropdown.querySelectorAll('.ac-item').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const idx = Number(btn.dataset.courseIdx);
        if (matches[idx]) {
          applyCourseSelection(matches[idx]);
        }
      });
    });

    dropdown.hidden = false;
  }

  function closeCourseDropdown() {
    const dropdown = document.getElementById('course-dropdown');
    if (dropdown) dropdown.hidden = true;
    state.acHighlightIdx = -1;
  }

  function renderSetupParGrid() {
    const pars = state.round.pars;
    const sum = window.GolfCourses.getParSummary(pars);

    document.getElementById('setup-out-par-sum').textContent = sum.outTotal;
    document.getElementById('setup-in-par-sum').textContent = sum.inTotal;
    document.getElementById('course-par-badge').textContent = `PAR ${sum.total}`;

    const outWrap = document.getElementById('setup-out-pars');
    const inWrap = document.getElementById('setup-in-pars');

    const renderHalf = (startIdx) => {
      let html = '';
      for (let i = 0; i < 9; i++) {
        const h = startIdx + i;
        const par = pars[h];
        html += `
          <button type="button" class="par-cell-btn" data-hole="${h}" data-par="${par}" title="${h + 1}番ホールのParを変更">
            <span class="par-cell-hole">${h + 1}H</span>
            <span class="par-cell-val">${par}</span>
          </button>
        `;
      }
      return html;
    };

    outWrap.innerHTML = renderHalf(0);
    inWrap.innerHTML = renderHalf(9);

    [outWrap, inWrap].forEach((container) => {
      container.querySelectorAll('.par-cell-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const h = Number(btn.dataset.hole);
          const nextPar = state.round.pars[h] === 3 ? 4 : state.round.pars[h] === 4 ? 5 : 3;
          state.round.pars[h] = nextPar;
          for (let p = 0; p < 4; p++) {
            const rec = state.round.scores[p][h];
            if (nextPar === 3) rec.fw = null;
            recalcAutoGir(rec, nextPar);
          }
          saveState();
          renderSetupParGrid();
        });
      });
    });
  }

  function renderSetupPlayers() {
    const list = document.getElementById('setup-players-list');
    if (!list) return;

    list.innerHTML = state.round.players
      .map((p, idx) => {
        return `
          <div class="player-setup-row ${p.active ? '' : 'is-disabled'}" data-player-row="${idx}">
            <input
              type="checkbox"
              class="player-active-toggle"
              data-player-toggle="${idx}"
              ${p.active ? 'checked' : ''}
              title="このプレーヤーをラウンドに含める"
              aria-label="プレーヤー${idx + 1}を有効にする"
            />
            <span class="player-avatar" style="background: ${p.color};">${idx + 1}</span>
            <input
              type="text"
              class="text-input player-name-input"
              data-player-name="${idx}"
              value="${escapeHtml(p.name)}"
              placeholder="プレーヤー ${idx + 1} の名前"
              maxlength="24"
            />
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-player-name]').forEach((input) => {
      input.addEventListener('input', () => {
        const idx = Number(input.dataset.playerName);
        state.round.players[idx].name = input.value;
        saveState();
      });
    });

    list.querySelectorAll('[data-player-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.playerToggle);
        const activeCount = state.round.players.filter((p) => p.active).length;
        if (!cb.checked && activeCount <= 1) {
          cb.checked = true;
          showToast('最低1名のプレーヤーが必要です');
          return;
        }
        state.round.players[idx].active = cb.checked;
        const row = list.querySelector(`[data-player-row="${idx}"]`);
        if (row) row.classList.toggle('is-disabled', !cb.checked);
        saveState();
      });
    });
  }

  function renderHistoryList() {
    state.history = window.GolfStorage.loadHistory();
    const list = document.getElementById('history-list');
    const badge = document.getElementById('history-count-badge');
    if (badge) badge.textContent = `${state.history.length}件`;
    if (!list) return;

    if (state.history.length === 0) {
      list.innerHTML = '<p class="empty-hint">保存されたラウンドはまだありません。スコアカード画面の「履歴に保存」から記録を残せます。</p>';
      return;
    }

    list.innerHTML = state.history
      .map((r) => {
        const parTotal = (r.pars || []).reduce((a, b) => a + b, 0);
        const activePlayers = (r.players || []).filter((p) => p.active);
        const pills = activePlayers
          .map((p) => {
            const recs = (r.scores && r.scores[p.id]) || [];
            const scored = recs.filter((x) => x && x.score !== null);
            const sum = scored.reduce((acc, x) => acc + x.score, 0);
            const label = scored.length > 0 ? `${sum} (${scored.length}H)` : '—';
            return `<span class="history-player-pill">${escapeHtml(p.name || 'プレーヤー')}: ${label}</span>`;
          })
          .join('');

        return `
          <div class="history-item">
            <div>
              <div class="history-title">${escapeHtml(r.courseName || '名称未設定コース')}</div>
              <div class="history-meta">${escapeHtml(r.date || '')} ・ Par ${parTotal} ・ ${r.startSide || 'OUT'}スタート</div>
              <div class="history-scores">${pills}</div>
            </div>
            <div class="history-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-load-history="${escapeHtml(r.id)}">開く</button>
              <button type="button" class="btn-danger-ghost" data-del-history="${escapeHtml(r.id)}">削除</button>
            </div>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-load-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.loadHistory;
        const found = state.history.find((r) => r.id === id);
        if (!found) return;
        state.round = JSON.parse(JSON.stringify(found));
        saveState();
        showToast(`「${state.round.courseName || 'ラウンド'}」を読み込みました`);
        switchView('scorecard');
      });
    });

    list.querySelectorAll('[data-del-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delHistory;
        window.GolfStorage.deleteHistoryRound(id);
        renderHistoryList();
        showToast('履歴を削除しました');
      });
    });
  }

  function renderSetupView() {
    const courseInput = document.getElementById('course-name-input');
    if (courseInput) courseInput.value = state.round.courseName || '';

    const dateInput = document.getElementById('round-date-input');
    if (dateInput) dateInput.value = state.round.date || todayIso();

    document.querySelectorAll('[data-start-side]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.startSide === state.round.startSide);
    });

    renderSetupParGrid();
    renderSetupPlayers();
    renderHistoryList();
  }

  // ==================== VIEW 2: HOLE SCORING ====================
  function renderHoleRibbon() {
    const h = state.currentHole;
    const isIn = h >= 9;

    document.getElementById('tab-half-out').classList.toggle('is-active', !isIn);
    document.getElementById('tab-half-in').classList.toggle('is-active', isIn);
    document.getElementById('scoring-course-name').textContent =
      state.round.courseName.trim() || 'コース名未設定';

    const strip = document.getElementById('hole-strip');
    const startIdx = isIn ? 9 : 0;
    const activePlayers = getActivePlayers();

    let html = '';
    for (let i = 0; i < 9; i++) {
      const holeIdx = startIdx + i;
      const par = state.round.pars[holeIdx];
      const scoredCount = activePlayers.filter(
        (p) => state.round.scores[p.id][holeIdx].score !== null
      ).length;
      const statusCls =
        scoredCount === activePlayers.length
          ? 'is-complete'
          : scoredCount > 0
          ? 'is-partial'
          : '';
      html += `
        <button
          type="button"
          class="hole-pill-btn ${holeIdx === h ? 'is-active' : ''} ${statusCls}"
          data-jump-hole="${holeIdx}"
          role="tab"
          aria-selected="${holeIdx === h}"
        >
          <span class="hole-pill-num">${holeIdx + 1}</span>
          <span class="hole-pill-par">P${par}</span>
          <span class="hole-pill-dot"></span>
        </button>
      `;
    }
    strip.innerHTML = html;

    strip.querySelectorAll('[data-jump-hole]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentHole = Number(btn.dataset.jumpHole);
        renderScoringView();
      });
    });
  }

  function renderHoleBanner() {
    const h = state.currentHole;
    const par = state.round.pars[h];
    const isIn = h >= 9;

    const pill = document.getElementById('banner-half-pill');
    pill.textContent = isIn ? 'IN' : 'OUT';
    pill.classList.toggle('is-in', isIn);

    document.getElementById('banner-hole-num').textContent = String(h + 1);
    document.getElementById('btn-banner-par').textContent = String(par);

    const completed = getCompletedHolesCount();
    document.getElementById('hole-progress-text').textContent = `完了 ${completed} / 18H`;

    // Footer buttons
    const seq = getHoleSequence();
    const pos = seq.indexOf(h);
    const prevBtn = document.getElementById('btn-prev-hole');
    const nextBtn = document.getElementById('btn-next-hole');
    const indicator = document.getElementById('footer-hole-indicator');

    indicator.textContent = `${pos + 1} / 18 ホール目（${h + 1}H）`;
    prevBtn.disabled = pos <= 0;
    prevBtn.style.opacity = pos <= 0 ? '0.45' : '1';
    nextBtn.textContent = pos === seq.length - 1 ? 'スコアカードを見る →' : '次のホール →';
  }

  function renderScoringPlayers() {
    const h = state.currentHole;
    const par = state.round.pars[h];
    const activePlayers = getActivePlayers();
    const grid = document.getElementById('scoring-players-grid');

    // Quick score buttons tailored to Par: [par-1, par, par+1, par+2]
    const quickScores = [Math.max(1, par - 1), par, par + 1, par + 2];

    grid.innerHTML = activePlayers
      .map((p) => {
        const rec = state.round.scores[p.id][h];
        const stats = computePlayerStats(p.id);
        const scoreMeta = getScoreMeta(rec.score, par);
        const runningText =
          stats.totalScore !== null
            ? `累計 ${stats.totalScore}（${formatToPar(stats.toPar)}）`
            : '累計 —';
        const memoKey = `${p.id}-${h}`;
        const memoOpen = Boolean(state.openMemos[memoKey] || (rec.memo && rec.memo.length > 0));

        // FW Keep section
        let fwHtml = '';
        if (par <= 3) {
          fwHtml = `<div class="fw-na-box">Par 3（FWキープ対象外）</div>`;
        } else {
          fwHtml = `
            <div class="fw-buttons">
              <button type="button" class="stat-btn ${rec.fw === 'keep' ? 'is-ok' : ''}" data-act="fw" data-pid="${p.id}" data-val="keep">○ キープ</button>
              <button type="button" class="stat-btn ${rec.fw === 'left' ? 'is-side' : ''}" data-act="fw" data-pid="${p.id}" data-val="left">← 左</button>
              <button type="button" class="stat-btn ${rec.fw === 'right' ? 'is-side' : ''}" data-act="fw" data-pid="${p.id}" data-val="right">→ 右</button>
              <button type="button" class="stat-btn ${rec.fw === 'miss' ? 'is-miss' : ''}" data-act="fw" data-pid="${p.id}" data-val="miss">× 他</button>
            </div>
          `;
        }

        // GIR Auto / Manual badge
        let girBadge = '';
        if (rec.gir !== null) {
          girBadge = rec.girManual
            ? '<span class="auto-pill is-manual">手動</span>'
            : '<span class="auto-pill">自動判定</span>';
        }

        const displayName = (p.name || '').trim() || `プレーヤー ${p.id + 1}`;

        return `
          <article class="player-score-card" style="--player-color: ${p.color};">
            <div class="psc-header">
              <div class="psc-identity">
                <span class="player-avatar" style="background: ${p.color};">${p.id + 1}</span>
                <div style="min-width:0;">
                  <div class="psc-name">${escapeHtml(displayName)}</div>
                  <div class="psc-running-total">${runningText}</div>
                </div>
              </div>
              <span class="psc-hole-badge ${scoreMeta.cls}">
                ${rec.score !== null ? `${scoreMeta.symbol} ${scoreMeta.label}` : '未入力'}
              </span>
            </div>

            <!-- Score & Putts -->
            <div class="psc-counters-row">
              <div class="counter-box">
                <div class="counter-label">
                  <span>スコア（打数）</span>
                  <span>Par ${par}</span>
                </div>
                <div class="stepper">
                  <button type="button" class="step-btn" data-act="score-dec" data-pid="${p.id}" aria-label="スコアを1減らす">−</button>
                  <span class="step-value ${rec.score === null ? 'is-empty' : ''}">${rec.score !== null ? rec.score : '—'}</span>
                  <button type="button" class="step-btn" data-act="score-inc" data-pid="${p.id}" aria-label="スコアを1増やす">＋</button>
                </div>
                <div class="quick-chips">
                  ${quickScores
                    .map(
                      (val) => `
                        <button type="button" class="quick-chip ${rec.score === val ? 'is-selected' : ''}" data-act="score-set" data-pid="${p.id}" data-val="${val}">
                          ${val}
                        </button>
                      `
                    )
                    .join('')}
                </div>
              </div>

              <div class="counter-box">
                <div class="counter-label">
                  <span>パット数</span>
                  <span>PUTT</span>
                </div>
                <div class="stepper">
                  <button type="button" class="step-btn" data-act="putt-dec" data-pid="${p.id}" aria-label="パット数を1減らす">−</button>
                  <span class="step-value ${rec.putts === null ? 'is-empty' : ''}">${rec.putts !== null ? rec.putts : '—'}</span>
                  <button type="button" class="step-btn" data-act="putt-inc" data-pid="${p.id}" aria-label="パット数を1増やす">＋</button>
                </div>
                <div class="quick-chips">
                  ${[1, 2, 3]
                    .map(
                      (val) => `
                        <button type="button" class="quick-chip ${rec.putts === val ? 'is-selected' : ''}" data-act="putt-set" data-pid="${p.id}" data-val="${val}">
                          ${val}
                        </button>
                      `
                    )
                    .join('')}
                </div>
              </div>
            </div>

            <!-- Fairway Keep & Par-On (GIR) -->
            <div class="psc-toggles-grid">
              <div class="toggle-group-box">
                <div class="toggle-group-label">
                  <span>フェアウェイキープ</span>
                </div>
                ${fwHtml}
              </div>

              <div class="toggle-group-box">
                <div class="toggle-group-label">
                  <span>パーオン（GIR）</span>
                  ${girBadge}
                </div>
                <div class="gir-buttons">
                  <button type="button" class="stat-btn ${rec.gir === true ? 'is-ok' : ''}" data-act="gir" data-pid="${p.id}" data-val="true">○ ON</button>
                  <button type="button" class="stat-btn ${rec.gir === false ? 'is-miss' : ''}" data-act="gir" data-pid="${p.id}" data-val="false">× せず</button>
                </div>
              </div>
            </div>

            <!-- Extras: OB, Bunker, Penalty, Memo -->
            <div class="psc-extras-row">
              <button type="button" class="extra-pill-btn ${rec.ob > 0 ? 'is-warn' : ''}" data-act="ob" data-pid="${p.id}" title="タップでOB回数を切り替え">
                OB ${rec.ob > 0 ? rec.ob : '0'}
              </button>
              <button type="button" class="extra-pill-btn ${rec.bunker ? 'is-sand' : ''}" data-act="bunker" data-pid="${p.id}" title="バンカーに入ったらON">
                バンカー ${rec.bunker ? '○' : '—'}
              </button>
              <button type="button" class="extra-pill-btn ${rec.penalty > 0 ? 'is-warn' : ''}" data-act="penalty" data-pid="${p.id}" title="池ポチャ・ペナルティ回数">
                罰打 ${rec.penalty > 0 ? rec.penalty : '0'}
              </button>
              <button type="button" class="extra-pill-btn ${memoOpen ? 'is-memo-active' : ''}" data-act="toggle-memo" data-pid="${p.id}">
                ✎ メモ
              </button>
              ${
                memoOpen
                  ? `
                    <div class="memo-input-wrap">
                      <input
                        type="text"
                        class="memo-input"
                        data-memo-pid="${p.id}"
                        value="${escapeHtml(rec.memo || '')}"
                        placeholder="例：ドライバー完璧、グリーン奥にこぼれた..."
                        maxlength="80"
                      />
                    </div>
                  `
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');

    // Wire events
    grid.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleScoringAction(btn.dataset.act, Number(btn.dataset.pid), btn.dataset.val);
      });
    });

    grid.querySelectorAll('[data-memo-pid]').forEach((input) => {
      input.addEventListener('input', () => {
        const pid = Number(input.dataset.memoPid);
        state.round.scores[pid][state.currentHole].memo = input.value;
        saveState();
      });
    });
  }

  function handleScoringAction(act, pid, rawVal) {
    const h = state.currentHole;
    const par = state.round.pars[h];
    const rec = state.round.scores[pid][h];

    switch (act) {
      case 'score-inc':
        rec.score = rec.score === null ? par : Math.min(20, rec.score + 1);
        if (rec.putts === null) rec.putts = 2;
        if (rec.putts > rec.score) rec.putts = rec.score;
        recalcAutoGir(rec, par);
        break;
      case 'score-dec':
        rec.score = rec.score === null ? Math.max(1, par - 1) : Math.max(1, rec.score - 1);
        if (rec.putts === null) rec.putts = Math.min(2, rec.score);
        if (rec.putts > rec.score) rec.putts = rec.score;
        recalcAutoGir(rec, par);
        break;
      case 'score-set': {
        const val = Number(rawVal);
        rec.score = val;
        if (rec.putts === null) rec.putts = Math.min(2, val);
        if (rec.putts > rec.score) rec.putts = rec.score;
        recalcAutoGir(rec, par);
        break;
      }
      case 'putt-inc':
        rec.putts = rec.putts === null ? 2 : Math.min(12, rec.putts + 1);
        if (rec.score !== null && rec.putts > rec.score) rec.score = rec.putts;
        recalcAutoGir(rec, par);
        break;
      case 'putt-dec':
        rec.putts = rec.putts === null ? 1 : Math.max(0, rec.putts - 1);
        recalcAutoGir(rec, par);
        break;
      case 'putt-set': {
        const val = Number(rawVal);
        rec.putts = val;
        if (rec.score !== null && rec.putts > rec.score) rec.score = rec.putts;
        recalcAutoGir(rec, par);
        break;
      }
      case 'fw':
        rec.fw = rec.fw === rawVal ? null : rawVal;
        break;
      case 'gir': {
        const target = rawVal === 'true';
        if (rec.gir === target && rec.girManual) {
          // もう一度タップすると自動判定へ戻す
          rec.girManual = false;
          recalcAutoGir(rec, par);
        } else {
          rec.gir = target;
          rec.girManual = true;
        }
        break;
      }
      case 'ob':
        rec.ob = (rec.ob + 1) % 5;
        break;
      case 'bunker':
        rec.bunker = !rec.bunker;
        break;
      case 'penalty':
        rec.penalty = (rec.penalty + 1) % 5;
        break;
      case 'toggle-memo': {
        const key = `${pid}-${h}`;
        state.openMemos[key] = !state.openMemos[key];
        renderScoringPlayers();
        return;
      }
    }

    saveState();
    renderHoleRibbon();
    renderHoleBanner();
    renderScoringPlayers();
  }

  function renderScoringView() {
    renderHoleRibbon();
    renderHoleBanner();
    renderScoringPlayers();
  }

  // ==================== VIEW 3: SCORECARD & ANALYTICS ====================
  function renderScorecardView() {
    const parInfo = window.GolfCourses.getParSummary(state.round.pars);
    const courseTitle = state.round.courseName.trim() || 'スコアカード';
    document.getElementById('scorecard-heading').textContent = courseTitle;
    document.getElementById('sc-meta-line').textContent =
      `${state.round.date || ''} ・ Par ${parInfo.total}（OUT ${parInfo.outTotal} / IN ${parInfo.inTotal}） ・ ${state.round.startSide}スタート`;

    renderPlayerStatsCards();
    renderScorecardTable('OUT');
    renderScorecardTable('IN');
  }

  function renderPlayerStatsCards() {
    const container = document.getElementById('player-stats-grid');
    const activePlayers = getActivePlayers();

    const items = activePlayers.map((p) => ({
      player: p,
      stats: computePlayerStats(p.id)
    }));

    // Compute ranks based on toPar (or totalScore)
    const ranked = [...items]
      .filter((x) => x.stats.totalScore !== null)
      .sort((a, b) => a.stats.toPar - b.stats.toPar || a.stats.totalScore - b.stats.totalScore);

    const rankMap = {};
    ranked.forEach((item, idx) => {
      if (idx > 0 && ranked[idx - 1].stats.toPar === item.stats.toPar) {
        rankMap[item.player.id] = rankMap[ranked[idx - 1].player.id];
      } else {
        rankMap[item.player.id] = idx + 1;
      }
    });

    const displayList =
      state.sortMode === 'rank'
        ? [...items].sort((a, b) => {
            const ra = rankMap[a.player.id] || 99;
            const rb = rankMap[b.player.id] || 99;
            return ra - rb || a.player.id - b.player.id;
          })
        : items;

    container.innerHTML = displayList
      .map(({ player, stats }) => {
        const rank = rankMap[player.id];
        const name = (player.name || '').trim() || `プレーヤー ${player.id + 1}`;
        const toParCls =
          stats.toPar !== null && stats.toPar < 0
            ? 'is-under'
            : stats.toPar === 0
            ? 'is-even'
            : '';

        const fwText =
          stats.fwOpportunities > 0
            ? `${stats.fwKeep}/${stats.fwOpportunities} (${stats.fwRate}%)`
            : '—';
        const girText =
          stats.girOpportunities > 0
            ? `${stats.girHit}/${stats.girOpportunities} (${stats.girRate}%)`
            : '—';

        return `
          <div class="stat-card" style="--player-color: ${player.color};">
            <div class="stat-card-top">
              <div class="stat-card-name-wrap">
                <span class="sc-color-dot" style="background: ${player.color};"></span>
                <span class="stat-card-name">${escapeHtml(name)}</span>
              </div>
              <span class="stat-rank-badge ${rank === 1 ? 'is-first' : ''}">
                ${rank ? `${rank}位` : '未入力'}
              </span>
            </div>

            <div class="stat-big-score">
              <span class="stat-gross">${stats.totalScore !== null ? stats.totalScore : '—'}</span>
              <span class="stat-topar ${toParCls}">${formatToPar(stats.toPar)}</span>
            </div>

            <div class="stat-splits">
              <div class="stat-mini">
                <span class="stat-mini-label">OUT</span>
                <span class="stat-mini-val">${stats.outScore !== null ? stats.outScore : '—'}</span>
              </div>
              <div class="stat-mini">
                <span class="stat-mini-label">IN</span>
                <span class="stat-mini-val">${stats.inScore !== null ? stats.inScore : '—'}</span>
              </div>
              <div class="stat-mini">
                <span class="stat-mini-label">パット</span>
                <span class="stat-mini-val">${stats.totalPutts !== null ? stats.totalPutts : '—'}</span>
              </div>
            </div>

            <div class="stat-bars">
              <div class="stat-bar-row">
                <div class="stat-bar-head">
                  <span>FWキープ率</span>
                  <span>${fwText}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width: ${stats.fwRate || 0}%;"></div>
                </div>
              </div>

              <div class="stat-bar-row">
                <div class="stat-bar-head">
                  <span>パーオン率</span>
                  <span>${girText}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill is-gir" style="width: ${stats.girRate || 0}%;"></div>
                </div>
              </div>
            </div>

            <div class="stat-foot-pills">
              <span>平均パット: ${stats.avgPutts || '—'}</span>
              <span>・バーディ+: ${stats.birdieOrBetter}</span>
              <span>・パー: ${stats.parsCount}</span>
              <span>・OB: ${stats.obTotal}</span>
              <span>・バンカー: ${stats.bunkerTotal}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderScorecardTable(half) {
    const isIn = half === 'IN';
    const wrap = document.getElementById(isIn ? 'scorecard-in-wrap' : 'scorecard-out-wrap');
    const startIdx = isIn ? 9 : 0;
    const pars = state.round.pars;
    const halfParSum = pars.slice(startIdx, startIdx + 9).reduce((a, b) => a + b, 0);
    const totalParSum = pars.reduce((a, b) => a + b, 0);
    const activePlayers = getActivePlayers();

    let holeHeaders = '';
    let parCells = '';
    for (let i = 0; i < 9; i++) {
      const h = startIdx + i;
      holeHeaders += `<th><button type="button" class="sc-hole-link" data-edit-hole="${h}" title="${h + 1}番ホールを編集">${h + 1}H</button></th>`;
      parCells += `<td>${pars[h]}</td>`;
    }

    const playerRows = activePlayers
      .map((p) => {
        const stats = computePlayerStats(p.id);
        const name = (p.name || '').trim() || `プレーヤー ${p.id + 1}`;
        let cells = '';

        for (let i = 0; i < 9; i++) {
          const h = startIdx + i;
          const par = pars[h];
          const rec = state.round.scores[p.id][h];
          const meta = getScoreMeta(rec.score, par);

          let scoreHtml =
            rec.score !== null
              ? `<span class="sc-cell-score ${meta.cls}">${meta.symbol !== '−' && meta.diff <= 2 ? meta.symbol : ''}${rec.score}</span>`
              : `<span style="color:#b0b8b3;">—</span>`;

          let puttHtml = '';
          if (state.showPutts && rec.putts !== null) {
            puttHtml = `<span class="sc-putt-sub">(${rec.putts}P)</span>`;
          }

          let badges = [];
          if (state.showFwGir) {
            if (par >= 4 && rec.fw) {
              if (rec.fw === 'keep') badges.push('<span class="sc-mini-tag fw-ok">FW○</span>');
              else if (rec.fw === 'left') badges.push('<span class="sc-mini-tag fw-side">←</span>');
              else if (rec.fw === 'right') badges.push('<span class="sc-mini-tag fw-side">→</span>');
              else badges.push('<span class="sc-mini-tag fw-miss">FW×</span>');
            }
            if (rec.gir === true) {
              badges.push('<span class="sc-mini-tag gir-ok">ON</span>');
            } else if (rec.gir === false) {
              badges.push('<span class="sc-mini-tag gir-no">×</span>');
            }
          }
          if (state.showPenalties) {
            if (rec.ob > 0) badges.push(`<span class="sc-mini-tag pen-ob">OB${rec.ob}</span>`);
            if (rec.bunker) badges.push('<span class="sc-mini-tag pen-bk">BK</span>');
            if (rec.penalty > 0) badges.push(`<span class="sc-mini-tag pen-ob">罰${rec.penalty}</span>`);
          }

          const badgeHtml =
            badges.length > 0 ? `<div class="sc-badges-sub">${badges.join('')}</div>` : '';

          cells += `<td>${scoreHtml}${puttHtml}${badgeHtml}</td>`;
        }

        const halfScore = isIn ? stats.inScore : stats.outScore;
        const halfPutts = isIn ? stats.inPutts : stats.outPutts;
        const halfSub =
          state.showPutts && halfPutts !== null
            ? `<span class="sc-putt-sub">(${halfPutts}P)</span>`
            : '';

        const grandCell = isIn
          ? `<td class="sc-grand-col">
               <div>${stats.totalScore !== null ? stats.totalScore : '—'}</div>
               ${
                 stats.toPar !== null
                   ? `<span class="sc-putt-sub">${formatToPar(stats.toPar)}${
                       state.showPutts && stats.totalPutts !== null ? ` / ${stats.totalPutts}P` : ''
                     }</span>`
                   : ''
               }
             </td>`
          : '';

        return `
          <tr>
            <td class="sc-label-cell">
              <div class="sc-player-label">
                <span class="sc-color-dot" style="background: ${p.color};"></span>
                <span>${escapeHtml(name)}</span>
              </div>
            </td>
            ${cells}
            <td class="sc-total-col">
              <div>${halfScore !== null ? halfScore : '—'}</div>
              ${halfSub}
            </td>
            ${grandCell}
          </tr>
        `;
      })
      .join('');

    wrap.innerHTML = `
      <table class="sc-table">
        <thead>
          <tr class="sc-row-hole ${isIn ? 'is-in' : ''}">
            <th class="sc-label-cell">${half}</th>
            ${holeHeaders}
            <th>${half}計</th>
            ${isIn ? '<th>TOTAL</th>' : ''}
          </tr>
        </thead>
        <tbody>
          <tr class="sc-row-par">
            <td class="sc-label-cell">PAR</td>
            ${parCells}
            <td>${halfParSum}</td>
            ${isIn ? `<td>${totalParSum}</td>` : ''}
          </tr>
          ${playerRows}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-edit-hole]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentHole = Number(btn.dataset.editHole);
        switchView('scoring');
      });
    });
  }

  // ==================== Export & Copy ====================
  function copyTextSummary() {
    const parInfo = window.GolfCourses.getParSummary(state.round.pars);
    const activePlayers = getActivePlayers();
    const lines = [
      `⛳ ${state.round.courseName || 'ゴルフラウンド'}`,
      `日付: ${state.round.date} / Par ${parInfo.total} (OUT ${parInfo.outTotal} / IN ${parInfo.inTotal})`,
      '--------------------'
    ];

    activePlayers.forEach((p) => {
      const s = computePlayerStats(p.id);
      const name = (p.name || '').trim() || `プレーヤー ${p.id + 1}`;
      const scoreStr =
        s.totalScore !== null
          ? `${s.totalScore} (${formatToPar(s.toPar)}) [OUT ${s.outScore ?? '-'} / IN ${s.inScore ?? '-'}]`
          : '未入力';
      const puttStr = s.totalPutts !== null ? `パット:${s.totalPutts}` : 'パット:-';
      const fwStr = s.fwRate !== null ? `FW:${s.fwKeep}/${s.fwOpportunities}(${s.fwRate}%)` : 'FW:-';
      const girStr = s.girRate !== null ? `パーオン:${s.girHit}/${s.girOpportunities}(${s.girRate}%)` : 'パーオン:-';
      lines.push(`${name}: ${scoreStr}`);
      lines.push(`  ${puttStr} / ${fwStr} / ${girStr} / OB:${s.obTotal}`);
    });

    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast('スコア結果をクリップボードにコピーしました'))
        .catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('スコア結果をコピーしました');
  }

  function exportCsv() {
    const activePlayers = getActivePlayers();
    const rows = [];
    rows.push(['コース名', state.round.courseName || '未設定', '日付', state.round.date || '']);
    rows.push([]);
    rows.push([
      'プレーヤー',
      'ホール',
      '区分',
      'Par',
      'スコア',
      '対Par',
      'パット',
      'FWキープ',
      'パーオン',
      'OB',
      'バンカー',
      '罰打',
      'メモ'
    ]);

    const fwLabel = { keep: 'キープ', left: '左', right: '右', miss: 'ミス' };

    activePlayers.forEach((p) => {
      const name = (p.name || '').trim() || `プレーヤー ${p.id + 1}`;
      for (let h = 0; h < 18; h++) {
        const par = state.round.pars[h];
        const r = state.round.scores[p.id][h];
        rows.push([
          name,
          h + 1,
          h < 9 ? 'OUT' : 'IN',
          par,
          r.score ?? '',
          r.score !== null ? r.score - par : '',
          r.putts ?? '',
          par <= 3 ? '対象外' : r.fw ? fwLabel[r.fw] : '',
          r.gir === true ? '○' : r.gir === false ? '×' : '',
          r.ob || 0,
          r.bunker ? '○' : '',
          r.penalty || 0,
          r.memo || ''
        ]);
      }
    });

    const csv = rows
      .map((cols) =>
        cols
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\r\n');

    // UTF-8 BOM for Japanese Excel
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (state.round.courseName || 'golf-score').replace(/[\\/:*?"<>|]/g, '_');
    a.download = `${state.round.date || 'round'}_${safeName}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('CSVファイルをダウンロードしました');
  }

  // ==================== Event Binding & Init ====================
  function bindEvents() {
    // Top nav tabs
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    const brandHome = document.getElementById('brand-home');
    brandHome.addEventListener('click', () => switchView('setup'));
    brandHome.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') switchView('setup');
    });

    // Course input & autocomplete
    const courseInput = document.getElementById('course-name-input');
    courseInput.addEventListener('focus', () => {
      renderCourseDropdown(courseInput.value);
    });

    courseInput.addEventListener('input', () => {
      state.round.courseName = courseInput.value;
      saveState();
      renderCourseDropdown(courseInput.value);
    });

    courseInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        autoSetCourseFromInput();
      } else if (e.key === 'Escape') {
        closeCourseDropdown();
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.autocomplete-wrap')) {
        closeCourseDropdown();
      }
    });

    document.getElementById('btn-clear-course').addEventListener('click', () => {
      courseInput.value = '';
      state.round.courseName = '';
      state.round.courseId = null;
      document.getElementById('course-status-banner').hidden = true;
      saveState();
      courseInput.focus();
      renderCourseDropdown('');
    });

    document.getElementById('btn-auto-set-course').addEventListener('click', autoSetCourseFromInput);

    // Preset buttons
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = Number(btn.dataset.preset);
        const preset = window.GolfCourses.PAR_PRESETS[key];
        if (!preset) return;
        state.round.pars = [...preset.out, ...preset.in];
        for (let p = 0; p < 4; p++) {
          for (let h = 0; h < 18; h++) {
            const rec = state.round.scores[p][h];
            if (state.round.pars[h] === 3) rec.fw = null;
            recalcAutoGir(rec, state.round.pars[h]);
          }
        }
        showCourseBanner('info', `${preset.label} をセットしました。各ホールをタップして微調整できます。`);
        saveState();
        renderSetupParGrid();
      });
    });

    // Save custom course
    document.getElementById('btn-save-custom-course').addEventListener('click', () => {
      const name = (courseInput.value || '').trim();
      if (!name) {
        showToast('先にコース名を入力してください');
        courseInput.focus();
        return;
      }
      window.GolfStorage.saveCustomCourse({
        name,
        prefecture: 'マイコース',
        out: state.round.pars.slice(0, 9),
        in: state.round.pars.slice(9, 18)
      });
      state.customCourses = window.GolfStorage.loadCustomCourses();
      state.round.courseName = name;
      saveState();
      showCourseBanner('success', `★ 「${name}」をマイコースに保存しました。次回から名前入力で自動セットできます。`);
      showToast('マイコースに保存しました');
    });

    // Date & Start side
    document.getElementById('round-date-input').addEventListener('change', (e) => {
      state.round.date = e.target.value;
      saveState();
    });

    document.querySelectorAll('[data-start-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.round.startSide = btn.dataset.startSide;
        document.querySelectorAll('[data-start-side]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.startSide === state.round.startSide);
        });
        saveState();
      });
    });

    // Start round CTAs
    const startRound = () => {
      if (!state.round.courseName.trim()) {
        state.round.courseName = 'マイラウンド';
      }
      // If no scores yet, jump to first hole of chosen start side
      if (getCompletedHolesCount() === 0) {
        state.currentHole = state.round.startSide === 'IN' ? 9 : 0;
      }
      saveState();
      switchView('scoring');
    };

    document.getElementById('btn-start-round').addEventListener('click', startRound);
    document.getElementById('btn-start-round-top').addEventListener('click', startRound);

    // Inline 2-click reset scores
    const resetBtn = document.getElementById('btn-reset-scores');
    resetBtn.addEventListener('click', () => {
      if (!state.resetConfirmPending) {
        state.resetConfirmPending = true;
        resetBtn.textContent = '⚠ 本当に全ホールのスコアをリセットしますか？（もう一度押す）';
        resetBtn.style.color = '#b53835';
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          state.resetConfirmPending = false;
          resetBtn.textContent = '現在のスコアをリセットして新規開始';
          resetBtn.style.color = '';
        }, 4000);
        return;
      }
      clearTimeout(resetConfirmTimer);
      state.resetConfirmPending = false;
      resetBtn.textContent = '現在のスコアをリセットして新規開始';
      resetBtn.style.color = '';

      state.round.id = 'round-' + Date.now();
      state.round.scores = [0, 1, 2, 3].map(() =>
        Array.from({ length: 18 }, () => createEmptyHoleRecord())
      );
      state.currentHole = state.round.startSide === 'IN' ? 9 : 0;
      state.openMemos = {};
      saveState();
      showToast('スコアをリセットしました');
    });

    // Scoring view controls
    document.getElementById('tab-half-out').addEventListener('click', () => {
      if (state.currentHole >= 9) {
        state.currentHole = 0;
        renderScoringView();
      }
    });

    document.getElementById('tab-half-in').addEventListener('click', () => {
      if (state.currentHole < 9) {
        state.currentHole = 9;
        renderScoringView();
      }
    });

    document.getElementById('btn-banner-par').addEventListener('click', () => {
      const h = state.currentHole;
      const next = state.round.pars[h] === 3 ? 4 : state.round.pars[h] === 4 ? 5 : 3;
      state.round.pars[h] = next;
      for (let p = 0; p < 4; p++) {
        const rec = state.round.scores[p][h];
        if (next === 3) rec.fw = null;
        recalcAutoGir(rec, next);
      }
      saveState();
      renderScoringView();
      showToast(`${h + 1}番ホールを Par ${next} に変更しました`);
    });

    document.getElementById('btn-fill-par-all').addEventListener('click', () => {
      const h = state.currentHole;
      const par = state.round.pars[h];
      const activePlayers = getActivePlayers();
      let filled = 0;
      activePlayers.forEach((p) => {
        const rec = state.round.scores[p.id][h];
        if (rec.score === null) {
          rec.score = par;
          rec.putts = 2;
          recalcAutoGir(rec, par);
          filled++;
        }
      });
      saveState();
      renderScoringView();
      showToast(filled > 0 ? `未入力の${filled}名にパー・2パットを仮入力しました` : '全員すでに入力済みです');
    });

    document.getElementById('btn-prev-hole').addEventListener('click', () => {
      const seq = getHoleSequence();
      const pos = seq.indexOf(state.currentHole);
      if (pos > 0) {
        state.currentHole = seq[pos - 1];
        renderScoringView();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    document.getElementById('btn-next-hole').addEventListener('click', () => {
      const seq = getHoleSequence();
      const pos = seq.indexOf(state.currentHole);
      if (pos < seq.length - 1) {
        state.currentHole = seq[pos + 1];
        renderScoringView();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        switchView('scorecard');
      }
    });

    document.getElementById('btn-jump-scorecard').addEventListener('click', () => {
      switchView('scorecard');
    });

    // Scorecard view controls
    document.getElementById('btn-sort-order').addEventListener('click', () => {
      state.sortMode = 'order';
      document.getElementById('btn-sort-order').classList.add('is-active');
      document.getElementById('btn-sort-rank').classList.remove('is-active');
      renderPlayerStatsCards();
    });

    document.getElementById('btn-sort-rank').addEventListener('click', () => {
      state.sortMode = 'rank';
      document.getElementById('btn-sort-rank').classList.add('is-active');
      document.getElementById('btn-sort-order').classList.remove('is-active');
      renderPlayerStatsCards();
    });

    document.getElementById('toggle-show-putts').addEventListener('change', (e) => {
      state.showPutts = e.target.checked;
      renderScorecardTable('OUT');
      renderScorecardTable('IN');
    });

    document.getElementById('toggle-show-fw-gir').addEventListener('change', (e) => {
      state.showFwGir = e.target.checked;
      renderScorecardTable('OUT');
      renderScorecardTable('IN');
    });

    document.getElementById('toggle-show-penalties').addEventListener('change', (e) => {
      state.showPenalties = e.target.checked;
      renderScorecardTable('OUT');
      renderScorecardTable('IN');
    });

    document.getElementById('btn-save-history').addEventListener('click', () => {
      window.GolfStorage.saveRoundToHistory(state.round);
      showToast('ラウンド履歴に保存しました');
    });

    document.getElementById('btn-copy-summary').addEventListener('click', copyTextSummary);
    document.getElementById('btn-export-csv').addEventListener('click', exportCsv);
    document.getElementById('btn-print-card').addEventListener('click', () => window.print());
  }

  function initPwa() {
    // Offline / Online indicator
    const offlineBadge = document.getElementById('offline-badge');
    const syncOnlineStatus = () => {
      if (!offlineBadge) return;
      offlineBadge.hidden = navigator.onLine !== false;
    };
    window.addEventListener('online', () => {
      syncOnlineStatus();
      showToast('オンラインに復帰しました');
    });
    window.addEventListener('offline', () => {
      syncOnlineStatus();
      showToast('オフラインモードで動作中（端末に自動保存されます）');
    });
    syncOnlineStatus();

    // Service Worker registration (HTTPS or localhost only)
    const isSecure =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if ('serviceWorker' in navigator && isSecure) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('ServiceWorker registration failed:', err);
      });
    }

    // Install prompt banner for Android / Pixel Chrome
    const banner = document.getElementById('pwa-install-banner');
    const installBtn = document.getElementById('btn-pwa-install');
    const dismissBtn = document.getElementById('btn-pwa-dismiss');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (banner) banner.hidden = false;
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (banner) banner.hidden = true;
        if (choice && choice.outcome === 'accepted') {
          showToast('アプリをインストールしました！');
        }
      });
    }

    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        if (banner) banner.hidden = true;
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (banner) banner.hidden = true;
      showToast('ホーム画面にアプリを追加しました');
    });
  }

  function init() {
    state.customCourses = window.GolfStorage.loadCustomCourses();
    const saved = window.GolfStorage.loadActiveRound();
    if (saved && Array.isArray(saved.pars) && saved.pars.length === 18 && Array.isArray(saved.players)) {
      state.round = saved;
    } else {
      state.round = createDefaultRound();
    }

    bindEvents();
    initPwa();
    updateHeaderSummary();
    renderSetupView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
