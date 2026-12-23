/**
 * 语音朗读与音频跟读预留服务
 * 优先播放 JSON 中配置的外置音频 URL；未配置时自动降级为浏览器内置 Web Speech API
 */
let currentAudio = null;

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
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

export function speakText(text, { audioUrl = null, lang = 'en-GB', rate = 0.92 } = {}) {
  stopSpeaking();

  if (audioUrl) {
    currentAudio = new Audio(audioUrl);
    currentAudio.play().catch(() => {});
    return true;
  }

  if (!isSpeechSupported() || !text) return false;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = rate;
  window.speechSynthesis.speak(utterance);
  return true;
}
