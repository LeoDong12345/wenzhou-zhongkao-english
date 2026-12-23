import { store } from '../../core/store.js';
import { escapeHtml, showToast } from '../../utils/dom.js';
import { speakText } from '../../services/speech.js';
import { renderFormsDrill } from './FormsDrill.js';

/**
 * 模块 A：核心词三键快筛与词形变化本
 */
export function mountVocabView(container, { vocabItems, initialFilter = 'all', initialSubMode = 'cards' }) {
  let subMode = initialSubMode; // 'cards' | 'drill'
  let filter = initialFilter; // 'all' | 'unseen' | 'mistakes' | 'known'
  let topicFilter = 'all';
  let currentIndex = 0;
  let revealed = false;

  const topics = ['all', ...Array.from(new Set(vocabItems.map((w) => w.topic).filter(Boolean)))];

  function getFilteredWords() {
    return vocabItems.filter((item) => {
      const status = store.getVocabStatus(item.id);
      if (topicFilter !== 'all' && item.topic !== topicFilter) return false;
      if (filter === 'unseen') return !status;
      if (filter === 'mistakes') return status && (status.level === 'fuzzy' || status.level === 'unknown');
      if (filter === 'known') return status && status.level === 'known';
      return true;
    });
  }

  function handleKeydown(e) {
    if (subMode !== 'cards') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    const list = getFilteredWords();
    if (!list.length) return;
    const item = list[currentIndex % list.length];
    if (!item) return;

    if (e.code === 'Space') {
      e.preventDefault();
      revealed = !revealed;
      render();
    } else if (e.key === '1') {
      rateWord(item.id, 'unknown');
    } else if (e.key === '2') {
      rateWord(item.id, 'fuzzy');
    } else if (e.key === '3') {
      rateWord(item.id, 'known');
    }
  }

  function rateWord(vocabId, level) {
    store.setVocabLevel(vocabId, level);
    const labelMap = { known: '已标记为「认识」', fuzzy: '已加入错词池（模糊）', unknown: '已加入错词池（不会）' };
    showToast(labelMap[level]);

    const nextList = getFilteredWords();
    if (filter === 'all') {
      currentIndex = nextList.length > 0 ? (currentIndex + 1) % nextList.length : 0;
    } else if (currentIndex >= nextList.length) {
      currentIndex = 0;
    }
    revealed = false;
    render();
  }

  function render() {
    const knownCount = store.getKnownVocabCount();
    const mistakeCount = store.getActiveMistakeVocabIds().length;
    const unseenCount = vocabItems.filter((w) => !store.getVocabStatus(w.id)).length;

    container.innerHTML = `
      <section class="space-y-4">
        <!-- 顶部模式切换 -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            <button data-submode="cards" class="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
              subMode === 'cards' ? 'bg-teal-700 text-white shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }">三键快筛</button>
            <button data-submode="drill" class="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
              subMode === 'drill' ? 'bg-teal-700 text-white shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }">词形变化抽测</button>
          </div>
          <div class="text-xs text-[var(--text-secondary)]">
            已掌握 <strong class="text-emerald-600 dark:text-emerald-400">${knownCount}</strong>/${vocabItems.length}
            · 错词池 <strong class="text-rose-600 dark:text-rose-400">${mistakeCount}</strong>
          </div>
        </div>

        <div id="vocab-sub-root"></div>
      </section>
    `;

    container.querySelectorAll('[data-submode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subMode = btn.dataset.submode;
        render();
      });
    });

    const subRoot = container.querySelector('#vocab-sub-root');
    if (subMode === 'drill') {
      renderFormsDrill(subRoot, {
        vocabItems,
        onExit: () => {
          subMode = 'cards';
          render();
        },
      });
      return;
    }

    const list = getFilteredWords();
    if (currentIndex >= list.length) currentIndex = 0;
    const item = list[currentIndex];
    const status = item ? store.getVocabStatus(item.id) : null;

    const statusBadge = status
      ? status.level === 'known'
        ? '<span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">已认识</span>'
        : status.level === 'fuzzy'
          ? '<span class="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">模糊 · 错词池</span>'
          : '<span class="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">不会 · 错词池</span>'
      : '<span class="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">未筛选</span>';

    subRoot.innerHTML = `
      <div class="space-y-4">
        <!-- 筛选条 -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-1.5">
            ${[
              { id: 'all', label: `全部 (${vocabItems.length})` },
              { id: 'unseen', label: `未筛 (${unseenCount})` },
              { id: 'mistakes', label: `错词池 (${mistakeCount})` },
              { id: 'known', label: `已掌握 (${knownCount})` },
            ]
              .map(
                (f) => `
                <button data-filter="${f.id}" class="rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  filter === f.id
                    ? 'bg-teal-700 text-white'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }">${f.label}</button>`
              )
              .join('')}
          </div>

          <select id="topic-select" aria-label="按话题筛选" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none">
            ${topics
              .map(
                (t) =>
                  `<option value="${escapeHtml(t)}" ${topicFilter === t ? 'selected' : ''}>${
                    t === 'all' ? '全部话题' : escapeHtml(t)
                  }</option>`
              )
              .join('')}
          </select>
        </div>

        ${
          !item
            ? `
          <div class="card p-8 text-center space-y-3">
            <div class="text-3xl">✨</div>
            <p class="text-sm font-medium">当前筛选条件下没有待练词汇！</p>
            <p class="text-xs text-[var(--text-secondary)]">你可以切换回「全部」词库，或去做一轮「词形变化抽测」巩固变形。</p>
            <button id="reset-filter-btn" class="mt-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white">查看全部词库</button>
          </div>
        `
            : `
          <!-- 主单词卡片 -->
          <div class="card overflow-hidden">
            <div class="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
              <span>第 <strong>${currentIndex + 1}</strong> / ${list.length} 词 · ${escapeHtml(item.topic)}</span>
              ${statusBadge}
            </div>

            <div class="p-5 sm:p-7">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="flex flex-wrap items-baseline gap-2.5">
                    <h2 class="text-3xl font-bold tracking-tight sm:text-4xl">${escapeHtml(item.word)}</h2>
                    <span class="text-sm font-medium text-teal-700 dark:text-teal-400">${escapeHtml(item.pos)}</span>
                  </div>
                  ${
                    item.phonetic
                      ? `<p class="mt-1 font-mono text-sm text-[var(--text-secondary)]">${escapeHtml(item.phonetic)}</p>`
                      : ''
                  }
                </div>
                <button
                  id="speak-word-btn"
                  type="button"
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-base transition hover:bg-[var(--bg-muted)] active:scale-95"
                  title="朗读单词"
                >🔊</button>
              </div>

              ${
                !revealed
                  ? `
                <button
                  id="reveal-btn"
                  type="button"
                  class="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-8 text-sm font-medium text-[var(--text-secondary)] transition hover:border-teal-600/50 hover:text-[var(--text-primary)]"
                >
                  <span>点击查看释义、词形变化与高频搭配</span>
                  <span class="hidden text-xs opacity-60 md:inline">（空格键）</span>
                </button>
              `
                  : `
                <div class="mt-5 space-y-4">
                  <div class="rounded-xl bg-[var(--bg-canvas)] px-4 py-3">
                    <p class="text-base font-semibold">${escapeHtml(item.meaning)}</p>
                  </div>

                  <!-- 词形变化区 -->
                  ${
                    item.forms?.length
                      ? `
                    <div>
                      <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">中考高频词形变化</h3>
                      <div class="grid gap-2 sm:grid-cols-2">
                        ${item.forms
                          .map(
                            (f) => `
                          <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-xs text-[var(--text-secondary)]">${escapeHtml(f.label)}</span>
                              <span class="font-semibold text-teal-700 dark:text-teal-300">${escapeHtml(f.value)}</span>
                            </div>
                            ${
                              f.tip
                                ? `<p class="mt-1 text-[11px] text-[var(--text-secondary)]">${escapeHtml(f.tip)}</p>`
                                : ''
                            }
                          </div>`
                          )
                          .join('')}
                      </div>
                    </div>
                  `
                      : ''
                  }

                  <!-- 高频搭配 -->
                  ${
                    item.collocations?.length
                      ? `
                    <div>
                      <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">高频搭配</h3>
                      <div class="flex flex-wrap gap-2">
                        ${item.collocations
                          .map(
                            (c) => `
                          <span class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
                            <strong class="font-semibold">${escapeHtml(c.en)}</strong>
                            <span class="ml-1.5 text-[var(--text-secondary)]">${escapeHtml(c.zh)}</span>
                          </span>`
                          )
                          .join('')}
                      </div>
                    </div>
                  `
                      : ''
                  }

                  <!-- 例句 -->
                  <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm">
                    <div class="flex items-start justify-between gap-2">
                      <p class="leading-relaxed">${escapeHtml(item.example_en)}</p>
                      <button id="speak-example-btn" type="button" class="shrink-0 rounded-md p-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]" title="朗读例句">🔊</button>
                    </div>
                    <p class="mt-1 text-xs text-[var(--text-secondary)]">${escapeHtml(item.example_zh)}</p>
                  </div>
                </div>
              `
              }
            </div>

            <!-- 三键快筛区 -->
            <div class="grid grid-cols-3 gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 sm:p-4">
              <button
                data-rate="unknown"
                class="flex min-h-[48px] flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 transition hover:bg-rose-500/20 active:scale-95 dark:text-rose-300"
              >
                <span class="text-sm font-bold">不会</span>
                <span class="text-[10px] opacity-75">进错词池</span>
              </button>
              <button
                data-rate="fuzzy"
                class="flex min-h-[48px] flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 transition hover:bg-amber-500/20 active:scale-95 dark:text-amber-300"
              >
                <span class="text-sm font-bold">模糊</span>
                <span class="text-[10px] opacity-75">进错词池</span>
              </button>
              <button
                data-rate="known"
                class="flex min-h-[48px] flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-800 transition hover:bg-emerald-500/20 active:scale-95 dark:text-emerald-300"
              >
                <span class="text-sm font-bold">认识</span>
                <span class="text-[10px] opacity-75">标记掌握</span>
              </button>
            </div>
          </div>

          <!-- 上一词 / 下一词微调 -->
          <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <button id="prev-word" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 font-medium hover:bg-[var(--bg-muted)]">← 上一词</button>
            <span class="hidden md:inline">快捷键：空格翻面 · 1 不会 · 2 模糊 · 3 认识</span>
            <button id="next-word" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 font-medium hover:bg-[var(--bg-muted)]">下一词 →</button>
          </div>
        `
        }
      </div>
    `;

    subRoot.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filter = btn.dataset.filter;
        currentIndex = 0;
        revealed = false;
        render();
      });
    });

    subRoot.querySelector('#topic-select')?.addEventListener('change', (e) => {
      topicFilter = e.target.value;
      currentIndex = 0;
      revealed = false;
      render();
    });

    subRoot.querySelector('#reset-filter-btn')?.addEventListener('click', () => {
      filter = 'all';
      topicFilter = 'all';
      currentIndex = 0;
      revealed = false;
      render();
    });

    if (item) {
      subRoot.querySelector('#reveal-btn')?.addEventListener('click', () => {
        revealed = true;
        render();
      });

      subRoot.querySelector('#speak-word-btn')?.addEventListener('click', () => {
        speakText(item.word, { audioUrl: item.audio });
      });

      subRoot.querySelector('#speak-example-btn')?.addEventListener('click', () => {
        speakText(item.example_en);
      });

      subRoot.querySelectorAll('[data-rate]').forEach((btn) => {
        btn.addEventListener('click', () => rateWord(item.id, btn.dataset.rate));
      });

      subRoot.querySelector('#prev-word')?.addEventListener('click', () => {
        currentIndex = (currentIndex - 1 + list.length) % list.length;
        revealed = false;
        render();
      });

      subRoot.querySelector('#next-word')?.addEventListener('click', () => {
        currentIndex = (currentIndex + 1) % list.length;
        revealed = false;
        render();
      });
    }
  }

  document.addEventListener('keydown', handleKeydown);
  render();

  return () => {
    document.removeEventListener('keydown', handleKeydown);
  };
}
