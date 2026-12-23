import { escapeHtml, getTodayKey, showToast } from '../../utils/dom.js';
import { speakText } from '../../services/speech.js';
import { parseRawTextToLessons } from '../../utils/chunkSplitter.js';

const CUSTOM_CHUNKS_KEY = 'zk_prep_v1::custom_chunk_lessons';

const ROLE_STYLES = {
  S: { label: '主语', bg: 'rgba(2, 132, 199, 0.14)', border: '#0284C7', text: '#0369A1', darkText: '#38BDF8' },
  V: { label: '谓语', bg: 'rgba(225, 29, 72, 0.14)', border: '#E11D48', text: '#BE123C', darkText: '#FB7185' },
  O: { label: '宾语/表语', bg: 'rgba(217, 119, 6, 0.14)', border: '#D97706', text: '#B45309', darkText: '#FBBF24' },
  M: { label: '状语', bg: 'rgba(5, 150, 105, 0.14)', border: '#059669', text: '#047857', darkText: '#34D399' },
  C: { label: '连词/衔接', bg: 'rgba(124, 58, 237, 0.14)', border: '#7C3AED', text: '#6D28D9', darkText: '#A78BFA' },
};

function getRoleStyle(role) {
  return ROLE_STYLES[role] || ROLE_STYLES.O;
}

function loadCustomLessons() {
  try {
    const raw = localStorage.getItem(CUSTOM_CHUNKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomLessons(customList) {
  try {
    localStorage.setItem(CUSTOM_CHUNKS_KEY, JSON.stringify(customList));
  } catch {}
}

function fibonacciSpherePoints(count) {
  const pts = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = count === 1 ? 0 : 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    pts.push({
      x: Math.cos(theta) * r,
      y: y * 0.82,
      z: Math.sin(theta) * r,
    });
  }
  return pts;
}

/**
 * 新概念 2 语法语块 3D 词云球模块
 * 支持：Unit 1-4 示范课 + 粘贴单篇/批量课文自动拆球 + JSON 导入/导出
 */
export function mountChunkSphereView(container, { chunkLessons = [] }) {
  let customLessons = loadCustomLessons();
  let lessons = [...customLessons, ...chunkLessons];
  let unitFilter = 'all';
  let activeLessonId = lessons[0]?.id || null;
  let sentenceIdx = 0;
  let sphereMode = 'explore'; // 'explore' | 'assemble'
  let selectedChunkIdx = null;
  let revealedChunks = new Set();
  let typingInput = '';
  let typingFeedback = null;
  let assembledIndices = [];
  let assembleFeedback = null;
  let showPasteStudio = false;

  // 3D 球体旋转状态与动画句柄
  let rotX = 0.18;
  let rotY = 0;
  let velX = 0;
  let velY = 0.0055;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let movedDistance = 0;
  let rafId = null;

  function getFilteredLessons() {
    if (unitFilter === 'all') return lessons;
    return lessons.filter((l) => (l.unit || '自定义') === unitFilter);
  }

  function getLesson() {
    const visible = getFilteredLessons();
    return visible.find((l) => l.id === activeLessonId) || visible[0] || lessons[0];
  }

  function getSentence() {
    const lesson = getLesson();
    if (!lesson?.sentences?.length) return null;
    if (sentenceIdx >= lesson.sentences.length) sentenceIdx = 0;
    return lesson.sentences[sentenceIdx];
  }

  function stopAnim() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function startSphereEngine(stageEl, canvasEl, nodesData) {
    stopAnim();
    if (!stageEl || !canvasEl) return;

    const ctx = canvasEl.getContext('2d');
    const pillEls = Array.from(stageEl.querySelectorAll('[data-sphere-node]'));

    function drawWireframe(w, h, radius) {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const isDark = document.documentElement.classList.contains('dark');
      ctx.strokeStyle = isDark ? 'rgba(45, 212, 191, 0.15)' : 'rgba(15, 118, 110, 0.14)';
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);

      function project(x, y, z) {
        const x1 = x * cosY - z * sinY;
        const z1 = z * cosY + x * sinY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = z1 * cosX + y * sinX;
        const fov = radius * 2.8;
        const scale = fov / (fov - z2 * radius);
        return { px: cx + x1 * radius * scale, py: cy + y2 * radius * scale };
      }

      [-0.45, 0, 0.45].forEach((lat) => {
        const rLat = Math.sqrt(1 - lat * lat);
        ctx.beginPath();
        for (let a = 0; a <= 36; a++) {
          const ang = (a / 36) * Math.PI * 2;
          const p = project(Math.cos(ang) * rLat, lat, Math.sin(ang) * rLat);
          if (a === 0) ctx.moveTo(p.px, p.py);
          else ctx.lineTo(p.px, p.py);
        }
        ctx.stroke();
      });

      [0, Math.PI / 3, (2 * Math.PI) / 3].forEach((lon) => {
        ctx.beginPath();
        for (let a = 0; a <= 36; a++) {
          const ang = (a / 36) * Math.PI * 2;
          const p = project(Math.cos(ang) * Math.cos(lon), Math.sin(ang), Math.cos(ang) * Math.sin(lon));
          if (a === 0) ctx.moveTo(p.px, p.py);
          else ctx.lineTo(p.px, p.py);
        }
        ctx.stroke();
      });
    }

    function tick() {
      const rect = stageEl.getBoundingClientRect();
      const w = Math.max(260, rect.width);
      const h = Math.max(260, rect.height);
      if (canvasEl.width !== Math.round(w) || canvasEl.height !== Math.round(h)) {
        canvasEl.width = Math.round(w);
        canvasEl.height = Math.round(h);
      }

      if (!isDragging) {
        rotY += velY;
        rotX += velX;
        velX *= 0.94;
        velY = velY * 0.96 + 0.0045 * 0.04;
      }

      const radius = Math.min(w, h) * 0.37;
      drawWireframe(w, h, radius);

      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cx = w / 2;
      const cy = h / 2;
      const fov = radius * 2.9;

      nodesData.forEach((node, i) => {
        const el = pillEls[i];
        if (!el) return;
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.z * cosY + node.x * sinY;
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + node.y * sinX;

        const scale = fov / (fov - z2 * radius);
        const px = cx + x1 * radius * scale;
        const py = cy + y2 * radius * scale;
        const depthNorm = (z2 + 1) / 2;
        const opacity = 0.36 + depthNorm * 0.64;

        el.style.transform = `translate(-50%, -50%) translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${(
          0.74 +
          depthNorm * 0.34
        ).toFixed(3)})`;
        el.style.opacity = opacity.toFixed(2);
        el.style.zIndex = String(Math.round(depthNorm * 100));
      });

      rafId = requestAnimationFrame(tick);
    }

    stageEl.onpointerdown = (e) => {
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      movedDistance = 0;
    };

    stageEl.onpointermove = (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      movedDistance += Math.abs(dx) + Math.abs(dy);
      rotY += dx * 0.008;
      rotX -= dy * 0.008;
      velY = dx * 0.0025;
      velX = -dy * 0.0025;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    };

    const endDrag = () => {
      isDragging = false;
    };
    stageEl.onpointerup = endDrag;
    stageEl.onpointercancel = endDrag;
    stageEl.onpointerleave = endDrag;

    tick();
  }

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[.,!?;:'"()]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function evaluateTypedSentence(rawInput, targetSentence) {
    const userNorm = normalizeText(rawInput);
    const targetNorm = normalizeText(targetSentence);
    if (!userNorm) {
      return { ok: false, message: '请先输入英文句子再点校验哦 💡' };
    }
    if (userNorm === targetNorm) {
      return { ok: true, message: '✓ 拼写完全正确！整句语序和单词都掌握啦 🎉' };
    }
    const uWords = userNorm.split(' ');
    const tWords = targetNorm.split(' ');
    const matched = tWords.filter((w, i) => uWords[i] === w).length;
    const diffHtml = tWords
      .map((tw, i) => {
        if (uWords[i] === tw) {
          return `<span class="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">${escapeHtml(tw)}</span>`;
        }
        return `<span class="rounded bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-700 dark:text-rose-300">${escapeHtml(uWords[i] || '___')}</span>`;
      })
      .join(' ');
    return {
      ok: false,
      message: `已答对 ${matched} / ${tWords.length} 个词，红色位置可以点下方语块翻开核对：`,
      diffHtml,
    };
  }

  function resetSentenceState() {
    selectedChunkIdx = null;
    revealedChunks = new Set();
    typingInput = '';
    typingFeedback = null;
    assembledIndices = [];
    assembleFeedback = null;
  }

  function render() {
    stopAnim();
    const visibleLessons = getFilteredLessons();
    const lesson = getLesson();
    const sentence = getSentence();
    const units = ['all', ...Array.from(new Set(lessons.map((l) => l.unit || '自定义')))];

    if (!lesson || !sentence) {
      container.innerHTML = `<div class="card p-6 text-center text-sm text-[var(--text-secondary)]">暂无语法语块数据。</div>`;
      return;
    }

    const chunks = sentence.chunks || [];
    const sphereNodes = chunks.map((c, idx) => ({ kind: 'chunk', chunkIdx: idx, chunk: c }));
    if (chunks.length < 6) {
      chunks.forEach((c, idx) => {
        sphereNodes.push({ kind: 'zh_echo', chunkIdx: idx, chunk: c });
      });
    }
    const coords = fibonacciSpherePoints(sphereNodes.length);
    const nodesData = sphereNodes.map((n, i) => ({ ...n, ...coords[i] }));

    const activeChunk =
      selectedChunkIdx !== null && revealedChunks.has(selectedChunkIdx) ? chunks[selectedChunkIdx] : null;
    const activeStyle = activeChunk ? getRoleStyle(activeChunk.role) : null;
    const allRevealed = chunks.length > 0 && revealedChunks.size >= chunks.length;
    const isAssembledComplete = assembledIndices.length === chunks.length;
    const isDark = document.documentElement.classList.contains('dark');

    container.innerHTML = `
      <section class="space-y-4">
        <!-- 顶部工具条：单元筛选 + 粘贴拆球 + 导入/导出 JSON -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-1.5">
            ${units
              .map((u) => {
                const count = u === 'all' ? lessons.length : lessons.filter((l) => (l.unit || '自定义') === u).length;
                return `<button data-unit="${escapeHtml(u)}" class="rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  unitFilter === u
                    ? 'bg-teal-700 text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }">${u === 'all' ? `全部 (${count})` : `${escapeHtml(u)} (${count})`}</button>`;
              })
              .join('')}
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button id="toggle-paste-studio" type="button" class="rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              showPasteStudio
                ? 'bg-amber-600 text-white'
                : 'bg-teal-700 text-white hover:bg-teal-800'
            }">
              ⚡ 粘贴课文拆球
            </button>
            <label class="cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              📥 导入 JSON
              <input id="import-nce-json" type="file" accept=".json,application/json" class="hidden" />
            </label>
            <button id="export-nce-json" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              📤 导出 JSON
            </button>
          </div>
        </div>

        <!-- 粘贴课文自动拆球工作室 -->
        ${
          showPasteStudio
            ? `
          <div class="card border-teal-600/40 bg-teal-600/5 p-4 sm:p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold">⚡ 粘贴新概念 2 课文 → 一键自动拆成语块 3D 词云球</h3>
                <p class="mt-0.5 text-xs text-[var(--text-secondary)]">
                  支持粘贴单篇英文课文，或用 <code class="rounded bg-[var(--bg-muted)] px-1">Lesson 1: Title</code> 标题行一次批量转换全册 96 课！生成后自动保存在本地并可导出标准 JSON。
                </p>
              </div>
              <button id="fill-paste-demo" type="button" class="rounded-lg border border-teal-600/40 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-teal-700 dark:text-teal-300">
                填入批量示例
              </button>
            </div>

            <textarea
              id="paste-en-input"
              rows="5"
              placeholder="直接粘贴英文课文（支持多篇，用 Lesson 1: 标题 分隔）..."
              class="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed outline-none focus:border-teal-600 sm:text-sm"
            ></textarea>

            <textarea
              id="paste-zh-input"
              rows="2"
              placeholder="（可选）单篇课文时可粘贴对应中文译文，按句号自动对齐到每句词云球..."
              class="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed outline-none focus:border-teal-600"
            ></textarea>

            <div class="flex flex-wrap items-center justify-between gap-2">
              ${
                customLessons.length > 0
                  ? `<button id="clear-custom-lessons" type="button" class="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400">清空已保存的 ${customLessons.length} 篇自定义课</button>`
                  : `<span class="text-[11px] text-[var(--text-secondary)]">纯浏览器离线拆解，保护你的正版自用教材隐私</span>`
              }
              <div class="flex gap-2">
                <button id="close-paste-studio" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium">收起</button>
                <button id="run-paste-split" type="button" class="rounded-xl bg-teal-700 px-5 py-2 text-xs font-bold text-white hover:bg-teal-800">
                  ✨ 立即拆成语块并生成词云球
                </button>
              </div>
            </div>
          </div>
        `
            : ''
        }

        <!-- 课文下拉/紧凑选择栏（兼容 12 课 ~ 96 课大规模课文） -->
        <div class="card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-1 flex-wrap items-center gap-2 min-w-[220px]">
              <select id="lesson-select" aria-label="选择课文" class="w-full sm:w-auto max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] outline-none sm:text-sm">
                ${visibleLessons
                  .map(
                    (l) =>
                      `<option value="${escapeHtml(l.id)}" ${l.id === lesson.id ? 'selected' : ''}>${escapeHtml(
                        l.lessonNo
                      )} · ${escapeHtml(l.title)} (${l.sentences.length}句)</option>`
                  )
                  .join('')}
              </select>
              <span class="text-xs text-[var(--text-secondary)]">${escapeHtml(lesson.grammarFocus)}</span>
            </div>

            <div class="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-xs shrink-0">
              <button data-smode="explore" class="rounded-lg px-3 py-1.5 font-semibold transition ${
                sphereMode === 'explore' ? 'bg-teal-700 text-white' : 'text-[var(--text-secondary)]'
              }">🔍 语法漫游</button>
              <button data-smode="assemble" class="rounded-lg px-3 py-1.5 font-semibold transition ${
                sphereMode === 'assemble' ? 'bg-teal-700 text-white' : 'text-[var(--text-secondary)]'
              }">🧩 点球拼句</button>
            </div>
          </div>

          <!-- 句子圆点导航（每句一个词云球） -->
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div class="flex flex-wrap gap-1.5">
              ${lesson.sentences
                .map(
                  (_, idx) => `
                <button data-sidx="${idx}" class="rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  idx === sentenceIdx
                    ? 'bg-teal-700 text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }">第 ${idx + 1} 句</button>`
                )
                .join('')}
            </div>
            <div class="flex items-center gap-1.5 text-xs">
              <button id="prev-sent" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 hover:bg-[var(--bg-muted)]">← 上一句</button>
              <button id="next-sent" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 hover:bg-[var(--bg-muted)]">下一句 →</button>
            </div>
          </div>
        </div>

        <!-- 语法色标图例 -->
        <div class="flex flex-wrap items-center gap-2 text-[11px]">
          ${Object.entries(ROLE_STYLES)
            .map(
              ([code, st]) => `
            <span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold" style="background:${st.bg};border-color:${st.border};color:${isDark ? st.darkText : st.text}">
              <span class="h-2 w-2 rounded-full" style="background:${st.border}"></span>
              ${st.label} (${code})
            </span>`
            )
            .join('')}
          <span class="ml-auto text-[var(--text-secondary)]">拖动球体可 360° 旋转</span>
        </div>

        <!-- 3D 词云球主舞台 -->
        <div class="card relative overflow-hidden p-3 sm:p-4">
          <div
            id="sphere-stage"
            class="relative mx-auto h-[310px] w-full max-w-[540px] cursor-grab select-none touch-none active:cursor-grabbing sm:h-[340px]"
          >
            <canvas id="sphere-canvas" class="pointer-events-none absolute inset-0 h-full w-full"></canvas>
            ${nodesData
              .map((node, i) => {
                const st = getRoleStyle(node.chunk.role);
                const isSelected = sphereMode === 'explore' && node.chunkIdx === selectedChunkIdx;
                const isPicked = sphereMode === 'assemble' && assembledIndices.includes(node.chunkIdx);
                const labelText = node.kind === 'chunk' ? node.chunk.text : node.chunk.zh;
                return `
                <button
                  type="button"
                  data-sphere-node="${i}"
                  data-chunk-idx="${node.chunkIdx}"
                  data-node-kind="${node.kind}"
                  class="absolute top-0 left-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold shadow-xs transition-shadow sm:text-sm ${
                    isSelected ? 'ring-2 ring-teal-500 shadow-md' : ''
                  } ${isPicked ? 'line-through opacity-30' : ''}"
                  style="background:${isDark ? '#181E27EE' : '#FFFFFFEE'};border-color:${st.border};color:${isDark ? st.darkText : st.text};"
                >
                  ${
                    node.kind === 'chunk'
                      ? `<span class="mr-1 rounded px-1 py-0.5 text-[10px]" style="background:${st.bg}">${escapeHtml(node.chunk.roleLabel)}</span>${escapeHtml(labelText)}`
                      : `<span class="text-[11px] font-medium opacity-85">${escapeHtml(labelText)}</span>`
                  }
                </button>`;
              })
              .join('')}
          </div>
        </div>

        <!-- 底部交互区：探索模式 vs 拼句模式 -->
        ${
          sphereMode === 'explore'
            ? `
          <div class="card p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <p class="text-xs font-semibold text-teal-700 dark:text-teal-400">句型结构：${escapeHtml(sentence.pattern)}</p>
                <p class="mt-1 text-xs text-[var(--text-secondary)]">整句释义：${escapeHtml(sentence.zh)}</p>
              </div>
              <button id="speak-full-sent" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
                🔊 朗读整句
              </button>
            </div>

            <!-- 中间打字默写输入区 -->
            <form id="typing-sentence-form" class="space-y-2.5">
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  id="typing-sentence-input"
                  type="text"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  value="${escapeHtml(typingInput)}"
                  placeholder="看中文释义或转一转词云球，在这里试着打出整句英文..."
                  class="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-teal-600"
                />
                <div class="flex gap-2">
                  <button type="submit" class="flex-1 sm:flex-none rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800 active:scale-95">
                    校验打字
                  </button>
                  ${
                    typingInput
                      ? `<button id="clear-typing-btn" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--text-secondary)]">清空</button>`
                      : ''
                  }
                </div>
              </div>
              ${
                typingFeedback
                  ? `
                <div class="rounded-xl border p-3 text-xs space-y-1.5 ${
                  typingFeedback.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                }">
                  <p class="font-bold">${escapeHtml(typingFeedback.message)}</p>
                  ${typingFeedback.diffHtml ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${typingFeedback.diffHtml}</div>` : ''}
                </div>
              `
                  : ''
              }
            </form>

            <!-- 下方遮挡式语法语块卡片（默认遮挡，点击逐个翻开） -->
            <div class="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>点击下方语法语块翻开提示（已翻开 ${revealedChunks.size} / ${chunks.length}）</span>
                <button id="toggle-reveal-all" type="button" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-[var(--bg-muted)] dark:text-teal-300">
                  ${allRevealed ? '🙈 全部遮挡' : '👁 全部显示'}
                </button>
              </div>

              <div class="flex flex-wrap gap-2">
                ${chunks
                  .map((c, idx) => {
                    const st = getRoleStyle(c.role);
                    const isRev = revealedChunks.has(idx);
                    const active = isRev && idx === selectedChunkIdx;
                    return `
                    <button
                      type="button"
                      data-pick-chunk="${idx}"
                      class="rounded-xl border px-3 py-2 text-left transition active:scale-95 ${
                        active ? 'ring-2 ring-teal-600' : ''
                      } ${!isRev ? 'border-dashed' : ''}"
                      style="background:${isRev ? st.bg : 'var(--bg-canvas)'};border-color:${st.border}"
                    >
                      <div class="text-[10px] font-semibold" style="color:${isDark ? st.darkText : st.text}">${escapeHtml(c.roleLabel)}</div>
                      ${
                        isRev
                          ? `<div class="text-sm font-bold">${escapeHtml(c.text)}</div>`
                          : `<div class="text-xs font-medium text-[var(--text-secondary)]">🔒 点击显示</div>`
                      }
                    </button>`;
                  })
                  .join('')}
              </div>
            </div>

            ${
              activeChunk && activeStyle
                ? `
              <div class="rounded-xl border p-4 space-y-1.5" style="border-color:${activeStyle.border};background:${activeStyle.bg}">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-bold" style="color:${isDark ? activeStyle.darkText : activeStyle.text}">
                    【${escapeHtml(activeChunk.roleLabel)}】${escapeHtml(activeChunk.text)}
                  </span>
                  <button id="speak-chunk" type="button" class="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium">🔊 读语块</button>
                </div>
                <p class="text-xs font-semibold">中文意思：${escapeHtml(activeChunk.zh)}</p>
                <p class="text-xs text-[var(--text-secondary)]">💡 语法解析：${escapeHtml(activeChunk.note)}</p>
              </div>
            `
                : `<p class="text-xs text-[var(--text-secondary)]">💡 提示：先试着在上面输入框默写整句；卡壳时点击任意遮挡的语块（或上方词云球）翻开提示与语法解析。</p>`
            }
          </div>
        `
            : `
          <div class="card p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold">🧩 点球拼句闯关（点击上方词云球中的语块）</h3>
                <p class="mt-0.5 text-xs text-[var(--text-secondary)]">目标中文：<strong>${escapeHtml(sentence.zh)}</strong></p>
              </div>
              <button id="reset-assemble" type="button" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium">重新拼本句</button>
            </div>

            <div class="min-h-[56px] rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex flex-wrap items-center gap-2">
              ${
                assembledIndices.length === 0
                  ? `<span class="text-xs text-[var(--text-secondary)]">提示：先从词云球中点选第 1 个语块（${escapeHtml(chunks[0]?.roleLabel || '')}）...</span>`
                  : assembledIndices
                      .map((idx) => {
                        const c = chunks[idx];
                        const st = getRoleStyle(c.role);
                        return `<span class="rounded-lg border px-2.5 py-1 text-sm font-bold" style="background:${st.bg};border-color:${st.border};color:${isDark ? st.darkText : st.text}">${escapeHtml(c.text)}</span>`;
                      })
                      .join('')
              }
            </div>

            ${
              assembleFeedback
                ? `
              <div class="rounded-xl border p-3.5 text-xs ${
                assembleFeedback.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              }">
                <p class="font-bold">${escapeHtml(assembleFeedback.title)}</p>
                ${assembleFeedback.detail ? `<p class="mt-1 opacity-90">${escapeHtml(assembleFeedback.detail)}</p>` : ''}
              </div>
            `
                : ''
            }

            ${
              isAssembledComplete
                ? `
              <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                <span class="text-sm font-bold text-emerald-800 dark:text-emerald-200">🎉 整句拼装成功！语序完全正确</span>
                <button id="assemble-next-sent" type="button" class="rounded-xl bg-teal-700 px-5 py-2 text-xs font-bold text-white">挑战下一句词云球 →</button>
              </div>
            `
                : ''
            }
          </div>
        `
        }
      </section>
    `;

    const stageEl = container.querySelector('#sphere-stage');
    const canvasEl = container.querySelector('#sphere-canvas');
    startSphereEngine(stageEl, canvasEl, nodesData);

    // 绑定球面节点点击
    container.querySelectorAll('[data-sphere-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (movedDistance > 8) return;
        const cIdx = Number(btn.dataset.chunkIdx);
        const chunk = chunks[cIdx];
        if (!chunk) return;

        if (sphereMode === 'explore') {
          revealedChunks.add(cIdx);
          selectedChunkIdx = cIdx;
          speakText(chunk.text);
          render();
        } else {
          if (assembledIndices.includes(cIdx)) return;
          const expectedIdx = assembledIndices.length;
          if (cIdx === expectedIdx) {
            assembledIndices.push(cIdx);
            speakText(chunk.text);
            if (assembledIndices.length === chunks.length) {
              assembleFeedback = {
                ok: true,
                title: `✓ 完成整句：${sentence.en}`,
                detail: `结构回顾：${sentence.pattern}`,
              };
              setTimeout(() => speakText(sentence.en), 450);
            } else {
              const nextC = chunks[assembledIndices.length];
              assembleFeedback = {
                ok: true,
                title: `✓ 选对了！「${chunk.text}」（${chunk.roleLabel}）`,
                detail: `接下来找：${nextC.roleLabel}（${nextC.zh}）`,
              };
            }
          } else {
            const expectC = chunks[expectedIdx];
            assembleFeedback = {
              ok: false,
              title: `顺序差一点点哦 💡`,
              detail: `当前位置需要的是「${expectC.roleLabel}」（${expectC.zh}），再转一下球找找看！`,
            };
          }
          render();
        }
      });
    });

    // 单元筛选与课文切换
    container.querySelectorAll('[data-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        unitFilter = btn.dataset.unit;
        const nextList = getFilteredLessons();
        activeLessonId = nextList[0]?.id || lessons[0]?.id;
        sentenceIdx = 0;
        resetSentenceState();
        render();
      });
    });

    container.querySelector('#lesson-select')?.addEventListener('change', (e) => {
      activeLessonId = e.target.value;
      sentenceIdx = 0;
      resetSentenceState();
      render();
    });

    container.querySelectorAll('[data-smode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.smode === sphereMode) return;
        sphereMode = btn.dataset.smode;
        resetSentenceState();
        render();
      });
    });

    container.querySelectorAll('[data-sidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sentenceIdx = Number(btn.dataset.sidx);
        resetSentenceState();
        render();
      });
    });

    container.querySelector('#prev-sent')?.addEventListener('click', () => {
      sentenceIdx = (sentenceIdx - 1 + lesson.sentences.length) % lesson.sentences.length;
      resetSentenceState();
      render();
    });

    const goNextSent = () => {
      sentenceIdx = (sentenceIdx + 1) % lesson.sentences.length;
      resetSentenceState();
      render();
    };
    container.querySelector('#next-sent')?.addEventListener('click', goNextSent);
    container.querySelector('#assemble-next-sent')?.addEventListener('click', goNextSent);

    container.querySelectorAll('[data-pick-chunk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.pickChunk);
        revealedChunks.add(idx);
        selectedChunkIdx = idx;
        const c = chunks[idx];
        if (c) speakText(c.text);
        render();
      });
    });

    container.querySelector('#toggle-reveal-all')?.addEventListener('click', () => {
      if (allRevealed) {
        revealedChunks = new Set();
        selectedChunkIdx = null;
      } else {
        revealedChunks = new Set(chunks.map((_, i) => i));
        if (selectedChunkIdx === null) selectedChunkIdx = 0;
      }
      render();
    });

    const typingInputEl = container.querySelector('#typing-sentence-input');
    typingInputEl?.addEventListener('input', (e) => {
      typingInput = e.target.value;
    });

    container.querySelector('#typing-sentence-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      typingInput = typingInputEl?.value || typingInput;
      typingFeedback = evaluateTypedSentence(typingInput, sentence.en);
      if (typingFeedback.ok) {
        revealedChunks = new Set(chunks.map((_, i) => i));
        speakText(sentence.en);
      }
      render();
      container.querySelector('#typing-sentence-input')?.focus();
    });

    container.querySelector('#clear-typing-btn')?.addEventListener('click', () => {
      typingInput = '';
      typingFeedback = null;
      render();
      container.querySelector('#typing-sentence-input')?.focus();
    });

    container.querySelector('#speak-full-sent')?.addEventListener('click', () => speakText(sentence.en));
    container.querySelector('#speak-chunk')?.addEventListener('click', () => {
      if (activeChunk) speakText(activeChunk.text);
    });
    container.querySelector('#reset-assemble')?.addEventListener('click', () => {
      resetSentenceState();
      render();
    });

    // 粘贴拆球工作室事件
    container.querySelector('#toggle-paste-studio')?.addEventListener('click', () => {
      showPasteStudio = !showPasteStudio;
      render();
    });
    container.querySelector('#close-paste-studio')?.addEventListener('click', () => {
      showPasteStudio = false;
      render();
    });
    container.querySelector('#fill-paste-demo')?.addEventListener('click', () => {
      const enBox = container.querySelector('#paste-en-input');
      if (enBox) {
        enBox.value = `Lesson 13: The Greenwood Boys\nThe Greenwood Boys are a group of pop singers. At present, they are visiting all parts of the country. They will be arriving here tomorrow.\n\nLesson 14: Do you speak English?\nI had an amusing experience last year. After I had left a small village in the south of France, I drove on to the next town.`;
      }
    });
    container.querySelector('#run-paste-split')?.addEventListener('click', () => {
      const enText = container.querySelector('#paste-en-input')?.value || '';
      const zhText = container.querySelector('#paste-zh-input')?.value || '';
      const created = parseRawTextToLessons(enText, { defaultZhText: zhText });
      if (!created.length) {
        showToast('请先粘贴包含英文句子的课文内容');
        return;
      }
      customLessons = [...created, ...customLessons];
      saveCustomLessons(customLessons);
      lessons = [...customLessons, ...chunkLessons];
      unitFilter = '自定义';
      activeLessonId = created[0].id;
      sentenceIdx = 0;
      resetSentenceState();
      showPasteStudio = false;
      const totalSpheres = created.reduce((sum, l) => sum + l.sentences.length, 0);
      showToast(`已生成 ${created.length} 篇课文，共 ${totalSpheres} 个 3D 词云球！`);
      render();
    });
    container.querySelector('#clear-custom-lessons')?.addEventListener('click', () => {
      if (window.confirm('确定清空本地保存的自定义课文吗？建议先点「导出 JSON」备份。')) {
        customLessons = [];
        saveCustomLessons([]);
        lessons = [...chunkLessons];
        unitFilter = 'all';
        activeLessonId = lessons[0]?.id || null;
        sentenceIdx = 0;
        resetSentenceState();
        showToast('已清空自定义课文');
        render();
      }
    });

    // 导入 / 导出 JSON
    container.querySelector('#import-nce-json')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          const incoming = Array.isArray(parsed.lessons) ? parsed.lessons : Array.isArray(parsed) ? parsed : null;
          if (!incoming || !incoming.length || !incoming[0].sentences) {
            throw new Error('JSON 需包含 lessons 数组与 sentences 字段');
          }
          customLessons = [...incoming.map((l) => ({ unit: l.unit || '自定义', ...l })), ...customLessons];
          saveCustomLessons(customLessons);
          lessons = [...customLessons, ...chunkLessons];
          unitFilter = 'all';
          activeLessonId = incoming[0].id;
          sentenceIdx = 0;
          resetSentenceState();
          showToast(`成功导入 ${incoming.length} 篇课文并保存！`);
          render();
        } catch (err) {
          showToast(`导入失败：${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    container.querySelector('#export-nce-json')?.addEventListener('click', () => {
      const payload = {
        schemaVersion: '1.0',
        subject: 'english',
        module: 'chunk_spheres',
        packId: 'nce2_custom_export',
        title: `新概念 2 语法语块词云球（共 ${lessons.length} 课）`,
        updatedAt: getTodayKey(),
        lessons,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nce2_chunks_${getTodayKey()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`已导出 ${lessons.length} 篇课文 JSON`);
    });
  }

  render();
  return () => {
    stopAnim();
  };
}
