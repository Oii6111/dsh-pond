// 摘取上游的纯函数和数据，文件来源与许可证见 SOURCES.txt。
// dsh-almanac · lib/fortune-daily.js / lib/fortune-core.js
/** FNV-1a 32 位字符串散列——把 (日期|生肖|问题) 压成种子。 */
export function hashSeed(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    // 无符号化，避免 JS 位运算的负数干扰。
    return hash >>> 0;
}
/** mulberry32：小型确定性 PRNG，同一种子产生完全一致的序列。 */
export function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * 签文记录 → 输出形状。
 *
 * 主要做两件事：
 *   1. items 从对象转成有序的键值对数组（保持数据文件里的书写顺序）
 *   2. poem 在数据文件里是「，」连接的整行，按句拆回数组，便于逐句渲染
 */
export function toSignOut(record) {
    const items = Object.entries(record.items ?? {}).map(([key, value]) => ({ key, value }));
    return {
        number: record.id,
        title: record.title,
        level: record.level ?? '',
        poem: (record.poem ?? '').split('，'),
        gloss: record.gloss ?? '',
        xiang: record.xiang ?? '',
        items,
    };
}
/**
 * 抽一支签。
 *
 * 种子规则与工具保持一致：
 *   · 显式传 seed → 用它（同一 seed 永远抽到同一支，便于复现）
 *   · 不传 → `Date.now() ^ hashSeed(question)`，即"真随机 + 问题参与"
 *
 * @param signs 签库（100 条），由调用方提供：服务端从文件读，客户端从打包的 JSON 来
 * @param question 所问之事，可不填
 * @param seedInput 指定种子，可不填
 */
export function pickSign(signs, question, seedInput) {
    let seed;
    if (seedInput !== undefined) {
        if (!Number.isInteger(seedInput) || seedInput < 0) {
            throw new Error('seed must be a non-negative integer');
        }
        seed = seedInput;
    }
    else {
        seed = (Date.now() ^ hashSeed(question ?? '')) >>> 0;
    }
    if (signs.length === 0)
        throw new Error('sign library is empty');
    const rand = mulberry32(seed);
    const index = Math.floor(rand() * signs.length);
    const bounded = Math.min(Math.max(index, 0), signs.length - 1);
    return { sign: toSignOut(signs[bounded]), seed };
}

// dsh-fish-travel · atlas.js
export const stops={泉州:[118.67,24.87],芜湖:[118.38,31.34],北京:[116.4,39.9],天津:[117.2,39.12],秦皇岛:[119.6,39.94],大同:[113.3,40.1],呼伦贝尔:[119.7,49.2],大连:[121.6,38.9],延边:[129.5,42.9],哈尔滨:[126.63,45.75],上海:[121.47,31.23],苏州:[120.6,31.3],杭州:[120.1,30.25],厦门:[118.1,24.48],上饶:[117.9,28.4],青岛:[120.4,36.1],洛阳:[112.45,34.6],武汉:[114.3,30.6],张家界:[110.47,29.1],广州:[113.26,23.13],桂林:[110.3,25.28],三亚:[109.5,18.25],重庆:[106.5,29.5],甘孜:[100,31.6],黔东南:[108,26.6],大理:[100.2,25.6],拉萨:[91.1,29.65],西安:[108.9,34.3],敦煌:[94.6,40.1],海北:[100.9,36.95],中卫:[105.2,37.5],阿勒泰:[88.1,47.85],香港:[114.16,22.3],澳门:[113.54,22.2],南投:[120.7,23.9],成都:[104.1,30.7],福州:[119.3,26.08],南京:[118.8,32.06],深圳:[114.06,22.55],长沙:[112.9,28.2],昆明:[102.7,25.04]}
export function km([lng,lat],[u,v]) {
  const rad = Math.PI / 180
  return Math.round(12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((lat-v)*rad/2)**2+Math.cos(lat*rad)*Math.cos(v*rad)*Math.sin((lng-u)*rad/2)**2))))
}
