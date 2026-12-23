import { store } from '../../core/store.js';
import { escapeHtml, showToast } from '../../utils/dom.js';

const MODE_META = [
  { id: 'cloze', label: '选词 / 完形', desc: '点击空位选择干扰项，快速练语境与词形辨析' },
  { id: 'vocab', label: '词汇运用', desc: '看中文或首字母提示，键盘拼写并实时校验词形变化' },
  { id: 'grammar', label: '语法填空', desc: '括号给原形或纯盲填，专项练时态、非谓语、冠词与介词' },
];

function checkBlankAnswer(blank, rawInput) {
  const cleaned = (rawInput || '').trim();
  if (!cleaned) return false;
  const accepted = blank.acceptAnswers?.length ? blank.acceptAnswers : [blank.answer];
  return accepted.some((ans) => ans.toLowerCase() === cleaned.toLowerCase());
}

/**
 * 模块 B：语篇挖空精练器（一鱼三吃）
 */
export function mountPassageView(
  container,
  { passages, vocabMap, initialPassageId = null, initialMode = 'cloze' }
) {
  let activePassageId = initialPassageId || passages[0]?.id;
  let mode = initialMode; // 'cloze' | 'vocab' | 'grammar'
  let vocabHintStyle = 'both'; // 'zh' | 'letter' | 'both'
  let answers = {}; // { [blankIndex]: string }
  let selectedBlankIndex = 1;
  let submitted = false;
  let resultsMap = {}; // { [blankIndex]: { isCorrect, userAnswer, blank } }
  let activeExplainIndex = null;
  let showTranslation = false;
  let beginnerHelp = false;
  let showPreTranslation = false;
  let activeHintBlank = null;

  function getPassage() {
    return passages.find((p) => p.id === activePassageId) || passages[0];
  }

  function resetSession(keepPassage = true) {
    answers = {};
    submitted = false;
    resultsMap = {};
    activeExplainIndex = null;
    showTranslation = false;
    showPreTranslation = false;
    activeHintBlank = null;
    const p = getPassage();
    selectedBlankIndex = p?.blanks?.[0]?.index || 1;
    if (!keepPassage && passages[0]) {
      activePassageId = passages[0].id;
    }
  }

  function renderBlankToken(blank) {
    const idx = blank.index;
    const val = answers[idx] || '';

    if (submitted) {
      const res = resultsMap[idx];
      const isCorrect = res?.isCorrect;
      const isActive = activeExplainIndex === idx;
      if (isCorrect) {
        return `<button type="button" data-explain="${idx}" class="mx-1 inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-800 transition hover:bg-emerald-500/25 dark:text-emerald-300 ${
          isActive ? 'ring-2 ring-emerald-500' : ''
        }"><span class="text-[11px] opacity-70">${idx}.</span>${escapeHtml(blank.answer)} ✓</button>`;
      }
      return `<button type="button" data-explain="${idx}" class="mx-1 inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-800 transition hover:bg-rose-500/25 dark:text-rose-200 ${
        isActive ? 'ring-2 ring-rose-500' : ''
      }"><span class="text-[11px] opacity-70">${idx}.</span>${
        val ? `<span class="line-through opacity-65">${escapeHtml(val)}</span>` : '<span class="opacity-65">未填</span>'
      }<span class="text-emerald-700 dark:text-emerald-300">→ ${escapeHtml(blank.answer)}</span></button>`;
    }

    if (mode === 'cloze') {
      const isSelected = selectedBlankIndex === idx;
      return `<button type="button" data-select-blank="${idx}" class="blank-chip ${
        isSelected ? 'is-selected' : ''
      }"><span class="text-[11px] opacity-65">${idx}.</span><span>${
        val ? escapeHtml(val) : '_____'
      }</span></button>`;
    }

    if (mode === 'vocab') {
      const zh = blank.modes?.vocab?.zhHint || '';
      const fl = blank.modes?.vocab?.firstLetter || '';
      let hintLabel = '';
      if (vocabHintStyle === 'zh') hintLabel = zh;
      else if (vocabHintStyle === 'letter') hintLabel = `${fl}___`;
      else hintLabel = `${zh} · ${fl}___`;

      const liveMatched = val.trim() ? checkBlankAnswer(blank, val) : null;
      const liveBorder =
        liveMatched === true
          ? 'border-emerald-600'
          : liveMatched === false && val.trim().length >= blank.answer.length
            ? 'border-amber-500'
            : '';

      return `<span class="mx-0.5 inline-flex items-baseline gap-1 align-baseline"><span class="text-[11px] font-bold text-teal-700 dark:text-teal-400">${idx}.</span><input type="text" data-blank-input="${idx}" value="${escapeHtml(
        val
      )}" placeholder="${escapeHtml(
        fl ? `${fl}...` : '输入'
      )}" autocomplete="off" autocapitalize="off" spellcheck="false" class="blank-input ${liveBorder}" /><span class="text-xs text-[var(--text-secondary)]">(${escapeHtml(
        hintLabel
      )})</span></span>`;
    }

    // mode === 'grammar'
    const prompt = blank.modes?.grammar?.prompt;
    return `<span class="mx-0.5 inline-flex items-baseline gap-1 align-baseline"><span class="text-[11px] font-bold text-teal-700 dark:text-teal-400">${idx}.</span><input type="text" data-blank-input="${idx}" value="${escapeHtml(
      val
    )}" placeholder="${
      prompt ? '变形' : '盲填'
    }" autocomplete="off" autocapitalize="off" spellcheck="false" class="blank-input" />${
      prompt
        ? `<span class="text-xs font-medium text-[var(--text-secondary)]">(${escapeHtml(prompt)})</span>`
        : ''
    }</span>`;
  }

  function renderParagraphHtml(text, blanksMap) {
    const escaped = escapeHtml(text);
    return escaped.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
      const blank = blanksMap.get(Number(numStr));
      return blank ? renderBlankToken(blank) : `{{${numStr}}}`;
    });
  }

  function handleSubmit() {
    const passage = getPassage();
    if (!passage) return;
    const results = passage.blanks.map((blank) => {
      const userAnswer = (answers[blank.index] || '').trim();
      const isCorrect = checkBlankAnswer(blank, userAnswer);
      return {
        blankIndex: blank.index,
        userAnswer,
        correctAnswer: blank.answer,
        grammarTag: blank.grammarTag,
        isCorrect,
        blank,
      };
    });

    resultsMap = {};
    let firstWrong = null;
    results.forEach((r) => {
      resultsMap[r.blankIndex] = r;
      if (!r.isCorrect && firstWrong === null) firstWrong = r.blankIndex;
    });

    submitted = true;
    activeExplainIndex = firstWrong ?? passage.blanks[0]?.index ?? null;
    store.recordPassageSubmission({ passageId: passage.id, mode, results });

    const correctCount = results.filter((r) => r.isCorrect).length;
    showToast(`批改完成：答对 ${correctCount}/${results.length} 空`);
    render();
  }

  function render() {
    const passage = getPassage();
    if (!passage) {
      container.innerHTML = `<div class="card p-6 text-center text-sm text-[var(--text-secondary)]">暂无可用语篇数据。</div>`;
      return;
    }

    const blanksMap = new Map(passage.blanks.map((b) => [b.index, b]));
    const answeredCount = passage.blanks.filter((b) => (answers[b.index] || '').trim().length > 0).length;
    const activeBlank = blanksMap.get(selectedBlankIndex) || passage.blanks[0];
    const explainBlank = activeExplainIndex ? blanksMap.get(activeExplainIndex) : null;
    const relatedVocab = explainBlank?.relatedVocabId ? vocabMap.get(explainBlank.relatedVocabId) : null;

    const correctCount = submitted
      ? Object.values(resultsMap).filter((r) => r.isCorrect).length
      : 0;
    const wrongCount = submitted ? passage.blanks.length - correctCount : 0;

    container.innerHTML = `
      <section class="space-y-4">
        <!-- 语篇切换 -->
        <div class="flex flex-wrap gap-2">
          ${passages
            .map(
              (p, i) => `
            <button data-passage="${escapeHtml(p.id)}" class="rounded-xl border px-3.5 py-2 text-left text-xs transition sm:text-sm ${
              p.id === passage.id
                ? 'border-teal-700 bg-teal-700 text-white font-semibold'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
            }">
              <span class="opacity-75">短文 ${i + 1} ·</span> ${escapeHtml(p.topic)}
            </button>`
            )
            .join('')}
        </div>

        <!-- 三模式切换（一鱼三吃） -->
        <div class="card p-3.5 sm:p-4 space-y-3">
          <div class="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-canvas)] p-1">
            ${MODE_META.map(
              (m) => `
              <button data-mode="${m.id}" class="rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
                mode === m.id
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }">${m.label}</button>`
            ).join('')}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>${MODE_META.find((m) => m.id === mode)?.desc || ''}</span>
            <div class="flex flex-wrap items-center gap-2">
              ${
                !submitted
                  ? `<button id="toggle-beginner-help" type="button" class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      beginnerHelp
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }">🛟 新手扶手：${beginnerHelp ? '已开启' : '关闭'}</button>`
                  : ''
              }
              ${
                mode === 'vocab' && !submitted
                  ? `
                <div class="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                  <button data-hint="both" class="rounded-md px-2 py-1 ${vocabHintStyle === 'both' ? 'bg-teal-700 text-white' : ''}">中文+首字母</button>
                  <button data-hint="zh" class="rounded-md px-2 py-1 ${vocabHintStyle === 'zh' ? 'bg-teal-700 text-white' : ''}">仅中文</button>
                  <button data-hint="letter" class="rounded-md px-2 py-1 ${vocabHintStyle === 'letter' ? 'bg-teal-700 text-white' : ''}">仅首字母</button>
                </div>`
                  : ''
              }
            </div>
          </div>
        </div>

        ${
          beginnerHelp && !submitted
            ? `
          <div class="card border-amber-500/35 bg-amber-500/5 p-4 space-y-2.5 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-bold text-amber-800 dark:text-amber-300">🛟 新手扶手已开启（卡壳随时点提示，不用硬猜）</span>
              <div class="flex flex-wrap gap-2">
                <button id="toggle-pre-trans" type="button" class="rounded-lg border border-amber-500/40 bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-amber-800 dark:text-amber-300">
                  ${showPreTranslation ? '收起中文大意' : '先看中文大意'}
                </button>
                <button id="request-step-hint" type="button" class="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700">
                  💡 提示下一空
                </button>
              </div>
            </div>
            ${
              showPreTranslation && passage.translation
                ? `<p class="rounded-xl bg-[var(--bg-surface)] p-3 leading-relaxed text-[var(--text-secondary)] border border-[var(--border-subtle)]">${escapeHtml(
                    passage.translation
                  )}</p>`
                : ''
            }
            ${
              activeHintBlank
                ? (() => {
                    const hb = blanksMap.get(activeHintBlank);
                    if (!hb) return '';
                    return `<div class="rounded-xl bg-[var(--bg-surface)] p-3 border border-amber-500/30 space-y-1">
                      <p class="font-semibold text-[var(--text-primary)]">💡 第 ${hb.index} 空小提示：考点「${escapeHtml(
                        hb.grammarTag
                      )}」</p>
                      <p class="text-[var(--text-secondary)]">中文意思：<strong>${escapeHtml(
                        hb.modes?.vocab?.zhHint || ''
                      )}</strong> · 首字母：<strong>${escapeHtml(
                        hb.modes?.vocab?.firstLetter || ''
                      )}</strong>${
                        hb.modes?.grammar?.prompt
                          ? ` · 原形：<strong>${escapeHtml(hb.modes.grammar.prompt)}</strong>`
                          : ' · 无原形提示（常考冠词/介词/连词）'
                      }</p>
                    </div>`;
                  })()
                : ''
            }
          </div>
        `
            : ''
        }

        <!-- 短文正文区 -->
        <article class="card p-5 sm:p-7 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 class="text-lg font-bold sm:text-xl">${escapeHtml(passage.title)}</h2>
              <p class="mt-0.5 text-xs text-[var(--text-secondary)]">
                ${escapeHtml(passage.sourceTag)} · 难度：${escapeHtml(passage.difficulty)} · 共 ${passage.blanks.length} 空
              </p>
            </div>
            <span class="rounded-full bg-[var(--bg-muted)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
              已填 ${answeredCount} / ${passage.blanks.length}
            </span>
          </div>

          <div class="space-y-4 text-[15px] leading-[2.25] sm:text-base sm:leading-[2.35]">
            ${passage.paragraphs
              .map((para) => `<p class="indent-0">${renderParagraphHtml(para, blanksMap)}</p>`)
              .join('')}
          </div>

          ${
            submitted && passage.translation
              ? `
            <div class="border-t border-[var(--border-subtle)] pt-3">
              <button id="toggle-translation" type="button" class="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400">
                ${showTranslation ? '收起参考译文 ▲' : '展开全文参考译文 ▼'}
              </button>
              ${
                showTranslation
                  ? `<p class="mt-2 rounded-xl bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">${escapeHtml(
                      passage.translation
                    )}</p>`
                  : ''
              }
            </div>
          `
              : ''
          }
        </article>

        <!-- 模式 1（选词/完形）底部大按钮选项盘 -->
        ${
          mode === 'cloze' && !submitted && activeBlank
            ? `
          <div class="card p-4 space-y-3 border-teal-600/30">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-teal-700 dark:text-teal-300">
                正在作答：第 ${activeBlank.index} 空
              </span>
              <span class="text-[var(--text-secondary)]">点击选项自动跳至下一空</span>
            </div>
            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              ${(activeBlank.modes?.cloze?.options || [])
                .map((opt) => {
                  const chosen = answers[activeBlank.index] === opt;
                  return `
                  <button
                    type="button"
                    data-pick-option="${escapeHtml(opt)}"
                    class="min-h-[44px] rounded-xl border px-3 py-2.5 text-sm font-semibold transition active:scale-95 ${
                      chosen
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-teal-600/50'
                    }"
                  >${escapeHtml(opt)}</button>`;
                })
                .join('')}
            </div>
          </div>
        `
            : ''
        }

        <!-- 提交 / 重做操作栏 -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${
            !submitted
              ? `
            <button id="clear-answers" type="button" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]">清空重填</button>
            <button id="submit-passage" type="button" class="flex-1 sm:flex-none rounded-xl bg-teal-700 px-8 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-teal-800 active:scale-95">
              提交批改（${answeredCount}/${passage.blanks.length}）
            </button>
          `
              : `
            <div class="flex flex-wrap items-center gap-3">
              <span class="rounded-xl bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                正确 ${correctCount} 空
              </span>
              <span class="rounded-xl bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                错题 ${wrongCount} 空（已自动入本）
              </span>
            </div>
            <button id="retry-passage" type="button" class="rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 active:scale-95">
              重练本篇
            </button>
          `
          }
        </div>

        <!-- 提交后：错因解析与考点标签卡片 -->
        ${
          submitted && explainBlank
            ? `
          <div class="card p-5 space-y-3 border-teal-600/35">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-bold text-white">第 ${explainBlank.index} 空解析</span>
                <span class="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  考点：${escapeHtml(explainBlank.grammarTag)}
                </span>
              </div>
              <span class="text-xs font-semibold ${
                resultsMap[explainBlank.index]?.isCorrect
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }">
                标准答案：${escapeHtml(explainBlank.answer)}
              </span>
            </div>

            <p class="text-sm leading-relaxed text-[var(--text-primary)]">
              ${escapeHtml(explainBlank.explanation)}
            </p>

            ${
              relatedVocab
                ? `
              <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
                <span class="font-semibold text-teal-700 dark:text-teal-400">关联核心词：${escapeHtml(relatedVocab.word)} (${escapeHtml(relatedVocab.pos)})</span>
                <span class="ml-1 text-[var(--text-secondary)]">${escapeHtml(relatedVocab.meaning)}</span>
                <div class="mt-1.5 flex flex-wrap gap-1.5">
                  ${(relatedVocab.forms || [])
                    .map(
                      (f) =>
                        `<span class="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 border border-[var(--border-subtle)]">${escapeHtml(f.label)}: <strong>${escapeHtml(f.value)}</strong></span>`
                    )
                    .join('')}
                </div>
              </div>
            `
                : ''
            }

            <div class="flex flex-wrap gap-1.5 pt-1">
              ${passage.blanks
                .map((b) => {
                  const ok = resultsMap[b.index]?.isCorrect;
                  const active = b.index === explainBlank.index;
                  return `<button type="button" data-explain="${b.index}" class="h-8 w-8 rounded-lg text-xs font-bold transition ${
                    ok
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  } ${active ? 'ring-2 ring-teal-600' : ''}">${b.index}</button>`;
                })
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </section>
    `;

    // 绑定事件
    container.querySelectorAll('[data-passage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.passage === activePassageId) return;
        activePassageId = btn.dataset.passage;
        resetSession(true);
        render();
      });
    });

    container.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.mode === mode) return;
        mode = btn.dataset.mode;
        resetSession(true);
        render();
      });
    });

    container.querySelectorAll('[data-hint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        vocabHintStyle = btn.dataset.hint;
        render();
      });
    });

    container.querySelectorAll('[data-select-blank]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedBlankIndex = Number(btn.dataset.selectBlank);
        render();
      });
    });

    container.querySelectorAll('[data-pick-option]').forEach((btn) => {
      btn.addEventListener('click', () => {
        answers[selectedBlankIndex] = btn.dataset.pickOption;
        // 自动跳转到下一个未填的空位
        const nextEmpty = passage.blanks.find(
          (b) => b.index > selectedBlankIndex && !(answers[b.index] || '').trim()
        );
        const fallbackEmpty = passage.blanks.find((b) => !(answers[b.index] || '').trim());
        if (nextEmpty) selectedBlankIndex = nextEmpty.index;
        else if (fallbackEmpty) selectedBlankIndex = fallbackEmpty.index;
        render();
      });
    });

    container.querySelectorAll('[data-blank-input]').forEach((input) => {
      const idx = Number(input.dataset.blankInput);
      input.addEventListener('input', (e) => {
        answers[idx] = e.target.value;
        // 实时更新顶部已填计数与按钮文案，避免整页重绘丢失焦点
        const count = passage.blanks.filter((b) => (answers[b.index] || '').trim().length > 0).length;
        const submitBtn = container.querySelector('#submit-passage');
        if (submitBtn) submitBtn.textContent = `提交批改（${count}/${passage.blanks.length}）`;
      });
    });

    container.querySelector('#clear-answers')?.addEventListener('click', () => {
      resetSession(true);
      render();
    });

    container.querySelector('#submit-passage')?.addEventListener('click', handleSubmit);

    container.querySelector('#retry-passage')?.addEventListener('click', () => {
      resetSession(true);
      render();
    });

    container.querySelectorAll('[data-explain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeExplainIndex = Number(btn.dataset.explain);
        render();
      });
    });

    container.querySelector('#toggle-translation')?.addEventListener('click', () => {
      showTranslation = !showTranslation;
      render();
    });

    container.querySelector('#toggle-beginner-help')?.addEventListener('click', () => {
      beginnerHelp = !beginnerHelp;
      if (!beginnerHelp) {
        showPreTranslation = false;
        activeHintBlank = null;
      }
      render();
    });

    container.querySelector('#toggle-pre-trans')?.addEventListener('click', () => {
      showPreTranslation = !showPreTranslation;
      render();
    });

    container.querySelector('#request-step-hint')?.addEventListener('click', () => {
      const target =
        mode === 'cloze'
          ? selectedBlankIndex
          : passage.blanks.find((b) => !(answers[b.index] || '').trim())?.index || passage.blanks[0]?.index;
      activeHintBlank = target;
      render();
    });
  }

  render();
  return () => {};
}
