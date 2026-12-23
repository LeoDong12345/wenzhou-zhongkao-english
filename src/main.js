import './styles/main.css';
import { initTheme, toggleTheme, store } from './core/store.js';
import { loadSubjectData } from './core/dataLoader.js';
import { stopSpeaking } from './services/speech.js';
import { mountFoundationView } from './modules/learn/FoundationView.js';
import { mountChunkSphereView } from './modules/chunks/ChunkSphereView.js';
import { mountVocabView } from './modules/vocab/VocabView.js';
import { mountPassageView } from './modules/passages/PassageView.js';
import { mountStatsView } from './modules/stats/StatsView.js';

const VALID_ROUTES = ['learn', 'chunks', 'vocab', 'passages', 'stats'];

let appData = null;
let currentRoute = 'learn';
let currentCleanup = null;

function updateNavUI() {
  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.route === currentRoute);
  });

  const pendingCount = store.getTotalPendingMistakesCount();
  ['nav-badge-desktop', 'nav-badge-mobile'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (pendingCount > 0) {
      el.textContent = pendingCount > 99 ? '99+' : String(pendingCount);
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  });
}

function navigate(route, params = {}) {
  const target = VALID_ROUTES.includes(route) ? route : 'learn';
  currentRoute = target;
  if (window.location.hash !== `#${target}`) {
    window.history.replaceState(null, '', `#${target}`);
  }

  stopSpeaking();
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }

  updateNavUI();

  const main = document.getElementById('main-content');
  if (!main || !appData) return;

  if (target === 'learn') {
    currentCleanup = mountFoundationView(main, {
      vocabItems: appData.vocabItems,
      grammarLessons: appData.grammarLessons || [],
      navigate,
    });
  } else if (target === 'chunks') {
    currentCleanup = mountChunkSphereView(main, {
      chunkLessons: appData.chunkLessons || [],
    });
  } else if (target === 'vocab') {
    currentCleanup = mountVocabView(main, {
      vocabItems: appData.vocabItems,
      initialFilter: params.initialFilter || 'all',
      initialSubMode: params.initialSubMode || 'cards',
    });
  } else if (target === 'passages') {
    currentCleanup = mountPassageView(main, {
      passages: appData.passages,
      vocabMap: appData.vocabMap,
      initialPassageId: params.initialPassageId || null,
      initialMode: params.initialMode || 'cloze',
    });
  } else if (target === 'stats') {
    currentCleanup = mountStatsView(main, {
      vocabItems: appData.vocabItems,
      vocabMap: appData.vocabMap,
      passageMap: appData.passageMap,
      navigate,
    });
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function bootstrap() {
  initTheme();

  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);

  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  store.subscribe(updateNavUI);

  window.addEventListener('hashchange', () => {
    const hashRoute = window.location.hash.replace(/^#/, '');
    if (VALID_ROUTES.includes(hashRoute) && hashRoute !== currentRoute) {
      navigate(hashRoute);
    }
  });

  try {
    appData = await loadSubjectData();
    const titleEl = document.getElementById('app-title');
    const subEl = document.getElementById('app-subtitle');
    if (titleEl && appData.subject?.name) titleEl.textContent = appData.subject.name;
    if (subEl && appData.subject?.subtitle) subEl.textContent = appData.subject.subtitle;

    const initialHash = window.location.hash.replace(/^#/, '');
    navigate(VALID_ROUTES.includes(initialHash) ? initialHash : 'learn');
  } catch (err) {
    const main = document.getElementById('main-content');
    if (main) {
      main.innerHTML = `
        <div class="card p-6 text-center space-y-2">
          <p class="text-sm font-bold text-rose-600">题库加载失败</p>
          <p class="text-xs text-[var(--text-secondary)]">${err.message}</p>
        </div>
      `;
    }
  }
}

bootstrap();
