/**
 * 内蔵ゴルフコースデータベース（OUT 1-9H / IN 10-18H 各ホールPar）
 * 検索しやすいようにエリア・読みがな・通称（aliases）を保持
 */
window.GolfCourses = (function () {
  const BUILTIN_COURSES = [
    {
      id: 'komagawa-cc',
      name: '高麗川カントリークラブ',
      prefecture: '埼玉県',
      aliases: ['こまがわ', '高麗川カントリー', 'komagawa', '日高'],
      out: [4, 4, 5, 3, 4, 4, 3, 4, 5],
      in: [4, 3, 4, 5, 4, 4, 3, 5, 4]
    },
    {
      id: 'taiheiyo-minori',
      name: '太平洋クラブ 美野里コース',
      prefecture: '茨城県',
      aliases: ['みのり', '美野里', 'たいへいよう', '太平洋ゴルフみのり', 'minori', 'TOTOジャパンクラシック'],
      out: [4, 5, 3, 4, 4, 4, 4, 3, 5],
      in: [4, 4, 5, 3, 4, 4, 3, 5, 4]
    },
    {
      id: 'taiheiyo-karuizawa-asama',
      name: '太平洋クラブ 軽井沢リゾート 浅間コース',
      prefecture: '群馬県',
      aliases: ['かるいざわ', 'あさま', 'たいへいよう', '太平洋ゴルフ軽井沢', '軽井沢リゾート', 'asama'],
      out: [4, 4, 3, 4, 5, 4, 4, 5, 3],
      in: [4, 3, 5, 4, 3, 4, 5, 4, 4]
    },
    {
      id: 'taiheiyo-karuizawa-shirakaba',
      name: '太平洋クラブ 軽井沢リゾート 白樺コース',
      prefecture: '群馬県',
      aliases: ['かるいざわ', 'しらかば', 'たいへいよう', '太平洋ゴルフ軽井沢', '軽井沢リゾート', 'shirakaba'],
      out: [4, 4, 3, 5, 3, 4, 5, 3, 5],
      in: [5, 3, 4, 3, 4, 5, 4, 4, 4]
    },
    {
      id: 'taiheiyo-gotemba',
      name: '太平洋クラブ 御殿場コース',
      prefecture: '静岡県',
      aliases: ['ごてんば', 'たいへいよう', 'gotemba', '三井住友VISA'],
      out: [4, 4, 5, 3, 4, 5, 3, 4, 4],
      in: [4, 5, 4, 3, 4, 4, 4, 3, 5]
    },
    {
      id: 'fujizakura-cc',
      name: '富士桜カントリー倶楽部',
      prefecture: '山梨県',
      aliases: ['ふじざくら', 'fujizakura', 'フジサンケイ'],
      out: [4, 3, 5, 3, 5, 5, 3, 4, 4],
      in: [4, 4, 4, 3, 4, 5, 3, 5, 4]
    },
    {
      id: 'kawana-fuji',
      name: '川奈ホテルゴルフコース 富士コース',
      prefecture: '静岡県',
      aliases: ['かわな', 'ふじ', 'kawana', 'フジサンケイレディス'],
      out: [4, 4, 5, 5, 3, 4, 4, 3, 4],
      in: [3, 5, 4, 4, 4, 5, 3, 4, 4]
    },
    {
      id: 'kasumigaseki-east',
      name: '霞ヶ関カンツリー倶楽部 東コース',
      prefecture: '埼玉県',
      aliases: ['かすみがせき', 'kasumigaseki', 'オリンピック'],
      out: [4, 4, 4, 3, 5, 4, 3, 5, 4],
      in: [3, 4, 4, 4, 5, 4, 3, 4, 4]
    },
    {
      id: 'karuizawa72-north',
      name: '軽井沢72ゴルフ 北コース',
      prefecture: '長野県',
      aliases: ['かるいざわ', 'karuizawa', 'NEC軽井沢'],
      out: [4, 5, 3, 4, 4, 4, 4, 3, 5],
      in: [4, 4, 3, 5, 4, 4, 5, 3, 4]
    },
    {
      id: 'phoenix-cc',
      name: 'フェニックスカントリークラブ（高千穂・住吉）',
      prefecture: '宮崎県',
      aliases: ['ふぇにっくす', 'phoenix', 'ダンロップフェニックス', '高千穂', '住吉'],
      out: [4, 4, 3, 4, 4, 3, 5, 4, 4],
      in: [5, 3, 4, 4, 4, 4, 4, 3, 5]
    },
    {
      id: 'shishido-west',
      name: '宍戸ヒルズカントリークラブ 西コース',
      prefecture: '茨城県',
      aliases: ['ししど', 'shishido', '日本ゴルフツアー選手権'],
      out: [4, 5, 3, 4, 4, 5, 3, 4, 4],
      in: [5, 4, 4, 3, 4, 5, 3, 4, 4]
    },
    {
      id: 'oarai-gc',
      name: '大洗ゴルフ倶楽部',
      prefecture: '茨城県',
      aliases: ['おおあらい', 'oarai', '井上誠一'],
      out: [4, 5, 4, 3, 4, 4, 5, 3, 4],
      in: [5, 4, 4, 4, 3, 5, 3, 4, 4]
    },
    {
      id: 'hirono-gc',
      name: '廣野ゴルフ倶楽部',
      prefecture: '兵庫県',
      aliases: ['ひろの', '広野', 'hirono'],
      out: [5, 4, 4, 4, 3, 4, 3, 4, 5],
      in: [4, 4, 5, 3, 4, 5, 4, 3, 4]
    },
    {
      id: 'otaru-cc-new',
      name: '小樽カントリー倶楽部 新コース',
      prefecture: '北海道',
      aliases: ['おたる', 'otaru', 'ニトリレディス'],
      out: [4, 4, 4, 3, 4, 5, 3, 4, 5],
      in: [5, 4, 3, 5, 4, 4, 4, 3, 4]
    },
    {
      id: 'sapporo-wattsu',
      name: '札幌ゴルフ倶楽部 輪厚コース',
      prefecture: '北海道',
      aliases: ['さっぽろ', 'わっつ', 'wattsu', 'ANAオープン'],
      out: [4, 4, 3, 4, 5, 4, 4, 3, 5],
      in: [4, 3, 5, 4, 4, 4, 3, 5, 4]
    },
    {
      id: 'yokohama-west',
      name: '横浜カントリークラブ 西コース',
      prefecture: '神奈川県',
      aliases: ['よこはま', 'yokohama'],
      out: [4, 3, 4, 4, 5, 4, 4, 4, 3],
      in: [4, 4, 3, 5, 4, 5, 3, 4, 4]
    },
    {
      id: 'totsuka-west',
      name: '戸塚カントリー倶楽部 西コース',
      prefecture: '神奈川県',
      aliases: ['とつか', 'totsuka', '資生堂レディス'],
      out: [4, 5, 4, 4, 3, 4, 5, 3, 4],
      in: [4, 3, 4, 5, 3, 4, 5, 4, 4]
    },
    {
      id: 'tokyo-gc',
      name: '東京ゴルフ倶楽部',
      prefecture: '埼玉県',
      aliases: ['とうきょう', 'tokyo', '狭山'],
      out: [4, 4, 5, 3, 5, 4, 4, 3, 4],
      in: [4, 4, 3, 5, 4, 5, 4, 3, 4]
    },
    {
      id: 'naruo-gc',
      name: '鳴尾ゴルフ倶楽部',
      prefecture: '兵庫県',
      aliases: ['なるお', 'naruo'],
      out: [4, 3, 4, 3, 4, 4, 5, 4, 4],
      in: [4, 4, 3, 4, 5, 3, 4, 4, 4]
    },
    {
      id: 'ibaraki-west',
      name: '茨木カンツリー倶楽部 西コース',
      prefecture: '大阪府',
      aliases: ['いばらき', 'ibaraki'],
      out: [4, 5, 3, 4, 3, 4, 5, 4, 4],
      in: [4, 4, 4, 5, 3, 4, 4, 3, 5]
    },
    {
      id: 'narashino-king',
      name: 'アコーディア・ゴルフ習志野CC キングコース',
      prefecture: '千葉県',
      aliases: ['ならしの', 'narashino', 'ZOZO', 'アコーディア'],
      out: [4, 4, 3, 5, 4, 3, 4, 5, 4],
      in: [4, 5, 4, 3, 4, 4, 3, 4, 5]
    },
    {
      id: 'augusta-national',
      name: 'オーガスタ・ナショナル・ゴルフクラブ',
      prefecture: '米国・ジョージア州',
      aliases: ['おーがすた', 'augusta', 'マスターズ', 'masters'],
      out: [4, 5, 4, 3, 4, 3, 4, 5, 4],
      in: [4, 4, 3, 5, 4, 5, 3, 4, 4]
    }
  ];

  const PAR_PRESETS = {
    72: {
      label: '標準 Par 72（OUT 36 / IN 36）',
      out: [4, 4, 3, 4, 5, 4, 3, 4, 5],
      in: [4, 5, 3, 4, 4, 4, 3, 5, 4]
    },
    71: {
      label: '標準 Par 71（OUT 36 / IN 35）',
      out: [4, 4, 3, 4, 5, 4, 3, 4, 5],
      in: [4, 4, 3, 4, 4, 4, 3, 5, 4]
    },
    70: {
      label: '標準 Par 70（OUT 35 / IN 35）',
      out: [4, 4, 3, 4, 4, 4, 3, 4, 5],
      in: [4, 4, 3, 4, 4, 4, 3, 5, 4]
    }
  };

  function sum(arr) {
    return arr.reduce((acc, v) => acc + Number(v || 0), 0);
  }

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[ヶケ]/g, 'ヶ');
  }

  function getAllCourses(customCourses) {
    const customs = (customCourses || []).map((c) => ({
      ...c,
      isCustom: true
    }));
    const builtins = BUILTIN_COURSES.map((c) => ({
      ...c,
      isCustom: false
    }));
    return [...customs, ...builtins];
  }

  function searchCourses(query, customCourses) {
    const all = getAllCourses(customCourses);
    const q = normalizeText(query);
    if (!q) return all;

    return all
      .map((course) => {
        const nameNorm = normalizeText(course.name);
        const prefNorm = normalizeText(course.prefecture || '');
        const aliasNorms = (course.aliases || []).map(normalizeText);

        let score = 0;
        if (nameNorm === q) score = 100;
        else if (nameNorm.startsWith(q)) score = 80;
        else if (nameNorm.includes(q)) score = 60;
        else if (aliasNorms.some((a) => a.includes(q))) score = 50;
        else if (prefNorm.includes(q)) score = 30;

        return { course, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.course);
  }

  function findExactOrBestMatch(query, customCourses) {
    const q = normalizeText(query);
    if (!q) return null;
    const all = getAllCourses(customCourses);

    const exact = all.find((c) => normalizeText(c.name) === q);
    if (exact) return exact;

    const results = searchCourses(query, customCourses);
    return results.length > 0 ? results[0] : null;
  }

  function getParSummary(pars) {
    const out = pars.slice(0, 9);
    const inHoles = pars.slice(9, 18);
    const outTotal = sum(out);
    const inTotal = sum(inHoles);
    return {
      outTotal,
      inTotal,
      total: outTotal + inTotal
    };
  }

  return {
    BUILTIN_COURSES,
    PAR_PRESETS,
    getAllCourses,
    searchCourses,
    findExactOrBestMatch,
    getParSummary
  };
})();
