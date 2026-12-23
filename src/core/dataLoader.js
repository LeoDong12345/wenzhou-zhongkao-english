/**
 * 基于 manifest.json 的纯静态题库加载层
 * 后续新增题包或科目时，只需在 public/data/manifest.json 注册，无需改动业务代码
 */
const cache = new Map();

async function fetchJson(url) {
  if (cache.has(url)) return cache.get(url);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`加载数据失败 (${res.status}): ${url}`);
  }
  const data = await res.json();
  cache.set(url, data);
  return data;
}

export async function loadSubjectData(subjectId = null) {
  const manifest = await fetchJson('/data/manifest.json');
  const targetId = subjectId || manifest.defaultSubject || manifest.subjects[0]?.id;
  const subject = manifest.subjects.find((s) => s.id === targetId) || manifest.subjects[0];

  if (!subject) {
    throw new Error('manifest.json 中未找到可用科目配置');
  }

  const vocabPacks = subject.packs.filter((p) => p.module === 'vocab');
  const passagePacks = subject.packs.filter((p) => p.module === 'passages');
  const grammarPacks = subject.packs.filter((p) => p.module === 'grammar_basics');
  const chunkPacks = subject.packs.filter((p) => p.module === 'chunk_spheres');

  const [vocabResults, passageResults, grammarResults, chunkResults] = await Promise.all([
    Promise.all(vocabPacks.map((p) => fetchJson(p.url))),
    Promise.all(passagePacks.map((p) => fetchJson(p.url))),
    Promise.all(grammarPacks.map((p) => fetchJson(p.url))),
    Promise.all(chunkPacks.map((p) => fetchJson(p.url))),
  ]);

  const vocabItems = vocabResults.flatMap((pack) => pack.items || []);
  const passages = passageResults.flatMap((pack) => pack.passages || []);
  const grammarLessons = grammarResults.flatMap((pack) => pack.lessons || []);
  const chunkLessons = chunkResults.flatMap((pack) => pack.lessons || []);

  return {
    manifest,
    subject,
    vocabItems,
    passages,
    grammarLessons,
    chunkLessons,
    vocabMap: new Map(vocabItems.map((item) => [item.id, item])),
    passageMap: new Map(passages.map((p) => [p.id, p])),
  };
}
