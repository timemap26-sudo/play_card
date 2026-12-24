// 對手語音：用裝置內建的語音合成唸出對白，每個角色的音高和語速固定、各不相同。
let on = false, unlocked = false;
const tts = window.speechSynthesis;
const pickVoice = () => {
  const zh = (tts?.getVoices() || []).filter(v => /^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang));
  const score = v => (/TW|Hant/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0); // 優先用裝置內的聲音，不必送到網路
  return zh.sort((a, b) => score(b) - score(a))[0];
};
tts?.getVoices();
export const supported = () => !!tts;
export const missing = () => !!tts?.getVoices().length && !pickVoice();
export function setVoice(v) { on = v; if (!v) tts?.cancel(); }
// 手機瀏覽器要在使用者點擊時先出聲一次，之後才准自動講話
export function unlock() {
  if (!on || unlocked || !tts) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  tts.speak(u);
}
export function speak(txt, av = 0) {
  if (!on || !tts || document.hidden) return;
  if (tts.pending) tts.cancel(); // 講不完就跳到最新的一句
  const u = new SpeechSynthesisUtterance(txt.replace(/[～…]/g, '')), v = pickVoice();
  u.lang = v?.lang || 'zh-TW';
  if (v) u.voice = v;
  u.pitch = 0.6 + (av % 13) / 10;
  u.rate = 1 + ((av >>> 5) % 5) * 0.07;
  tts.speak(u);
}
export const hush = () => tts?.cancel();
