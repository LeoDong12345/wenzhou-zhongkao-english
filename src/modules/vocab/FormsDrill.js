import { store } from '../../core/store.js';
import { escapeHtml, showToast } from '../../utils/dom.js';
import { speakText } from '../../services/speech.js';

/**
 * 词形变化专项抽测子组件
 */
export function renderFormsDrill(container, { vocabItems, onExit }) {
  let poolScope = 'all'; // 'all' | 'mistakes'
  let queue = [];
  let cursor = 0;
  let answered = false;
  let lastCorrect = false;
  let lastInput = '';
  let sessionCorrect = 0;
  let sessionTotal = 0;

  function buildQueue() {
    const mistakeIds = new Set(store.getActiveMistakeVocabIds());
    const source =
      poolScope === 'mistakes' && mistakeIds.size > 0
        ? vocabItems.filter((w) => mistakeIds.has(w.id))
        : vocabItems;

    const tasks = [];
    source.forEach((word) => {
      (word.forms || []).forEach((form) => {
        tasks.push({ word, form });
      });
    });

    // Fisher-Yates 洗牌
    for (let i = tasks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
    }

    queue = tasks.slice(0, Math.min(12, tasks.length));
    cursor = 0;
    answered = false;
    lastInput = '';
    sessionCorrect = 0;
    sessionTotal = 0;
  }

  function render() {
    const mistakeCount = store.getActiveMistakeVocabIds().length;

    if (queue.length === 0) {
      container.innerHTML = `
        <div class="card p-6 text-center">
          <p class="text-sm text-[var(--text-secondary)]">当前范围暂无可抽测的词形变化题目。</p>
          <button id="drill-back-btn" class="mt-4 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-medium text-white">返回词库快筛</button>
        </div>
      `;
      container.querySelector('#drill-back-btn')?.addEventListener('click', onExit);
      return;
    }

    if (cursor >= queue.length) {
      const acc = sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : 0;
      container.innerHTML = `
        <div class="card p-6 text-center space-y-4">
          <div class="text-3xl">🎯</div>
          <h3 class="text-lg font-bold">本轮词形变化抽测完成</h3>
          <p class="text-sm text-[var(--text-secondary)]">
            共抽测 <strong class="text-[var(--text-primary)]">${sessionTotal}</strong> 题，答对
            <strong class="text-emerald-600 dark:text-emerald-400">${sessionCorrect}</strong> 题（正确率 ${acc}%）。
            答错的词已自动加入错词池。
          </p>
          <div class="flex flex-wrap justify-center gap-3 pt-2">
            <button id="drill-restart" class="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 active:scale-95">再来一轮</button>
            <button id="drill-exit" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5 text-sm font-medium hover:bg-[var(--bg-muted)]">返回快筛</button>
          </div>
        </div>
      `;
      container.querySelector('#drill-restart')?.addEventListener('click', () => {
        buildQueue();
        render();
      });
      container.querySelector('#drill-exit')?.addEventListener('click', onExit);
      return;
    }

    const current = queue[cursor];
    const progressPct = Math.round((cursor / queue.length) * 100);

    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button data-scope="all" class="rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              poolScope === 'all'
                ? 'bg-teal-700 text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }">全部高频词</button>
            <button data-scope="mistakes" class="rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              poolScope === 'mistakes'
                ? 'bg-rose-600 text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }" ${mistakeCount === 0 ? 'disabled style="opacity:0.45"' : ''}>仅抽错词池 (${mistakeCount})</button>
          </div>
          <span class="text-xs font-medium text-[var(--text-secondary)]">进度 ${cursor + 1} / ${queue.length}</span>
        </div>

        <div class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
          <div class="h-full rounded-full bg-teal-600 transition-all duration-300" style="width:${progressPct}%"></div>
        </div>

        <div class="card p-5 sm:p-6 space-y-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <span class="inline-block rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                ${escapeHtml(current.word.pos)} · ${escapeHtml(current.word.topic)}
              </span>
              <div class="mt-2 flex items-center gap-2">
                <h3 class="text-2xl font-bold tracking-tight sm:text-3xl">${escapeHtml(current.word.word)}</h3>
                <button id="drill-speak" type="button" class="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]" title="朗读单词">🔊</button>
              </div>
              <p class="mt-1 text-sm text-[var(--text-secondary)]">${escapeHtml(current.word.meaning)}</p>
            </div>
            <span class="rounded-xl bg-teal-600/10 px-3 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
              写出：${escapeHtml(current.form.label)}
            </span>
          </div>

          <form id="drill-form" class="space-y-3">
            <div class="flex flex-col gap-2 sm:flex-row">
              <input
                id="drill-input"
                type="text"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                placeholder="输入变形后的英文单词..."
                value="${escapeHtml(lastInput)}"
                ${answered ? 'disabled' : ''}
                class="w-full flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-base font-semibold outline-none focus:border-teal-600"
              />
              ${
                !answered
                  ? `<button type="submit" class="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 active:scale-95">校验</button>`
                  : `<button id="drill-next" type="button" class="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 active:scale-95">下一题 →</button>`
              }
            </div>
          </form>

          ${
            answered
              ? `
            <div class="rounded-xl border p-4 text-sm ${
              lastCorrect
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-900 dark:text-rose-200'
            }">
              <div class="flex items-center justify-between font-semibold">
                <span>${lastCorrect ? '✓ 拼写正确！' : `✗ 正确答案：${escapeHtml(current.form.value)}`}</span>
                <span class="text-xs opacity-80">${escapeHtml(current.form.label)}</span>
              </div>
              ${
                current.form.tip
                  ? `<p class="mt-1.5 text-xs opacity-90">💡 变形要点：${escapeHtml(current.form.tip)}</p>`
                  : ''
              }
              <p class="mt-2 border-t border-current/10 pt-2 text-xs opacity-85">
                例句：${escapeHtml(current.word.example_en)}<br/>
                <span class="opacity-75">${escapeHtml(current.word.example_zh)}</span>
              </p>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;

    container.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextScope = btn.dataset.scope;
        if (nextScope === poolScope) return;
        poolScope = nextScope;
        buildQueue();
        render();
      });
    });

    container.querySelector('#drill-speak')?.addEventListener('click', () => {
      speakText(current.word.word, { audioUrl: current.word.audio });
    });

    const inputEl = container.querySelector('#drill-input');
    if (inputEl && !answered) {
      inputEl.focus();
    }

    container.querySelector('#drill-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (answered) return;
      const val = (inputEl?.value || '').trim();
      if (!val) {
        showToast('请先输入拼写再提交');
        return;
      }
      lastInput = val;
      lastCorrect = val.toLowerCase() === current.form.value.toLowerCase();
      answered = true;
      sessionTotal += 1;
      if (lastCorrect) sessionCorrect += 1;
      store.recordFormDrillResult(current.word.id, lastCorrect);
      render();
      container.querySelector('#drill-next')?.focus();
    });

    container.querySelector('#drill-next')?.addEventListener('click', () => {
      cursor += 1;
      answered = false;
      lastInput = '';
      render();
    });
  }

  buildQueue();
  render();
}
