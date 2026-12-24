// 八字與易經的資料。命盤是隨機抽的，干支搭配依正規排法；喜用神用最簡化的「缺什麼補什麼」。純娛樂。
import { pick } from './rng.js';

export const STEMS = [...'甲乙丙丁戊己庚辛壬癸'], BRANCHES = [...'子丑寅卯辰巳午未申酉戌亥'], ZODIAC = [...'鼠牛虎兔龍蛇馬羊猴雞狗豬'];
export const ELEMENTS = [...'木火土金水'];
const BRANCH_EL = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4];
export const stemEl = s => s >> 1;
export const gz = i => STEMS[i % 10] + BRANCHES[i % 12];
// 五行關係：0 生 1、1 生 2……；0 剋 2、1 剋 3……
export const feeds = (a, b) => (a + 1) % 5 === b;
export const beatsEl = (a, b) => (a + 2) % 5 === b;

export function chart(r) {
  const n = k => Math.floor(r() * k), y = n(60), d = n(60), m = n(12), h = n(12);
  const pillars = [
    [y % 10, y % 12],
    [((y % 5) * 2 + 2 + m) % 10, (m + 2) % 12], // 五虎遁：甲己年的寅月是丙寅
    [d % 10, d % 12],
    [((d % 5) * 2 + h) % 10, h],                // 五鼠遁：甲己日的子時是甲子
  ];
  const count = Array(5).fill(0);
  pillars.forEach(([s, b]) => { count[stemEl(s)]++; count[BRANCH_EL[b]]++; });
  const day = stemEl(pillars[2][0]), low = Math.min(...count), mom = (day + 4) % 5;
  return { pillars, count, day, like: count[mom] === low ? mom : count.indexOf(low) };
}

// 八卦的三爻由下往上，1 是陽爻
const TRI = { 乾: '111', 兌: '110', 離: '101', 震: '100', 巽: '011', 坎: '010', 艮: '001', 坤: '000' };
const IMG = { 乾: '天', 兌: '澤', 離: '火', 震: '雷', 巽: '風', 坎: '水', 艮: '山', 坤: '地' };
// 上卦 下卦 卦名 白話 效果（數字是錢；其他見 rich.js 的 FX）
export const HEX = `乾乾乾 氣勢正旺 200
坤坤坤 厚實得人緣 120
坎震屯 萬事起頭難 -60
艮坎蒙 繳學費長知識 -80
坎乾需 耐心等到飯局 80
乾坎訟 吵架傷荷包 -120
坤坎師 帶隊出征 f2
坎坤比 朋友來相挺 birth
巽乾小畜 小有積蓄 80
乾兌履 踩到老虎尾巴 -70
坤乾泰 通體順暢 200
乾坤否 諸事不順 -150
乾離同人 志同道合 120
離乾大有 大豐收 250
坤艮謙 謙虛有好報 100
震坤豫 開心出遊 f2
兌震隨 跟著感覺走 f2
艮巽蠱 整修老屋 -100
坤兌臨 貴人來了 pass
巽坤觀 先看再說 60
離震噬嗑 硬骨頭啃下來 90
艮離賁 門面翻新 up
艮坤剝 牆皮剝落 -120
坤震復 重新出發 home
乾震无妄 飛來小意外 -80
艮乾大畜 存了一大筆 180
艮震頤 吃飽再說 -50
兌巽大過 擔子太重 -130
坎坎坎 掉進坑裡 jail
離離離 前途光明 150
兌艮咸 心有靈犀 100
震巽恆 持之以恆 110
乾艮遯 先退一步 b3
震乾大壯 衝勁十足 f2
離坤晉 升官加薪 160
坤離明夷 暫時低調 -90
巽離家人 家和萬事興 120
離兌睽 意見不合 -60
坎艮蹇 路不好走 b3
震坎解 困難解開 pass
艮兌損 先捨後得 -70
巽震益 好處上門 up
兌乾夬 當機立斷 90
乾巽姤 不期而遇 70
兌坤萃 大家聚一聚 treat
坤巽升 步步高升 up
兌坎困 暫時卡關 jail
坎巽井 源源不絕 100
兌離革 改頭換面 up
離巽鼎 食神上身 150
震震震 嚇了一跳 -60
艮艮艮 停下來想想 b3
巽艮漸 慢慢變好 90
震兌歸妹 包個紅包 treat
震離豐 生日大豐收 birth
離艮旅 出門旅行 f2
巽巽巽 順風而行 f2
兌兌兌 好友同樂 birth
巽坎渙 錢財散一散 -80
坎兌節 省到就是賺到 80
巽兌中孚 誠信帶來生意 130
震艮小過 小小超支 -50
坎離既濟 大功告成 150
離坎未濟 還差一點點 -50`.split('\n').map((l, i) => {
  const [head, text, fx] = l.split(' '), up = head[0], low = head[1], name = head.slice(2);
  return { no: i + 1, name, full: up === low ? `${up}為${IMG[up]}` : IMG[up] + IMG[low] + name, lines: TRI[low] + TRI[up], text, fx: Number.isNaN(+fx) ? fx : +fx };
});
const byLines = Object.fromEntries(HEX.map((h, i) => [h.lines, i]));

// 三枚銅錢擲六次：6 老陰、7 少陽、8 少陰、9 老陽；老的會變。動四爻以上看變卦，否則看本卦
export function cast(r) {
  const v = Array.from({ length: 6 }, () => [0, 0, 0].reduce(t => t + (r() < 0.5 ? 2 : 3), 0));
  const a = byLines[v.map(x => x % 2).join('')], b = byLines[v.map(x => (x === 6 ? 1 : x === 9 ? 0 : x % 2)).join('')];
  const moving = v.flatMap((x, i) => (x === 6 || x === 9 ? [i] : []));
  return { from: a, to: b, moving, use: moving.length >= 4 ? b : a };
}
const SHOPS = [['茶園', '竹林', '書院', '藥草鋪', '木雕坊'], ['香爐坊', '燈籠鋪', '紅磚窯', '日光廟', '烽火台'], ['陶藝館', '米倉', '土地廟', '山神廟', '玉石鋪'], ['銅錢莊', '鐘樓', '銀樓', '羅盤鋪', '打鐵鋪'], ['龍宮', '溫泉', '水墨坊', '渡船頭', '荷花池']];
export const shops = r => SHOPS.flatMap(list => { const a = [...list]; return [0, 1, 2].map(() => a.splice(a.indexOf(pick(a, r)), 1)[0]); });
