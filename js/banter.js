// 電腦對手的嗆聲、回嘴和慶生。{n} 會換成對方的名字。
import { secure, pick, shuffle } from './rng.js';

const TAUNT = {
  congrats: ['恭喜{n}！太厲害了！', '恭喜恭喜，{n}實至名歸！', '{n}好強，請收我為徒！', '恭喜{n}！今天的主角就是你！', '輸得心服口服，恭喜{n}！'],
  bust: ['{n}爆掉啦！', '{n}，數學要多練喔！'], point: ['就決定是你了，{n}！', '{n}，換你頭痛囉！'], liar: ['{n}，你眼神飄了一下喔！', '想騙我？{n}還早得很！'],
  rent: ['{n}，謝謝惠顧，歡迎再來！', '{n}又來送錢啦？', '感謝{n}贊助我的晚餐！', '{n}，要不要辦一張會員卡？'],
  draw: ['{n}，牌多熱鬧嘛！', '{n}慢慢抽，我不急～', '送你的，{n}，不用謝！'],
  skip: ['{n}先休息一下吧！', '{n}，下一輪再見囉！'],
  bomb: ['{n}，這樣就沒招了？', '轟！{n}接得住嗎？', '{n}，你的牌還有睡醒嗎？'],
  jail: ['{n}在裡面要乖喔！', '哈哈，{n}被抓去關了！', '{n}，幫你送便當！'],
  broke: ['{n}破產啦？借你十塊錢！', '{n}，下次記得記帳！'],
  last: ['{n}快出完了，大家小心！', '不能讓{n}贏啊！'],
  birthday: ['{n}生日快樂！紅包拿去！', '祝{n}生日快樂，牌運不要太好！', '{n}又老一歲啦，生日快樂！'],
  win: ['{n}，承讓承讓！', '這就是實力，{n}學著點！', '{n}，再來一局也是一樣啦！'],
};
const REPLY = {
  bust: ['{n}你給我等著！', '我是故意讓你的，{n}！'], point: ['{n}幹嘛點我啦！', '{n}，我記住你了！'], liar: ['{n}你很會看喔！', '下次換我抓你，{n}！'],
  rent: ['{n}你給我記住！', '這也太貴了吧，{n}！', '下次換你付，{n}！'],
  draw: ['{n}，我會還你的！', '牌多才有選擇，{n}懂不懂！'], skip: ['{n}你很過分耶！', '等我回來你就慘了，{n}！'],
  bomb: ['{n}，好牌用完了吧？', '我只是讓你的，{n}！'], jail: ['裡面有冷氣，{n}羨慕嗎？', '我是進來休息的，{n}！'],
  broke: ['{n}，我十年後再來！', '嗚嗚，{n}欺負人！'], last: ['來不及啦，{n}！', '{n}，你擋得住我嗎？'],
  birthday: ['謝謝{n}！今天我最大！', '{n}最好了，蛋糕分你一塊！'], win: ['{n}只是運氣好！', '不算不算，{n}再來一局！'],
};
const say = (list, name) => pick(list, secure).replaceAll('{n}', name);

// 回傳 [{seat, txt, at}]。hit = {k, by, to}；只有電腦會自動講話，真人用表情訊息
export function banter(hit, seats, auto) {
  const { k, to } = hit, name = i => seats[i].name, free = seats.map((_, i) => i).filter(i => auto(seats[i]) && i !== to);
  if (k === 'congrats') {
    const lines = shuffle(TAUNT.congrats, secure);
    return free.slice(0, 3).map((i, x) => ({ seat: i, txt: lines[x].replaceAll('{n}', name(to)), at: 700 + x * 2600 }));
  }
  if (k === 'birthday') {
    const out = free.map((i, x) => ({ seat: i, txt: say(TAUNT.birthday, name(to)), at: 600 + x * 2300 }));
    if (auto(seats[to]) && seats.length > 1) out.push({ seat: to, txt: say(REPLY.birthday, name(hit.by ?? (to + 1) % seats.length)), at: 600 + free.length * 2300 });
    return out;
  }
  const by = hit.by ?? (free.length ? pick(free, secure) : (to + 1) % seats.length);
  if (by === to || secure() > (k === 'win' || k === 'broke' ? 1 : 0.6)) return [];
  const out = [];
  if (auto(seats[by])) out.push({ seat: by, txt: say(TAUNT[k], name(to)), at: 700 });
  if (auto(seats[to]) && secure() < (out.length ? 0.6 : 0.9)) out.push({ seat: to, txt: say(REPLY[k], name(by)), at: out.length ? 2700 : 700 });
  return out;
}
