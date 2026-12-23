import { getTodayKey } from '../utils/dom.js';

const STORAGE_PREFIX = 'zk_prep_v1::';
const THEME_KEY = 'zk_prep_theme';

function createInitialState() {
  return {
    version: 1,
    vocabStatus: {}, // { [vocabId]: { level: 'known'|'fuzzy'|'unknown', wrongCount: number, lastSeen: 'YYYY-MM-DD' } }
    passageMistakes: {}, // { [key]: { key, passageId, blankIndex, mode, grammarTag, lastWrongAnswer, correctAnswer, wrongCount, resolved, updatedAt } }
    dailyLog: {}, // { ['YYYY-MM-DD']: { vocabReviewed: number, formsDrilled: number, passagesCompleted: number, mistakesFixed: number } }
    completedStages: [], // ['stage_1', ...] 基础词汇 5 词微闯关通关记录
    completedLessons: [], // ['g_articles', ...] 保底语法微课通关记录
  };
}

class StudyStore {
  constructor(subject = 'english') {
    this.subject = subject;
    this.state = this._load();
    this.listeners = new Set();
  }

  get storageKey() {
    return `${STORAGE_PREFIX}${this.subject}`;
  }

  _load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      return {
        ...createInitialState(),
        ...parsed,
        vocabStatus: parsed.vocabStatus || {},
        passageMistakes: parsed.passageMistakes || {},
        dailyLog: parsed.dailyLog || {},
        completedStages: Array.isArray(parsed.completedStages) ? parsed.completedStages : [],
        completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      };
    } catch {
      return createInitialState();
    }
  }

  _save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (err) {
      console.error('保存 localStorage 失败:', err);
    }
    this.listeners.forEach((fn) => fn(this.state));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _ensureToday() {
    const today = getTodayKey();
    if (!this.state.dailyLog[today]) {
      this.state.dailyLog[today] = {
        vocabReviewed: 0,
        formsDrilled: 0,
        passagesCompleted: 0,
        mistakesFixed: 0,
      };
    }
    return this.state.dailyLog[today];
  }

  getTodayLog() {
    const today = getTodayKey();
    return (
      this.state.dailyLog[today] || {
        vocabReviewed: 0,
        formsDrilled: 0,
        passagesCompleted: 0,
        mistakesFixed: 0,
      }
    );
  }

  getVocabStatus(vocabId) {
    return this.state.vocabStatus[vocabId] || null;
  }

  setVocabLevel(vocabId, level) {
    const prev = this.state.vocabStatus[vocabId];
    const today = getTodayKey();
    const isMistake = level === 'fuzzy' || level === 'unknown';
    const wasMistake = prev && (prev.level === 'fuzzy' || prev.level === 'unknown');

    this.state.vocabStatus[vocabId] = {
      level,
      wrongCount: (prev?.wrongCount || 0) + (isMistake ? 1 : 0),
      lastSeen: today,
    };

    const log = this._ensureToday();
    log.vocabReviewed += 1;
    if (wasMistake && level === 'known') {
      log.mistakesFixed += 1;
    }
    this._save();
  }

  recordFormDrillResult(vocabId, isCorrect) {
    const log = this._ensureToday();
    log.formsDrilled += 1;
    if (!isCorrect) {
      const prev = this.state.vocabStatus[vocabId];
      this.state.vocabStatus[vocabId] = {
        level: 'fuzzy',
        wrongCount: (prev?.wrongCount || 0) + 1,
        lastSeen: getTodayKey(),
      };
    } else {
      const prev = this.state.vocabStatus[vocabId];
      if (prev && (prev.level === 'fuzzy' || prev.level === 'unknown')) {
        log.mistakesFixed += 1;
      }
    }
    this._save();
  }

  recordPassageSubmission({ passageId, mode, results }) {
    const today = getTodayKey();
    const log = this._ensureToday();
    log.passagesCompleted += 1;

    results.forEach((item) => {
      const key = `${passageId}::${item.blankIndex}::${mode}`;
      if (!item.isCorrect) {
        const prev = this.state.passageMistakes[key];
        this.state.passageMistakes[key] = {
          key,
          passageId,
          blankIndex: item.blankIndex,
          mode,
          grammarTag: item.grammarTag || '综合考点',
          lastWrongAnswer: item.userAnswer || '（未填）',
          correctAnswer: item.correctAnswer,
          wrongCount: (prev?.wrongCount || 0) + 1,
          resolved: false,
          updatedAt: today,
        };
      } else if (this.state.passageMistakes[key] && !this.state.passageMistakes[key].resolved) {
        this.state.passageMistakes[key].resolved = true;
        this.state.passageMistakes[key].updatedAt = today;
        log.mistakesFixed += 1;
      }
    });

    this._save();
  }

  resolvePassageMistake(key) {
    const entry = this.state.passageMistakes[key];
    if (entry && !entry.resolved) {
      entry.resolved = true;
      entry.updatedAt = getTodayKey();
      this._ensureToday().mistakesFixed += 1;
      this._save();
    }
  }

  getActiveMistakeVocabIds() {
    return Object.entries(this.state.vocabStatus)
      .filter(([, v]) => v.level === 'fuzzy' || v.level === 'unknown')
      .sort((a, b) => (b[1].wrongCount || 0) - (a[1].wrongCount || 0))
      .map(([id]) => id);
  }

  getKnownVocabCount() {
    return Object.values(this.state.vocabStatus).filter((v) => v.level === 'known').length;
  }

  getActivePassageMistakes() {
    return Object.values(this.state.passageMistakes)
      .filter((m) => !m.resolved)
      .sort((a, b) => (b.wrongCount || 0) - (a.wrongCount || 0));
  }

  getTotalPendingMistakesCount() {
    return this.getActiveMistakeVocabIds().length + this.getActivePassageMistakes().length;
  }

  getGrammarTagDistribution() {
    const counts = {};
    Object.values(this.state.passageMistakes).forEach((m) => {
      if (!m.resolved) {
        const tag = m.grammarTag || '其他考点';
        counts[tag] = (counts[tag] || 0) + (m.wrongCount || 1);
      }
    });
    return Object.entries(counts)
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }

  markStageCompleted(stageId) {
    if (!this.state.completedStages.includes(stageId)) {
      this.state.completedStages.push(stageId);
    }
    this._ensureToday().vocabReviewed += 5;
    this._save();
  }

  isStageCompleted(stageId) {
    return this.state.completedStages.includes(stageId);
  }

  getCompletedStagesCount() {
    return this.state.completedStages.length;
  }

  markLessonCompleted(lessonId) {
    if (!this.state.completedLessons.includes(lessonId)) {
      this.state.completedLessons.push(lessonId);
    }
    this._save();
  }

  isLessonCompleted(lessonId) {
    return this.state.completedLessons.includes(lessonId);
  }

  getCompletedLessonsCount() {
    return this.state.completedLessons.length;
  }

  exportBackup() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        subject: this.subject,
        data: this.state,
      },
      null,
      2
    );
  }

  importBackup(rawJson) {
    const parsed = JSON.parse(rawJson);
    const payload = parsed.data || parsed;
    if (!payload || typeof payload !== 'object' || payload.version !== 1) {
      throw new Error('备份文件格式不匹配（缺少 version: 1）');
    }
    this.state = {
      ...createInitialState(),
      ...payload,
      vocabStatus: payload.vocabStatus || {},
      passageMistakes: payload.passageMistakes || {},
      dailyLog: payload.dailyLog || {},
      completedStages: Array.isArray(payload.completedStages) ? payload.completedStages : [],
      completedLessons: Array.isArray(payload.completedLessons) ? payload.completedLessons : [],
    };
    this._save();
  }

  resetAll() {
    this.state = createInitialState();
    this._save();
  }
}

export function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

export function applyTheme(theme) {
  const html = document.documentElement;
  const isDark = theme === 'dark';
  html.classList.toggle('dark', isDark);
  localStorage.setItem(THEME_KEY, theme);

  const icon = document.getElementById('theme-icon');
  if (icon) icon.textContent = isDark ? '☀️' : '🌙';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#11151B' : '#F7F6F2');
}

export function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  applyTheme(isDark ? 'light' : 'dark');
}

export const store = new StudyStore('english');
