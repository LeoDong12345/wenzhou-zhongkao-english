import { store } from '../../core/store.js';
import { escapeHtml, showToast } from '../../utils/dom.js';
import { speakText } from '../../services/speech.js';

const STAGE_SIZE = 5;

function chunkVocabStages(vocabItems) {
  const stages = [];
  for (let i = 0; i < vocabItems.length; i += STAGE_SIZE) {
    const num = Math.floor(i / STAGE_SIZE) + 1;
    stages.push({
      id: `stage_${num}`,
      num,
      title: `第 ${num} 关`,
      words: vocabItems.slice(i, i + STAGE_SIZE),
    });
  }
  return stages;
}

function pickDistractors(targetWord, allWords, count = 3) {
  const others = allWords.filter((w) => w.id !== targetWord.id);
  const shuffled = [...others].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count).map((w) => w.meaning);
}

/**
 * 基础入门模块：面向基础薄弱学生的零挫败感学习层
 * 1) 词汇微闯关（5词一关：先听先认 → 看英选汉四选一 → 通关徽章）
 * 2) 中考保底语法微课（6大高频基础点：口诀 + 正误对比 + 3道保底小题）
 */
export function mountFoundationView(container, { vocabItems, grammarLessons, navigate }) {
  const stages = chunkVocabStages(vocabItems);
  let activeTab = 'vocab_stages'; // 'vocab_stages' | 'grammar_basics'

  // 词汇微闯关状态
  let activeStage = null; // null | { stage, phase: 'learn'|'quiz'|'done', idx, quizOptions, feedback, solved }

  // 语法微课状态
  let activeLesson = null; // null | { lesson, answers: {}, hintsShown: {} }

  function openStage(stage) {
    activeStage = {
      stage,
      phase: 'learn',
      idx: 0,
      quizOptions: [],
      feedback: null,
      solved: false,
    };
    render();
  }

  function prepareQuizQuestion() {
    if (!activeStage) return;
    const word = activeStage.stage.words[activeStage.idx];
    if (!word) return;
    const options = [word.meaning, ...pickDistractors(word, vocabItems, 3)].sort(
      () => Math.random() - 0.5
    );
    activeStage.quizOptions = options;
    activeStage.feedback = null;
    activeStage.solved = false;
  }

  function renderStageSession() {
    const s = activeStage;
    const { stage, phase, idx } = s;

    if (phase === 'learn') {
      const word = stage.words[idx];
      const pct = Math.round(((idx + 1) / stage.words.length) * 100);
      const firstForm = word.forms?.[0];

      container.innerHTML = `
        <section class="space-y-4">
          <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <button id="stage-back" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium hover:bg-[var(--bg-muted)]">← 返回关卡列表</button>
            <span>${escapeHtml(stage.title)} · 第一步：先听先认 (${idx + 1}/${stage.words.length})</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
            <div class="h-full rounded-full bg-teal-600 transition-all" style="width:${pct}%"></div>
          </div>

          <div class="card p-5 sm:p-7 space-y-5">
            <div class="flex items-start justify-between gap-3">
              <div>
                <span class="rounded-full bg-teal-600/10 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                  零压力认读 · ${escapeHtml(word.topic)}
                </span>
                <div class="mt-2.5 flex flex-wrap items-baseline gap-2.5">
                  <h2 class="text-3xl font-bold tracking-tight sm:text-4xl">${escapeHtml(word.word)}</h2>
                  <span class="text-sm font-medium text-teal-700 dark:text-teal-400">${escapeHtml(word.pos)}</span>
                </div>
                ${word.phonetic ? `<p class="mt-1 font-mono text-sm text-[var(--text-secondary)]">${escapeHtml(word.phonetic)}</p>` : ''}
              </div>
              <button id="stage-speak" type="button" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-lg active:scale-95" title="点我跟读">🔊</button>
            </div>

            <div class="rounded-xl bg-teal-600/8 px-4 py-3.5">
              <p class="text-xs text-[var(--text-secondary)]">核心中文意思</p>
              <p class="mt-0.5 text-lg font-bold">${escapeHtml(word.meaning)}</p>
            </div>

            ${
              firstForm
                ? `
              <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs">
                <span class="font-semibold text-teal-700 dark:text-teal-400">常考变形眼熟一下：</span>
                <span>${escapeHtml(word.word)} → <strong>${escapeHtml(firstForm.value)}</strong>（${escapeHtml(firstForm.label)}）</span>
                ${firstForm.tip ? `<p class="mt-1 text-[var(--text-secondary)]">💡 ${escapeHtml(firstForm.tip)}</p>` : ''}
              </div>
            `
                : ''
            }

            <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm">
              <div class="flex items-start justify-between gap-2">
                <p class="leading-relaxed">${escapeHtml(word.example_en)}</p>
                <button id="stage-speak-ex" type="button" class="shrink-0 rounded-md p-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]">🔊</button>
              </div>
              <p class="mt-1 text-xs text-[var(--text-secondary)]">${escapeHtml(word.example_zh)}</p>
            </div>

            <div class="flex items-center justify-between gap-3 pt-1">
              <button id="stage-prev" type="button" ${idx === 0 ? 'disabled style="opacity:0.4"' : ''} class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs font-medium">上一个</button>
              <button id="stage-next" type="button" class="flex-1 rounded-xl bg-teal-700 px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-800 active:scale-95">
                ${idx < stage.words.length - 1 ? '看懂了，下一个 →' : '5 词已认熟，开始轻松四选一 →'}
              </button>
            </div>
          </div>
        </section>
      `;

      container.querySelector('#stage-back')?.addEventListener('click', () => {
        activeStage = null;
        render();
      });
      container.querySelector('#stage-speak')?.addEventListener('click', () => speakText(word.word, { audioUrl: word.audio }));
      container.querySelector('#stage-speak-ex')?.addEventListener('click', () => speakText(word.example_en));
      container.querySelector('#stage-prev')?.addEventListener('click', () => {
        if (s.idx > 0) {
          s.idx -= 1;
          render();
        }
      });
      container.querySelector('#stage-next')?.addEventListener('click', () => {
        if (s.idx < stage.words.length - 1) {
          s.idx += 1;
          render();
        } else {
          s.phase = 'quiz';
          s.idx = 0;
          prepareQuizQuestion();
          render();
        }
      });
      return;
    }

    if (phase === 'quiz') {
      const word = stage.words[idx];
      const pct = Math.round((idx / stage.words.length) * 100);

      container.innerHTML = `
        <section class="space-y-4">
          <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <button id="stage-back" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium hover:bg-[var(--bg-muted)]">← 返回关卡列表</button>
            <span>${escapeHtml(stage.title)} · 第二步：看英选汉 (${idx + 1}/${stage.words.length})</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
            <div class="h-full rounded-full bg-emerald-600 transition-all" style="width:${pct}%"></div>
          </div>

          <div class="card p-5 sm:p-7 space-y-5">
            <div class="flex items-center justify-between">
              <div>
                <p class="text-xs text-[var(--text-secondary)]">选出这个单词对应的中文意思（不用拼写）</p>
                <div class="mt-2 flex items-baseline gap-2">
                  <h2 class="text-3xl font-bold">${escapeHtml(word.word)}</h2>
                  <span class="text-sm font-medium text-teal-700 dark:text-teal-400">${escapeHtml(word.pos)}</span>
                </div>
              </div>
              <button id="quiz-speak" type="button" class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-base">🔊</button>
            </div>

            <div class="grid gap-2.5 sm:grid-cols-2">
              ${s.quizOptions
                .map((opt) => {
                  const isCorrectOpt = s.solved && opt === word.meaning;
                  return `
                  <button
                    type="button"
                    data-quiz-opt="${escapeHtml(opt)}"
                    ${s.solved ? 'disabled' : ''}
                    class="min-h-[52px] rounded-xl border px-4 py-3 text-left text-sm font-semibold transition active:scale-95 ${
                      isCorrectOpt
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-teal-600/50'
                    }"
                  >${escapeHtml(opt)}</button>`;
                })
                .join('')}
            </div>

            ${
              s.feedback
                ? `
              <div class="rounded-xl border p-4 text-sm ${
                s.feedback.type === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              }">
                <p class="font-bold">${escapeHtml(s.feedback.title)}</p>
                <p class="mt-1 text-xs opacity-90">${escapeHtml(s.feedback.detail)}</p>
              </div>
            `
                : ''
            }

            ${
              s.solved
                ? `<button id="quiz-next" type="button" class="w-full rounded-xl bg-teal-700 py-3 text-sm font-bold text-white hover:bg-teal-800 active:scale-95">
                    ${idx < stage.words.length - 1 ? '太棒了，下一题 →' : '完成本关，领取徽章 🏅'}
                  </button>`
                : ''
            }
          </div>
        </section>
      `;

      container.querySelector('#stage-back')?.addEventListener('click', () => {
        activeStage = null;
        render();
      });
      container.querySelector('#quiz-speak')?.addEventListener('click', () => speakText(word.word, { audioUrl: word.audio }));

      container.querySelectorAll('[data-quiz-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (s.solved) return;
          const picked = btn.dataset.quizOpt;
          if (picked === word.meaning) {
            s.solved = true;
            s.feedback = {
              type: 'ok',
              title: '✓ 选对了！记性真好',
              detail: `例句：${word.example_en}（${word.example_zh}）`,
            };
          } else {
            s.feedback = {
              type: 'hint',
              title: '没关系，再选一次试试看 💡',
              detail: `小提示：在句子 "${word.example_en}" 中，它的意思是「${word.example_zh}」里的关键词。`,
            };
          }
          render();
        });
      });

      container.querySelector('#quiz-next')?.addEventListener('click', () => {
        if (s.idx < stage.words.length - 1) {
          s.idx += 1;
          prepareQuizQuestion();
          render();
        } else {
          store.markStageCompleted(stage.id);
          s.phase = 'done';
          showToast(`${stage.title} 通关成功！`);
          render();
        }
      });
      return;
    }

    // phase === 'done'
    const nextStage = stages.find((st) => st.num === stage.num + 1);
    container.innerHTML = `
      <div class="card p-7 text-center space-y-4">
        <div class="text-4xl">🏅</div>
        <h2 class="text-xl font-bold">${escapeHtml(stage.title)} 通关！</h2>
        <p class="text-sm text-[var(--text-secondary)]">
          你已经顺利认识了这 5 个高频核心词：
          <strong class="text-[var(--text-primary)]">${stage.words.map((w) => escapeHtml(w.word)).join(' · ')}</strong>
        </p>
        <div class="flex flex-wrap justify-center gap-3 pt-2">
          ${
            nextStage
              ? `<button id="done-next-stage" class="rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-teal-800">继续闯 ${escapeHtml(nextStage.title)} →</button>`
              : ''
          }
          <button id="done-goto-vocab" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5 text-sm font-semibold hover:bg-[var(--bg-muted)]">去词库快筛巩固</button>
          <button id="done-back" class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium">返回关卡列表</button>
        </div>
      </div>
    `;

    container.querySelector('#done-next-stage')?.addEventListener('click', () => openStage(nextStage));
    container.querySelector('#done-goto-vocab')?.addEventListener('click', () => navigate('vocab'));
    container.querySelector('#done-back')?.addEventListener('click', () => {
      activeStage = null;
      render();
    });
  }

  function renderLessonDetail() {
    const { lesson, answers, hintsShown } = activeLesson;
    const totalQ = lesson.miniQuiz.length;
    const correctQ = lesson.miniQuiz.filter((q, i) => answers[i] === q.answer).length;
    const allCorrect = correctQ === totalQ;

    if (allCorrect && !store.isLessonCompleted(lesson.id)) {
      store.markLessonCompleted(lesson.id);
      showToast(`已学会「${lesson.title}」✓`);
    }

    container.innerHTML = `
      <section class="space-y-4">
        <div class="flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <button id="lesson-back" class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium hover:bg-[var(--bg-muted)]">← 返回语法微课</button>
          <span>${store.isLessonCompleted(lesson.id) ? '✅ 已学会' : `热身进度 ${correctQ}/${totalQ}`}</span>
        </div>

        <article class="card p-5 sm:p-6 space-y-5">
          <div>
            <span class="rounded-full bg-teal-600/10 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
              保底必拿分 · 约 ${escapeHtml(lesson.estimatedMin)}
            </span>
            <h2 class="mt-2 text-xl font-bold sm:text-2xl">${escapeHtml(lesson.title)}</h2>
          </div>

          <!-- 一句话秒懂口诀 -->
          <div class="rounded-xl border border-teal-600/30 bg-teal-600/8 p-4">
            <p class="text-xs font-bold text-teal-700 dark:text-teal-300">📌 一句话秒懂口诀</p>
            <p class="mt-1 text-sm font-semibold leading-relaxed sm:text-base">${escapeHtml(lesson.mantra)}</p>
          </div>

          <!-- 核心规则 -->
          <div class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">记住这几条就够用</h3>
            <ul class="space-y-1.5 text-sm leading-relaxed">
              ${lesson.rules
                .map(
                  (r) =>
                    `<li class="flex items-start gap-2"><span class="mt-1 text-teal-600">•</span><span>${escapeHtml(r)}</span></li>`
                )
                .join('')}
            </ul>
          </div>

          <!-- 正误对比 -->
          <div class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">正误一眼对比</h3>
            <div class="grid gap-2.5 sm:grid-cols-2">
              ${lesson.examples
                .map(
                  (ex) => `
                <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-1.5">
                  <p class="font-semibold text-emerald-700 dark:text-emerald-300">✓ ${escapeHtml(ex.good)}</p>
                  <p class="line-through text-rose-600/80 dark:text-rose-400/80">✗ ${escapeHtml(ex.bad)}</p>
                  <p class="text-[var(--text-secondary)]">原因：${escapeHtml(ex.note)}</p>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </article>

        <!-- 3 道保底热身小题 -->
        <div class="card p-5 sm:p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-bold">保底热身 3 小题（全对即点亮“已学会”）</h3>
            <span class="text-xs font-semibold text-teal-700 dark:text-teal-400">${correctQ} / ${totalQ}</span>
          </div>

          <div class="space-y-4">
            ${lesson.miniQuiz
              .map((q, qi) => {
                const picked = answers[qi];
                const isRight = picked === q.answer;
                return `
                <div class="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <p class="text-sm font-semibold leading-relaxed">${qi + 1}. ${escapeHtml(q.question)}</p>
                    ${
                      !isRight
                        ? `<button type="button" data-qhint="${qi}" class="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">💡 提示</button>`
                        : ''
                    }
                  </div>
                  ${
                    hintsShown[qi] && !isRight
                      ? `<p class="rounded-lg bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-200">💡 ${escapeHtml(q.hint)}</p>`
                      : ''
                  }
                  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    ${q.options
                      .map((opt) => {
                        const chosen = picked === opt;
                        const style =
                          chosen && opt === q.answer
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                            : chosen && opt !== q.answer
                              ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-teal-600/50';
                        return `<button type="button" data-qidx="${qi}" data-qopt="${escapeHtml(opt)}" class="min-h-[40px] rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${style}">${escapeHtml(opt)}</button>`;
                      })
                      .join('')}
                  </div>
                  ${
                    picked
                      ? `<p class="text-xs ${isRight ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}">
                          ${isRight ? `✓ 答对了！${escapeHtml(q.explain)}` : `再想想哦：${escapeHtml(q.hint)}`}
                        </p>`
                      : ''
                  }
                </div>`;
              })
              .join('')}
          </div>

          ${
            allCorrect
              ? `
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm">
              <span class="font-bold text-emerald-800 dark:text-emerald-200">🎉 太棒了！你已掌握「${escapeHtml(lesson.title)}」</span>
              <button id="lesson-goto-passage" class="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white">去语篇实战试试 →</button>
            </div>
          `
              : ''
          }
        </div>
      </section>
    `;

    container.querySelector('#lesson-back')?.addEventListener('click', () => {
      activeLesson = null;
      render();
    });

    container.querySelectorAll('[data-qhint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLesson.hintsShown[Number(btn.dataset.qhint)] = true;
        render();
      });
    });

    container.querySelectorAll('[data-qidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLesson.answers[Number(btn.dataset.qidx)] = btn.dataset.qopt;
        render();
      });
    });

    container.querySelector('#lesson-goto-passage')?.addEventListener('click', () => {
      navigate('passages', { initialMode: 'grammar' });
    });
  }

  function render() {
    if (activeStage) {
      renderStageSession();
      return;
    }
    if (activeLesson) {
      renderLessonDetail();
      return;
    }

    const doneStages = store.getCompletedStagesCount();
    const doneLessons = store.getCompletedLessonsCount();

    container.innerHTML = `
      <section class="space-y-4">
        <!-- 顶部鼓励横幅 -->
        <div class="card border-teal-600/30 bg-teal-600/5 p-4 sm:p-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-base font-bold sm:text-lg">🌱 零压力基础夯实站</h2>
              <p class="mt-0.5 text-xs text-[var(--text-secondary)]">
                词汇不熟别慌！先用 2 分钟过 1 关「5 词认读」或看 1 张「口诀微课」，有底气后再刷语篇。
              </p>
            </div>
            <div class="flex gap-2 text-xs font-semibold">
              <span class="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 border border-[var(--border-subtle)]">
                词汇通关 <strong class="text-teal-700 dark:text-teal-300">${doneStages}/${stages.length}</strong>
              </span>
              <span class="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 border border-[var(--border-subtle)]">
                语法学会 <strong class="text-emerald-600 dark:text-emerald-400">${doneLessons}/${grammarLessons.length}</strong>
              </span>
            </div>
          </div>
        </div>

        <!-- 子模块切换 -->
        <div class="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          <button data-ftab="vocab_stages" class="rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
            activeTab === 'vocab_stages' ? 'bg-teal-700 text-white' : 'text-[var(--text-secondary)]'
          }">词汇微闯关（5词/关）</button>
          <button data-ftab="grammar_basics" class="rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
            activeTab === 'grammar_basics' ? 'bg-teal-700 text-white' : 'text-[var(--text-secondary)]'
          }">保底语法微课（${grammarLessons.length}讲）</button>
        </div>

        ${
          activeTab === 'vocab_stages'
            ? `
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            ${stages
              .map((st) => {
                const cleared = store.isStageCompleted(st.id);
                return `
                <button
                  type="button"
                  data-open-stage="${escapeHtml(st.id)}"
                  class="card p-4 text-left transition hover:border-teal-600/50 active:scale-[0.99] space-y-2.5"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold">${escapeHtml(st.title)}</span>
                    <span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      cleared
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                    }">${cleared ? '🏅 已通关' : '约 2 分钟'}</span>
                  </div>
                  <p class="text-xs leading-relaxed text-[var(--text-secondary)]">
                    ${st.words.map((w) => escapeHtml(w.word)).join(' · ')}
                  </p>
                  <div class="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    ${cleared ? '再复习一遍 →' : '先听先认，轻松闯关 →'}
                  </div>
                </button>`;
              })
              .join('')}
          </div>
        `
            : `
          <div class="grid gap-3 sm:grid-cols-2">
            ${grammarLessons
              .map((lesson, idx) => {
                const done = store.isLessonCompleted(lesson.id);
                return `
                <button
                  type="button"
                  data-open-lesson="${escapeHtml(lesson.id)}"
                  class="card p-4 text-left transition hover:border-teal-600/50 active:scale-[0.99] space-y-2"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-bold">${idx + 1}. ${escapeHtml(lesson.title)}</span>
                    <span class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      done
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }">${done ? '✓ 已学会' : escapeHtml(lesson.estimatedMin)}</span>
                  </div>
                  <p class="text-xs leading-relaxed text-[var(--text-secondary)]">
                    ${escapeHtml(lesson.mantra)}
                  </p>
                  <div class="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    看口诀 + 做 3 道保底小题 →
                  </div>
                </button>`;
              })
              .join('')}
          </div>
        `
        }
      </section>
    `;

    container.querySelectorAll('[data-ftab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.ftab;
        render();
      });
    });

    container.querySelectorAll('[data-open-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = stages.find((st) => st.id === btn.dataset.openStage);
        if (found) openStage(found);
      });
    });

    container.querySelectorAll('[data-open-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = grammarLessons.find((l) => l.id === btn.dataset.openLesson);
        if (found) {
          activeLesson = { lesson: found, answers: {}, hintsShown: {} };
          render();
        }
      });
    });
  }

  render();
  return () => {};
}
