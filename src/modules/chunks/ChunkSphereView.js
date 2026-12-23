import { escapeHtml, showToast } from '../../utils/dom.js';
import { speakText } from '../../services/speech.js';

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

/**
 * 在单位球面上均匀分布 N 个点（Fibonacci Sphere 算法）
 */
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
 * 每篇文章按语法成分拆成语块，每一句渲染为一个可旋转交互的 3D 词云球
 */
export function mountChunkSphereView(container, { chunkLessons = [] }) {
  let lessons = [...chunkLessons];
  let activeLessonId = lessons[0]?.id || null;
  let sentenceIdx = 0;
  let sphereMode = 'explore'; // 'explore' | 'assemble'
  let selectedChunkIdx = 0;
  let assembledIndices = [];
  let assembleFeedback = null;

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

  function getLesson() {
    return lessons.find((l) => l.id === activeLessonId) || lessons[0];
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
      ctx.strokeStyle = isDark ? 'rgba(45, 212, 191, 0.14)' : 'rgba(15, 118, 110, 0.14)';
      ctx.lineWidth = 1;

      // 外球轮廓
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // 3 条纬线 + 3 条经线，随 rotX / rotY 产生真实 3D 透视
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
          const x = Math.cos(ang) * Math.cos(lon);
          const y = Math.sin(ang);
          const z = Math.cos(ang) * Math.sin(lon);
          const p = project(x, y, z);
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
        const depthNorm = (z2 + 1) / 2; // 0 (back) .. 1 (front)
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

  function resetSentenceState() {
    selectedChunkIdx = 0;
    assembledIndices = [];
    assembleFeedback = null;
  }

  function render() {
    stopAnim();
    const lesson = getLesson();
    const sentence = getSentence();

    if (!lesson || !sentence) {
      container.innerHTML = `<div class="card p-6 text-center text-sm text-[var(--text-secondary)]">暂无语法语块数据。</div>`;
      return;
    }

    const chunks = sentence.chunks || [];
    // 为词云球生成均匀球面节点（每个语块主节点 + 若语块少于 6 个则补充对应的语法角色微气泡，让球面更饱满）
    const sphereNodes = chunks.map((c, idx) => ({ kind: 'chunk', chunkIdx: idx, chunk: c }));
    if (chunks.length < 6) {
      chunks.forEach((c, idx) => {
        sphereNodes.push({ kind: 'zh_echo', chunkIdx: idx, chunk: c });
      });
    }
    const coords = fibonacciSpherePoints(sphereNodes.length);
    const nodesData = sphereNodes.map((n, i) => ({ ...n, ...coords[i] }));

    const activeChunk = chunks[selectedChunkIdx] || chunks[0];
    const activeStyle = getRoleStyle(activeChunk?.role);
    const isAssembledComplete = assembledIndices.length === chunks.length;
    const isDark = document.documentElement.classList.contains('dark');

    container.innerHTML = `
      <section class="space-y-4">
        <!-- 顶部课文选择 + 导入自定义 JSON -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-2">
            ${lessons
              .map(
                (l) => `
              <button data-lesson="${escapeHtml(l.id)}" class="rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                l.id === lesson.id
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
              }">
                ${escapeHtml(l.lessonNo)} · ${escapeHtml(l.title)}
              </button>`
              )
              .join('')}
          </div>
          <label class="cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-[var(--bg-muted)] dark:text-teal-300">
            📥 导入新概念 JSON
            <input id="import-nce-json" type="file" accept=".json,application/json" class="hidden" />
          </label>
        </div>

        <!-- 课文语法重点 + 句子切换器 -->
        <div class="card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold sm:text-base">${escapeHtml(lesson.lessonNo)}：${escapeHtml(lesson.title)}</h2>
              <p class="mt-0.5 text-xs text-[var(--text-secondary)]">本课语法重点：${escapeHtml(lesson.grammarFocus)}</p>
            </div>
            <div class="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-xs">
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

            <!-- 彩色语块整句排列 -->
            <div class="flex flex-wrap gap-2">
              ${chunks
                .map((c, idx) => {
                  const st = getRoleStyle(c.role);
                  const active = idx === selectedChunkIdx;
                  return `
                  <button
                    type="button"
                    data-pick-chunk="${idx}"
                    class="rounded-xl border px-3 py-2 text-left transition ${active ? 'ring-2 ring-teal-600' : ''}"
                    style="background:${st.bg};border-color:${st.border}"
                  >
                    <div class="text-[10px] font-semibold" style="color:${isDark ? st.darkText : st.text}">${escapeHtml(c.roleLabel)}</div>
                    <div class="text-sm font-bold">${escapeHtml(c.text)}</div>
                  </button>`;
                })
                .join('')}
            </div>

            <!-- 当前选中语块的语法拆解卡 -->
            ${
              activeChunk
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
                : ''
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

            <!-- 已拼出的语块槽位 -->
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

    // 启动 3D 球体渲染引擎
    const stageEl = container.querySelector('#sphere-stage');
    const canvasEl = container.querySelector('#sphere-canvas');
    startSphereEngine(stageEl, canvasEl, nodesData);

    // 绑定球面节点点击事件（区分拖动与点击）
    container.querySelectorAll('[data-sphere-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (movedDistance > 8) return;
        const cIdx = Number(btn.dataset.chunkIdx);
        const chunk = chunks[cIdx];
        if (!chunk) return;

        if (sphereMode === 'explore') {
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
              detail: `当前位置需要的是「${expectC.roleLabel}」（意思：${expectC.zh}），再转一下球找找看！`,
            };
          }
          render();
        }
      });
    });

    // 课文与句子切换事件
    container.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.lesson === activeLessonId) return;
        activeLessonId = btn.dataset.lesson;
        sentenceIdx = 0;
        resetSentenceState();
        render();
      });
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
        selectedChunkIdx = Number(btn.dataset.pickChunk);
        const c = chunks[selectedChunkIdx];
        if (c) speakText(c.text);
        render();
      });
    });

    container.querySelector('#speak-full-sent')?.addEventListener('click', () => speakText(sentence.en));
    container.querySelector('#speak-chunk')?.addEventListener('click', () => {
      if (activeChunk) speakText(activeChunk.text);
    });
    container.querySelector('#reset-assemble')?.addEventListener('click', () => {
      resetSentenceState();
      render();
    });

    // 导入自定义新概念 2 课文 JSON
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
          lessons = [...incoming, ...lessons];
          activeLessonId = incoming[0].id;
          sentenceIdx = 0;
          resetSentenceState();
          showToast(`成功导入 ${incoming.length} 篇新概念语块课文！`);
          render();
        } catch (err) {
          showToast(`导入失败：${err.message}`);
        }
      };
      reader.readAsText(file);
    });
  }

  render();
  return () => {
    stopAnim();
  };
}
