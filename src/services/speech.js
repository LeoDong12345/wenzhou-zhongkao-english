/**
 * 语音朗读与音频跟读服务（优先使用 Google 英语语音）
 * 播放优先级：
 * 1. JSON 中指定的外置音频 URL（audioUrl）
 * 2. 浏览器内置 Google 英语语音（Google UK English Female/Male / Google US English）
 * 3. 非 Chrome 浏览器（如 Safari）尝试 Google TTS 音频流，失败时自动降级为系统英语语音
 */
let currentAudio = null;
let cachedVoices = [];

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function refreshVoices() {
  if (!isSpeechSupported()) return [];
  const list = window.speechSynthesis.getVoices();
  if (list && list.length > 0) {
    cachedVoices = list;
  }
  return cachedVoices;
}

if (isSpeechSupported()) {
  refreshVoices();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  } else {
    window.speechSynthesis.onvoiceschanged = refreshVoices;
  }
}

/**
 * 优先匹配 Google 英语语音（默认偏英音，适配浙江中考听力）
 */
export function pickPreferredGoogleVoice(preferredLang = 'en-GB') {
  const voices = refreshVoices();
  if (!voices.length) return { voice: null, isGoogle: false };

  const isEn = (v) => /^en(-|_)/i.test(v.lang || '');
  const isGoogle = (v) => /google/i.test(v.name || '');

  // 1. 精确匹配 Google + 目标口音（如 Google UK English Female / Male）
  const exactGoogle =
    voices.find((v) => isGoogle(v) && (v.lang || '').toLowerCase() === preferredLang.toLowerCase()) ||
    voices.find((v) => isGoogle(v) && preferredLang.startsWith('en-GB') && /UK/i.test(v.name || ''));
  if (exactGoogle) return { voice: exactGoogle, isGoogle: true };

  // 2. 任意 Google 英语语音（如 Google US English）
  const anyGoogleEn = voices.find((v) => isGoogle(v) && isEn(v));
  if (anyGoogleEn) return { voice: anyGoogleEn, isGoogle: true };

  // 3. 系统英语语音兜底
  const fallbackEn =
    voices.find((v) => (v.lang || '').toLowerCase() === preferredLang.toLowerCase()) ||
    voices.find((v) => isEn(v)) ||
    null;

  return { voice: fallbackEn, isGoogle: false };
}

export function stopSpeaking() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

function speakWithSynthesis(text, { voice, lang = 'en-GB', rate = 0.92 }) {
  if (!isSpeechSupported() || !text) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || lang;
  } else {
    utterance.lang = lang;
  }
  utterance.rate = rate;
  window.speechSynthesis.speak(utterance);
  return true;
}

export function speakText(text, { audioUrl = null, lang = 'en-GB', rate = 0.92 } = {}) {
  stopSpeaking();
  const cleanText = String(text || '').trim();
  if (!cleanText) return false;

  // 1. 优先播放自定义外置音频
  if (audioUrl) {
    currentAudio = new Audio(audioUrl);
    currentAudio.play().catch(() => {});
    return true;
  }

  // 2. 优先使用浏览器内置 Google 语音（Chrome / Edge / Android 等零延迟）
  const { voice, isGoogle } = pickPreferredGoogleVoice(lang);
  if (isGoogle && voice) {
    return speakWithSynthesis(cleanText, { voice, lang, rate });
  }

  // 3. 若当前浏览器无内置 Google 语音（如 Safari），尝试 Google TTS 音频流，失败自动回退本地语音
  if (cleanText.length <= 200) {
    const tl = lang.toLowerCase().startsWith('en-us') ? 'en-US' : 'en-GB';
    const googleTtsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
      tl
    )}&q=${encodeURIComponent(cleanText)}`;

    const audio = new Audio(googleTtsUrl);
    audio.playbackRate = rate;
    currentAudio = audio;

    let fellBack = false;
    const fallback = () => {
      if (fellBack) return;
      fellBack = true;
      if (currentAudio === audio) currentAudio = null;
      speakWithSynthesis(cleanText, { voice, lang, rate });
    };

    audio.onerror = fallback;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(fallback);
    }
    return true;
  }

  return speakWithSynthesis(cleanText, { voice, lang, rate });
}
