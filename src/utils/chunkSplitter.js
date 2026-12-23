/**
 * 轻量离线英语语法语块拆分引擎
 * 将任意英文课文自动按句切分，并按「主语 S / 谓语 V / 宾语表语 O / 状语 M / 连词衔接 C」拆成语块，
 * 供 3D 词云球即刻渲染与导出标准 JSON。
 */

const TRANSITION_OPENERS = [
  'last week', 'last sunday', 'last summer', 'last month', 'last year', 'last night',
  'yesterday', 'today', 'tomorrow', 'just then', 'at first', 'at last', 'in the end',
  'by the way', 'on the other hand', 'however', 'therefore', 'suddenly', 'luckily',
  'unfortunately', 'meanwhile', 'finally', 'then', 'sometimes', 'usually', 'often',
  'once upon a time', 'every day', 'every morning', 'on sundays', 'in the morning',
  'in the afternoon', 'in the evening', 'at night', 'after that', 'before long',
];

const CONJUNCTIONS = new Set([
  'and', 'but', 'or', 'so', 'because', 'although', 'though', 'while', 'when',
  'if', 'unless', 'until', 'since', 'before', 'after', 'that', 'which', 'who', 'where',
]);

const PREPOSITIONS = new Set([
  'in', 'on', 'at', 'to', 'from', 'for', 'with', 'without', 'by', 'near',
  'behind', 'outside', 'inside', 'during', 'under', 'over', 'into', 'onto',
  'through', 'across', 'along', 'about', 'around', 'between', 'among', 'of',
]);

const AUX_AND_MODALS = new Set([
  'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'have', 'has', 'had',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
]);

const COMMON_VERBS = new Set([
  'go', 'goes', 'went', 'gone', 'come', 'came', 'get', 'got', 'make', 'made',
  'take', 'took', 'taken', 'give', 'gave', 'given', 'see', 'saw', 'seen',
  'know', 'knew', 'known', 'think', 'thought', 'say', 'said', 'tell', 'told',
  'find', 'found', 'leave', 'left', 'feel', 'felt', 'bring', 'brought',
  'buy', 'bought', 'teach', 'taught', 'lend', 'lent', 'send', 'sent',
  'write', 'wrote', 'written', 'read', 'speak', 'spoke', 'spoken',
  'run', 'ran', 'walk', 'walked', 'talk', 'talked', 'talking', 'look', 'looked',
  'turn', 'turned', 'stay', 'stayed', 'visit', 'visited', 'enjoy', 'enjoyed',
  'decide', 'decided', 'plan', 'planned', 'work', 'worked', 'working',
  'rain', 'rained', 'raining', 'ring', 'rang', 'spoil', 'spoiled',
  'want', 'wanted', 'need', 'needed', 'like', 'liked', 'love', 'loved',
  'use', 'used', 'try', 'tried', 'help', 'helped', 'ask', 'asked',
  'answer', 'answered', 'wait', 'waited', 'start', 'started', 'finish', 'finished',
  'live', 'lived', 'study', 'studied', 'learn', 'learned', 'learnt',
  'build', 'built', 'keep', 'kept', 'hold', 'held', 'hear', 'heard',
  'meet', 'met', 'pay', 'paid', 'put', 'sit', 'sat', 'stand', 'stood',
  'win', 'won', 'lose', 'lost', 'spend', 'spent', 'catch', 'caught',
  'choose', 'chose', 'chosen', 'encourage', 'encouraged', 'suggest', 'suggested',
]);

const ADVERBS = new Set([
  'always', 'never', 'often', 'usually', 'sometimes', 'seldom', 'hardly',
  'already', 'yet', 'just', 'still', 'soon', 'quickly', 'slowly', 'loudly',
  'angrily', 'heavily', 'carefully', 'easily', 'happily', 'sadly', 'early',
  'late', 'well', 'fast', 'hard', 'really', 'very', 'quite', 'too', 'again',
  'here', 'there', 'abroad', 'home', 'together', 'immediately', 'finally',
]);

const PARTICLES = new Set(['up', 'down', 'out', 'off', 'in', 'on', 'away', 'back', 'round', 'around', 'at', 'for']);

function cleanWord(token) {
  return token.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
}

function isLikelyVerb(token) {
  const w = cleanWord(token);
  if (!w) return false;
  if (AUX_AND_MODALS.has(w) || COMMON_VERBS.has(w)) return true;
  if (w.length > 4 && (w.endsWith('ed') || w.endsWith('ing')) && !w.endsWith('bed')) return true;
  return false;
}

/**
 * 将英文段落切分为句子数组（保护 Mr. / Mrs. / Dr. 等常见缩写）
 */
export function splitIntoSentences(text) {
  const normalized = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|St)\./gi, '$1__DOT__')
    .trim();

  const rawParts = normalized
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => /[a-zA-Z]/.test(s));

  return rawParts;
}

/**
 * 将单个英文句子按语法成分拆成语块数组
 */
export function splitSentenceToChunks(sentence, zhTranslation = '') {
  const trimmed = sentence.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const chunks = [];
  let i = 0;
  let seenMainVerb = false;

  // 1. 检测句首时间/过渡状语（如 Last week / However, / On the last day,）
  const lowerFull = trimmed.toLowerCase();
  const matchedOpener = TRANSITION_OPENERS.find((op) => {
    const re = new RegExp(`^${op.replace(/\s+/g, '\\s+')}([,\\s]|$)`, 'i');
    return re.test(lowerFull);
  });

  if (matchedOpener) {
    const wordCount = matchedOpener.split(/\s+/).length;
    const openerText = tokens.slice(0, wordCount).join(' ');
    const isConn = ['however', 'therefore', 'then', 'meanwhile', 'finally', 'by the way', 'on the other hand'].includes(
      matchedOpener
    );
    chunks.push({
      text: openerText,
      role: isConn ? 'C' : 'M',
      roleLabel: isConn ? '逻辑衔接' : '时间/句首状语',
      zh: '句首衔接/背景',
      note: isConn ? '引导句子逻辑转折或承接' : '点明时间或背景，注意对谓语时态的影响',
    });
    i = wordCount;
  }

  while (i < tokens.length) {
    const tok = tokens[i];
    const w = cleanWord(tok);

    // 2. 连词 / 从句引导词
    if (CONJUNCTIONS.has(w) && i > 0) {
      chunks.push({
        text: tok,
        role: 'C',
        roleLabel: '连词/引导词',
        zh: '连接分句',
        note: '连接并列成分或引导从句，前后注意主谓完整',
      });
      seenMainVerb = false; // 从句开始重新识别主谓
      i += 1;
      continue;
    }

    // 3. 介词短语（状语：in/on/at/to/for/with... + 名词短语）
    if (PREPOSITIONS.has(w) && (seenMainVerb || i === 0)) {
      const start = i;
      i += 1;
      let count = 0;
      while (i < tokens.length && count < 4) {
        const nw = cleanWord(tokens[i]);
        if (CONJUNCTIONS.has(nw) || PREPOSITIONS.has(nw)) break;
        if (!seenMainVerb && isLikelyVerb(tokens[i])) break;
        const endsClause = /[,;.!?]$/.test(tokens[i]);
        i += 1;
        count += 1;
        if (endsClause) break;
      }
      const phrase = tokens.slice(start, i).join(' ');
      chunks.push({
        text: phrase,
        role: 'M',
        roleLabel: '介词状语',
        zh: '时间/地点/方式',
        note: `介词 ${w} 引导的短语，补充说明地点、时间或方式`,
      });
      continue;
    }

    // 4. 独立副词（频度/方式状语）
    if (ADVERBS.has(w) && !seenMainVerb && i + 1 < tokens.length && isLikelyVerb(tokens[i + 1])) {
      chunks.push({
        text: tok,
        role: 'M',
        roleLabel: '频度/方式状语',
        zh: '修饰动作',
        note: '副词放在实义动词之前修饰动作',
      });
      i += 1;
      continue;
    }

    // 5. 谓语动词组（助动词/情态动词 + not + 实义动词 + 常见小品词）
    if (!seenMainVerb && isLikelyVerb(tok)) {
      const start = i;
      i += 1;
      while (i < tokens.length) {
        const nw = cleanWord(tokens[i]);
        if (nw === 'not' || nw === "n't" || nw === 'to' || AUX_AND_MODALS.has(nw) || isLikelyVerb(tokens[i])) {
          i += 1;
        } else if (PARTICLES.has(nw) && i - start <= 2) {
          i += 1;
          break;
        } else {
          break;
        }
      }
      seenMainVerb = true;
      chunks.push({
        text: tokens.slice(start, i).join(' '),
        role: 'V',
        roleLabel: '谓语动词',
        zh: '核心动作/状态',
        note: '句子核心谓语，注意时态、人称与主谓一致',
      });
      continue;
    }

    // 6. 句尾副词修饰
    if (seenMainVerb && ADVERBS.has(w) && (i === tokens.length - 1 || /[,;.!?]$/.test(tok))) {
      chunks.push({
        text: tok,
        role: 'M',
        roleLabel: '方式/程度状语',
        zh: '修饰动作程度',
        note: '副词修饰前面的谓语动词',
      });
      i += 1;
      continue;
    }

    // 7. 名词/代词短语：谓语前为主语 S，谓语后为宾语/表语 O
    const start = i;
    i += 1;
    let span = 1;
    while (i < tokens.length && span < 5) {
      const nw = cleanWord(tokens[i]);
      if (CONJUNCTIONS.has(nw) || PREPOSITIONS.has(nw)) break;
      if (!seenMainVerb && (isLikelyVerb(tokens[i]) || ADVERBS.has(nw))) break;
      if (seenMainVerb && ADVERBS.has(nw) && i === tokens.length - 1) break;
      const endsClause = /[,;.!?]$/.test(tokens[i]);
      i += 1;
      span += 1;
      if (endsClause) break;
    }

    const phrase = tokens.slice(start, i).join(' ');
    const role = seenMainVerb ? 'O' : 'S';
    chunks.push({
      text: phrase,
      role,
      roleLabel: seenMainVerb ? '宾语/表语' : '主语',
      zh: seenMainVerb ? '动作对象/补充' : '句子主角',
      note: seenMainVerb ? '承接谓语动词的宾语或表语成分' : '动作的发出者或句子描述的主体',
    });
  }

  // 若整句没有识别到多个语块，做兜底二分，确保词云球可互动
  if (chunks.length === 1 && tokens.length >= 3) {
    const mid = Math.ceil(tokens.length / 2);
    return [
      { text: tokens.slice(0, mid).join(' '), role: 'S', roleLabel: '前半语块', zh: '句子前半', note: '可点击朗读熟悉节奏' },
      { text: tokens.slice(mid).join(' '), role: 'O', roleLabel: '后半语块', zh: '句子后半', note: '与前半语块连读形成完整语义' },
    ];
  }

  return chunks;
}

/**
 * 将用户粘贴的单篇或多篇课文文本批量解析为标准 Lesson 数组
 * 支持用 "Lesson 1: Title" 或 "### Lesson 1 Title" 分隔多篇课文
 */
export function parseRawTextToLessons(rawText, { defaultTitle = '自定义新概念课文', defaultZhText = '' } = {}) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return [];

  const headerRegex = /^(?:#+\s*)?(Lesson\s*\d+|第\s*\d+\s*课)\s*[:：\-—]?\s*(.*)$/im;
  const lines = cleaned.split(/\r?\n/);

  const blocks = [];
  let current = null;

  lines.forEach((line) => {
    const m = line.trim().match(headerRegex);
    if (m) {
      if (current && current.body.trim()) blocks.push(current);
      current = {
        lessonNo: m[1].trim(),
        title: (m[2] || '').trim() || m[1].trim(),
        body: '',
      };
    } else {
      if (!current) {
        current = { lessonNo: '自定义', title: defaultTitle, body: '' };
      }
      current.body += `${line}\n`;
    }
  });
  if (current && current.body.trim()) blocks.push(current);

  const zhLines = String(defaultZhText || '')
    .split(/\r?\n|(?<=[。！？])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const timestamp = Date.now();
  return blocks.map((block, bIdx) => {
    const sentences = splitIntoSentences(block.body).map((en, sIdx) => {
      const zh = blocks.length === 1 && zhLines[sIdx] ? zhLines[sIdx] : `第 ${sIdx + 1} 句（点击球面语块查看语法成分）`;
      const chunks = splitSentenceToChunks(en, zh);
      const pattern = chunks.map((c) => c.roleLabel).join(' + ');
      return {
        id: `custom_${timestamp}_${bIdx}_s${sIdx + 1}`,
        en,
        zh,
        pattern,
        chunks,
      };
    });

    return {
      id: `custom_${timestamp}_${bIdx}`,
      unit: '自定义',
      lessonNo: block.lessonNo,
      title: block.title,
      grammarFocus: `自动语法语块拆解 · 共 ${sentences.length} 句`,
      sentences,
    };
  }).filter((l) => l.sentences.length > 0);
}
