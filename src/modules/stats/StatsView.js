import { store } from '../../core/store.js';
import { escapeHtml, getTodayKey, showToast } from '../../utils/dom.js';

const MODE_LABELS = {
  cloze: '选词/完形',
  vocab: '词汇运用',
  grammar: '语法填空',
};

/**
 * 提取包含某个空位占位符的所在段落（高亮目标空位）
 */
function extractContextSentence(passage, blankIndex) {
  if (!passage) return '';
  const para = passage.paragraphs.find((p) => p.includes(`{{${blankIndex}}}`)) || '';
  const blanksMap = new Map((passage.blanks || []).map((b) => [b.index, b.answer]));
  return escapeHtml(para).replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
    const idx = Number(numStr);
    if (idx === blankIndex) {
      return '<span class="mx-1 inline-block whitespace-nowrap rounded bg-teal-600/20 px-2 py-0.5 font-bold text-teal-700 dark:text-teal-300">[ ____ ]</span>';
    }
    const ans = blanksMap.get(idx);
    return ans ? `<span class="underline decoration-dotted underline-offset-4 opacity-80">${escapeHtml(ans)}</span>` : '___';
  });
}

/**
 * 模块 C：今日统计、考点错误分布、一键重练今日错题与 JSON 备份恢复
 */
export function mountStatsView(container, { vocabItems, vocabMap, passageMap, navigate }) {
  let reviewSession = null; // null | { queue, cursor, answered, isCorrect, userInput }

  function startMistakeReview() {
    const vocabMistakes = store
      .getActiveMistakeVocabIds()
      .map((id) => vocabMap.get(id))
      .filter(Boolean)
      .map((word) => ({ kind: 'vocab', word }));

    const passageMistakes = store
      .getActivePassageMistakes()
      .map((m) => {
        const passage = passageMap.get(m.passageId);
        const blank = passage?.blanks.find((b) => b.index === m.blankIndex);
        if (!passage || !blank) return null;
        return { kind: 'passage', mistake: m, passage, blank };
      })
      .filter(Boolean);

    const queue = [...passageMistakes, ...vocabMistakes];
    if (queue.length === 0) {
      showToast('目前没有待复习错题，太棒了！');
      return;
    }

    reviewSession = {
      queue,
      cursor: 0,
      answered: false,
      isCorrect: false,
      userInput: '',
      fixedCount: 0,
    };
    render();
  }

  function renderReviewSession() {
    const s = reviewSession;
    if (s.cursor >= s.queue.length) {
      container.innerHTML = `
        <div class="card p-7 text-center space-y-4">
          <div class="text-4xl">🎉</div>
          <h2 class="text-xl font-bold">错题回炉完成！</h2>
          <p class="text-sm text-[var(--text-secondary)]">
            本次共重练 <strong>${s.queue.length}</strong> 题，成功消灭
            <strong class="text-emerald-600 dark:text-emerald-400">${s.fixedCount}</strong> 道错题。
          </p>
          <button id="review-done-btn" class="rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white">返回统计页</button>
        </div>
      `;
      container.querySelector('#review-done-btn')?.addEventListener('click', () => {
        reviewSession = null;
        render();
      });
      return;
    }

    const item = s.queue[s.cursor];
    const pct = Math.round((s.cursor / s.queue.length) * 100);

    if (item.kind === 'passage') {
      const { mistake, passage, blank } = item;
      const contextHtml = extractContextSentence(passage, blank.index);
      const hint =
        mistake.mode === 'grammar'
          ? blank.modes?.grammar?.prompt
            ? `括号原形：(${blank.modes.grammar.prompt})`
            : '无提示词（考查冠词/介词/连词/代词等）'
          : `中文提示：${blank.modes?.vocab?.zhHint || ''} · 首字母 ${blank.modes?.vocab?.firstLetter || ''}`;

      container.innerHTML = `
        <section class="space-y-4">
          <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <button id="exit-review" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium hover:bg-[var(--bg-muted)]">← 退出回炉</button>
            <span>错题回炉进度 ${s.cursor + 1} / ${s.queue.length}</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
            <div class="h-full bg-teal-600 transition-all" style="width:${pct}%"></div>
          </div>

          <div class="card p-5 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                语篇错空 · ${escapeHtml(MODE_LABELS[mistake.mode] || mistake.mode)}
              </span>
              <span class="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                考点：${escapeHtml(blank.grammarTag)}
              </span>
            </div>

            <p class="rounded-xl bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed sm:text-base">
              ${contextHtml}
            </p>
            <p class="text-xs text-[var(--text-secondary)]">
              提示：${escapeHtml(hint)}（上次误填：<span class="line-through text-rose-600 dark:text-rose-400">${escapeHtml(mistake.lastWrongAnswer)}</span>）
            </p>

            <form id="review-blank-form" class="flex flex-col gap-2 sm:flex-row">
              <input
                id="review-blank-input"
                type="text"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                placeholder="输入正确词形..."
                value="${escapeHtml(s.userInput)}"
                ${s.answered ? 'disabled' : ''}
                class="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-base font-semibold outline-none focus:border-teal-600"
              />
              ${
                !s.answered
                  ? `<button type="submit" class="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white">校验</button>`
                  : `<button id="review-next-btn" type="button" class="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white">下一题 →</button>`
              }
            </form>

            ${
              s.answered
                ? `
              <div class="rounded-xl border p-4 text-sm ${
                s.isCorrect
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-900 dark:text-rose-200'
              }">
                <p class="font-bold">${s.isCorrect ? '✓ 已掌握！该错题已移出待复习队列' : `✗ 标准答案：${escapeHtml(blank.answer)}`}</p>
                <p class="mt-1 text-xs opacity-90">${escapeHtml(blank.explanation)}</p>
              </div>
            `
                : ''
            }
          </div>
        </section>
      `;

      container.querySelector('#exit-review')?.addEventListener('click', () => {
        reviewSession = null;
        render();
      });

      const inputEl = container.querySelector('#review-blank-input');
      if (inputEl && !s.answered) inputEl.focus();

      container.querySelector('#review-blank-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        if (s.answered) return;
        const val = (inputEl?.value || '').trim();
        if (!val) return;
        const accepted = blank.acceptAnswers?.length ? blank.acceptAnswers : [blank.answer];
        const ok = accepted.some((a) => a.toLowerCase() === val.toLowerCase());
        s.userInput = val;
        s.answered = true;
        s.isCorrect = ok;
        if (ok) {
          store.resolvePassageMistake(mistake.key);
          s.fixedCount += 1;
        }
        render();
        container.querySelector('#review-next-btn')?.focus();
      });

      container.querySelector('#review-next-btn')?.addEventListener('click', () => {
        s.cursor += 1;
        s.answered = false;
        s.userInput = '';
        render();
      });
      return;
    }

    // item.kind === 'vocab'
    const { word } = item;
    container.innerHTML = `
      <section class="space-y-4">
        <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <button id="exit-review" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium hover:bg-[var(--bg-muted)]">← 退出回炉</button>
          <span>错题回炉进度 ${s.cursor + 1} / ${s.queue.length}</span>
        </div>
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
          <div class="h-full bg-teal-600 transition-all" style="width:${pct}%"></div>
        </div>

        <div class="card p-5 sm:p-6 space-y-4">
          <span class="inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            错词回炉 · ${escapeHtml(word.topic)}
          </span>
          <div>
            <h2 class="text-3xl font-bold">${escapeHtml(word.word)} <span class="text-base font-medium text-teal-700 dark:text-teal-400">${escapeHtml(word.pos)}</span></h2>
            <p class="mt-2 text-base font-semibold">${escapeHtml(word.meaning)}</p>
          </div>

          ${
            word.forms?.length
              ? `
            <div class="flex flex-wrap gap-2">
              ${word.forms
                .map(
                  (f) =>
                    `<span class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs">${escapeHtml(f.label)}: <strong class="text-teal-700 dark:text-teal-300">${escapeHtml(f.value)}</strong></span>`
                )
                .join('')}
            </div>`
              : ''
          }

          <p class="rounded-xl bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            ${escapeHtml(word.example_en)}<br/>${escapeHtml(word.example_zh)}
          </p>

          <div class="grid grid-cols-2 gap-3 pt-2">
            <button id="review-still-hard" class="min-h-[46px] rounded-xl border border-amber-500/35 bg-amber-500/10 text-sm font-bold text-amber-800 dark:text-amber-300">仍需巩固</button>
            <button id="review-mastered" class="min-h-[46px] rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700">已掌握 ✓</button>
          </div>
        </div>
      </section>
    `;

    container.querySelector('#exit-review')?.addEventListener('click', () => {
      reviewSession = null;
      render();
    });

    container.querySelector('#review-still-hard')?.addEventListener('click', () => {
      store.setVocabLevel(word.id, 'fuzzy');
      s.cursor += 1;
      render();
    });

    container.querySelector('#review-mastered')?.addEventListener('click', () => {
      store.setVocabLevel(word.id, 'known');
      s.fixedCount += 1;
      s.cursor += 1;
      render();
    });
  }

  function render() {
    if (reviewSession) {
      renderReviewSession();
      return;
    }

    const today = store.getTodayLog();
    const knownCount = store.getKnownVocabCount();
    const mistakeVocabIds = store.getActiveMistakeVocabIds();
    const passageMistakes = store.getActivePassageMistakes();
    const totalPending = mistakeVocabIds.length + passageMistakes.length;
    const tagDist = store.getGrammarTagDistribution();
    const maxTagCount = tagDist[0]?.count || 1;

    container.innerHTML = `
      <section class="space-y-5">
        <!-- 核心指标卡 -->
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="card p-4">
            <p class="text-xs text-[var(--text-secondary)]">已掌握核心词</p>
            <p class="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              ${knownCount}<span class="text-xs font-normal text-[var(--text-secondary)]"> / ${vocabItems.length}</span>
            </p>
          </div>
          <div class="card p-4">
            <p class="text-xs text-[var(--text-secondary)]">待复习错词</p>
            <p class="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">${mistakeVocabIds.length}</p>
          </div>
          <div class="card p-4">
            <p class="text-xs text-[var(--text-secondary)]">语篇错空</p>
            <p class="mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">${passageMistakes.length}</p>
          </div>
          <div class="card p-4">
            <p class="text-xs text-[var(--text-secondary)]">今日已练 / 消灭</p>
            <p class="mt-1.5 text-2xl font-bold text-teal-700 dark:text-teal-400">
              ${today.vocabReviewed + today.formsDrilled}<span class="text-xs font-normal text-[var(--text-secondary)]"> / ${today.mistakesFixed}</span>
            </p>
          </div>
        </div>

        <!-- 一键重练今日错题 -->
        <div class="card flex flex-col items-start justify-between gap-4 border-teal-600/35 bg-teal-600/5 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 class="text-base font-bold sm:text-lg">错题回炉引擎</h2>
            <p class="mt-1 text-xs text-[var(--text-secondary)] sm:text-sm">
              ${
                totalPending > 0
                  ? `当前共有 ${totalPending} 道待攻克错题（${passageMistakes.length} 个语篇错空 + ${mistakeVocabIds.length} 个错词），答对即自动移出错题本。`
                  : '当前错题本已清空！可以先去「词库快筛」或「语篇精练」刷一轮新题。'
              }
            </p>
          </div>
          <button
            id="start-review-btn"
            type="button"
            ${totalPending === 0 ? 'disabled style="opacity:0.5"' : ''}
            class="w-full shrink-0 rounded-xl bg-teal-700 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-teal-800 active:scale-95 sm:w-auto"
          >
            一键重练错题 (${totalPending})
          </button>
        </div>

        <!-- 各考点错误分布 -->
        <div class="card p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold">各考点错误分布</h3>
            <span class="text-xs text-[var(--text-secondary)]">聚焦高频失分点</span>
          </div>
          ${
            tagDist.length === 0
              ? `<p class="py-4 text-center text-xs text-[var(--text-secondary)]">暂无语篇错题记录，完成一篇语篇精练后这里会自动统计你的薄弱考点。</p>`
              : `
            <div class="space-y-2.5">
              ${tagDist
                .map((row) => {
                  const widthPct = Math.max(12, Math.round((row.count / maxTagCount) * 100));
                  return `
                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-medium">${escapeHtml(row.tag)}</span>
                      <span class="text-[var(--text-secondary)]">累计错 ${row.count} 次</span>
                    </div>
                    <div class="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                      <div class="h-full rounded-full bg-rose-500/80" style="width:${widthPct}%"></div>
                    </div>
                  </div>`;
                })
                .join('')}
            </div>`
          }
        </div>

        <!-- 待复习错词池与语篇错题清单 -->
        <div class="grid gap-4 md:grid-cols-2">
          <div class="card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold">错词池 (${mistakeVocabIds.length})</h3>
              ${
                mistakeVocabIds.length > 0
                  ? `<button id="goto-mistake-vocab" class="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400">去快筛复习 →</button>`
                  : ''
              }
            </div>
            ${
              mistakeVocabIds.length === 0
                ? `<p class="text-xs text-[var(--text-secondary)]">暂无错词，继续保持！</p>`
                : `
              <div class="flex flex-wrap gap-2">
                ${mistakeVocabIds
                  .slice(0, 16)
                  .map((id) => {
                    const w = vocabMap.get(id);
                    if (!w) return '';
                    return `<span class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"><strong>${escapeHtml(w.word)}</strong> <span class="text-[var(--text-secondary)]">${escapeHtml(w.meaning)}</span></span>`;
                  })
                  .join('')}
              </div>`
            }
          </div>

          <div class="card p-5 space-y-3">
            <h3 class="text-sm font-bold">语篇错题本 (${passageMistakes.length})</h3>
            ${
              passageMistakes.length === 0
                ? `<p class="text-xs text-[var(--text-secondary)]">暂无待消灭的语篇错空。</p>`
                : `
              <ul class="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
                ${passageMistakes
                  .map((m) => {
                    const p = passageMap.get(m.passageId);
                    return `
                    <li class="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                      <div class="min-w-0">
                        <p class="truncate font-semibold">${escapeHtml(p?.title || m.passageId)} · 第 ${m.blankIndex} 空</p>
                        <p class="text-[11px] text-[var(--text-secondary)]">
                          ${escapeHtml(m.grammarTag)} · 错填 <span class="text-rose-600 dark:text-rose-400">${escapeHtml(m.lastWrongAnswer)}</span> → <strong class="text-emerald-700 dark:text-emerald-400">${escapeHtml(m.correctAnswer)}</strong>
                        </p>
                      </div>
                      <button data-jump-passage="${escapeHtml(m.passageId)}" data-jump-mode="${escapeHtml(m.mode)}" class="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium hover:bg-[var(--bg-muted)]">去重练</button>
                    </li>`;
                  })
                  .join('')}
              </ul>`
            }
          </div>
        </div>

        <!-- 数据备份与恢复（localStorage JSON 导入/导出） -->
        <div class="card p-5 space-y-3">
          <div>
            <h3 class="text-sm font-bold">学习数据备份与迁移</h3>
            <p class="mt-0.5 text-xs text-[var(--text-secondary)]">
              所有进度均保存在当前浏览器 localStorage 中（零后端隐私安全）。换手机/电脑时可导出 JSON 备份再导入恢复。
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <button id="export-backup-btn" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              导出 JSON 备份
            </button>
            <label class="cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              导入 JSON 恢复
              <input id="import-backup-input" type="file" accept="application/json,.json" class="hidden" />
            </label>
            <button id="reset-progress-btn" type="button" class="ml-auto rounded-xl border border-rose-500/30 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-400">
              清空全部进度
            </button>
          </div>
        </div>
      </section>
    `;

    container.querySelector('#start-review-btn')?.addEventListener('click', startMistakeReview);

    container.querySelector('#goto-mistake-vocab')?.addEventListener('click', () => {
      navigate('vocab', { initialFilter: 'mistakes' });
    });

    container.querySelectorAll('[data-jump-passage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate('passages', {
          initialPassageId: btn.dataset.jumpPassage,
          initialMode: btn.dataset.jumpMode || 'grammar',
        });
      });
    });

    container.querySelector('#export-backup-btn')?.addEventListener('click', () => {
      const jsonStr = store.exportBackup();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zk-english-backup-${getTodayKey()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出 JSON 备份文件');
    });

    container.querySelector('#import-backup-input')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          store.importBackup(String(reader.result || ''));
          showToast('备份已成功恢复！');
          render();
        } catch (err) {
          showToast(`导入失败：${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    container.querySelector('#reset-progress-btn')?.addEventListener('click', () => {
      if (window.confirm('确定要清空所有词汇筛选状态与错题记录吗？建议先导出 JSON 备份。')) {
        store.resetAll();
        showToast('已重置全部学习进度');
        render();
      }
    });
  }

  render();
  return () => {};
}
