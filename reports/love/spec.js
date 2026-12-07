'use strict';
/* =====================================================================
   Love Report — what the AI writes, in which parts, and in what shape.

   The owner's master prompt (prompt-v11.txt, Markdown text) is the style and content guide.
   This file splits the work into parts that each fit one AI call, and
   defines the JSON each part must return so the PDF can be laid out by code.
   Edit prompt-v11.txt to change the writing; edit this file to change the
   structure.
   ===================================================================== */
const fs = require('fs');
const path = require('path');

const GUIDE = fs.readFileSync(path.join(__dirname, 'prompt-v11.txt'), 'utf8');

const CHAPTERS = [
  { n: 1, title: 'THE MIRROR OF YOUR SOUL', question: 'What do I need to feel loved and understood?', words: '380–480', subheads: ['How you act in love', 'What helps you feel loved'], must: 'Ascendant and Moon with their notable features; a "chart" block for the D1 chart (highlight 2–3 houses) right after the first paragraph; a "checklist" block (Does this sound like you?); a "strengths" block (What partners may love about you) unless you put it in chapter 2.' },
  { n: 2, title: 'VENUS, THE CELESTIAL CUPID', question: 'How do I show love, and what helps me receive it?', words: '340–440', subheads: ['How you show love', 'What Venus means for you'], must: 'Venus sign, house, Nakshatra lore, dignity and connections; a "compare" block (left heading "How you may show love", right heading "What you may want in return"); one "scene" block.' },
  { n: 3, title: 'THE LOVE COMPASS', question: 'Who may attract me, and how might attraction grow?', words: '320–420', subheads: ['Who may catch your eye', 'How attraction may grow'], must: 'Fifth house and its lord (dignity, any yogakaraka role); one clear possibility about how attraction may begin or grow; a "compare" block (left "What may attract you", right "What to look for next"). Body text must not use the idiom in the subheading.' },
  { n: 4, title: 'MARRIAGE', question: 'What may I want from marriage, and what may develop?', words: '380–480', subheads: ['What you may want from marriage', 'What may develop'], must: 'Seventh house and lord; reliable D9 factors (if sensitivity says the Navamsa Ascendant is unstable, use only D9 sign placements, say once that house-based D9 conclusions were left out); one possibility about a more serious conversation tied to a calculated period; a "table" block comparing birth chart and D9 with one combined conclusion; a "chart" block for D9 only if the Navamsa Ascendant is stable.' },
  { n: 5, title: 'YOUR PERFECT PARTNER AWAITS!', question: 'What should I look for in a partner or spouse?', words: '480–600', subheads: ['What to look for in a partner', 'Where you might meet', 'How your needs fit together'], must: 'The partner-needs "table" block (columns exactly: "What you may need", "What to look for", "What may be hard for you"; 3–5 rows); a "flags" block; one or two conversation openers; meeting setting only if traditionally supported (else say the chart cannot narrow it).' },
  { n: 6, title: 'NUMEROLOGY OF LOVE', question: 'What do my love numbers mean?', words: '200–280', subheads: ['What your numbers mean'], must: 'A "numbers" block with the three numbers from facts.numerology (Birth Number, Life Path, Expression — omit Expression with a short note if it is null), each with its meaning for this person; one combined observation with an everyday picture; optionally a "did_you_know" block.' },
  { n: 7, title: 'STARS OF FAVOUR', question: 'When may be a good time for love, and what may develop?', words: '480–600', subheads: ['What may develop and when', 'When to take a step'], must: 'Two to four key windows (each: one clear possibility, an everyday picture, its plain chart reason, what could change the outcome) built from facts.dasha and facts.monthly_transits; a "timeline" block with all 12 forecast months (kind "key" or "light"); a "table" block (columns exactly: "When", "What may develop", "What you might notice"). Every month gets a real theme from the monthly Venus position.' },
  { n: 8, title: 'BEWARE OF THE SHADOWS', question: 'What may get in the way of love?', words: '260–340', subheads: ['What to watch for', 'Things you do not need to fear'], must: 'One supported tension (at most two); a "steps" block with exactly three steps "What may happen", "How you may react", "What you can try"; one "scene" block.' },
  { n: 9, title: 'PATH TO EVERLASTING LOVE', question: 'What practices are linked to these themes, and what can I actually try?', words: '300–400', subheads: ['A few practices people follow', 'What you can try yourself'], must: 'Follow Section 11 strictly: describe one to three traditional practices with their lore ("In this tradition, this practice is linked with…"), never prescribe; then clearly separate ordinary suggestions tied to specific findings.' },
  { n: 10, title: 'EPILOGUE', question: 'What should I remember?', words: '120–180', subheads: ['Your next step'], must: 'Restate the love signature in fresh words, the single most useful insight and one next step. Warm close.' }
];

const BLOCKS = [
  '{"type":"h3","text":"subheading"}',
  '{"type":"p","text":"paragraph of 2–4 sentences"}',
  '{"type":"did_you_know","title":"Did you know?","text":"verified lore"}',
  '{"type":"scene","text":"60–110 word illustration (the layout adds the label and the illustration-only note)"}',
  '{"type":"why","text":"one short Why the chart says this sidebar — at most one per chapter"}',
  '{"type":"checklist","title":"Does this sound like you?","items":["statement", "..."]}',
  '{"type":"strengths","title":"What partners may love about you","items":[{"strength":"...","picture":"short real-life picture"}]}',
  '{"type":"compare","title":"...","left":{"heading":"...","items":["..."]},"right":{"heading":"...","items":["..."]},"takeaway":"one line"}',
  '{"type":"table","title":"...","columns":["...","...","..."],"rows":[["...","...","..."]],"takeaway":"one line"}',
  '{"type":"flags","green":["behaviour — need it suits"],"yellow":["behaviour — mismatch to notice"]}',
  '{"type":"steps","title":"...","steps":["What may happen: ...","How you may react: ...","What you can try: ..."]}',
  '{"type":"chart","chart":"D1 or D9","highlight_houses":[1,7],"caption":"one line explaining the finding"}',
  '{"type":"numbers","items":[{"label":"Birth Number","value":1,"meaning":"..."}],"takeaway":"one line"}',
  '{"type":"timeline","months":[{"month":"YYYY-MM","kind":"key or light","theme":"..."}],"takeaway":"one line"}',
  '{"type":"takeaway","text":"closing takeaway — a statement or one clear suggestion"}'
].join('\n');

function chapterSpec(c) {
  return '- Chapter ' + c.n + ' "' + c.title + '" — reader question: "' + c.question + '". About ' + c.words + ' words. Subheadings (as "h3" blocks, in order): ' + c.subheads.map(function (s) { return '"' + s + '"'; }).join(', ') + '. Must include: ' + c.must;
}

const PARTS = [
  {
    key: 'findings', label: 'Findings',
    task: 'Prepare the PRIVATE findings table described in Section 3 and the prediction records described in Section 4. This is not shown to the customer; it guides the writing of every later part. Use only the calculated facts provided. Every item of facts.notable_features must be covered by at least one finding. Be concise: 8–12 findings, every field one short phrase or sentence (at most 25 words); 4–6 predictions; total reply under 1,800 words.',
    schema: '{"signature":{"line":"one plain sentence capturing the heart of this person\'s love nature","keywords":["k1","k2","k3"]},' +
      '"standout":[{"fact":"notable fact in plain words","meaning":"what it means for love"}],' +
      '"findings":[{"id":"F1","factors":"checked chart factors","meaning":"traditional meaning","distinctive":"why it would not appear in every reading","implication":"everyday implication","hook":"the one memorable fact or image","chapter":1}],' +
      '"predictions":[{"id":"P1","type":"preference | portrait | timed","text":"the possibility","basis":"supporting factors","weakened_by":"factors that weaken it","birth_time_sensitive":true,"period":"broad dates or null"}],' +
      '"checks":["4–6 Does-this-sound-like-you statements"],' +
      '"tension":"the main supported tension, or null"}'
  },
  {
    key: 'summaries', label: 'Summary pages',
    task: 'Write the THREE summary pages exactly as Section 10A describes. HARD LIMIT 220–300 words per page counting every field, so keep each piece short: standout meanings and identity meanings at most 16 words each, checklist items at most 12 words, at most two "p" blocks of at most 55 words on each page, suits rows at most 12 words per cell, predictions at most 35 words each, month themes at most 14 words. Every claim comes from the findings. Summary 1 identity panel: rising sign, Moon, Venus and the three numbers, each followed by what it says about THIS person.',
    schema: '{"summary1":{"title":"You in Love","signature":{"line":"...","keywords":["","",""]},"standout":[{"fact":"...","meaning":"..."}],"identity":[{"label":"e.g. Aquarius rising","meaning":"what it says about this person"}],"blocks":[ ...blocks (p) for needs, how love is shown, what helps them feel loved... ],"check":["..."],"takeaway":"...","pointer":"See Chapters 1, 2 and 6."},' +
      '"summary2":{"title":"Your Partner and Relationships","blocks":[ ...p blocks... ],"suits":[{"suits":"What may suit you","recognise":"How to recognise it"}],"pattern":"strongest pattern or likely misunderstanding","takeaway":"...","pointer":"See Chapters 3, 4 and 5."},' +
      '"summary3":{"title":"What the Year May Bring","predictions":[{"when":"broad dates","text":"what may develop and what it may look like"}],"year":[{"month":"YYYY-MM","kind":"key or light","theme":"short real theme"}],"uncertain":"one line","practices_line":"one line saying Chapter 9 describes traditional practices without telling the reader to follow them","takeaway":"...","pointer":"See Chapters 7 and 9."}}'
  },
  { key: 'chapters_a', label: 'Chapters 1–3', chapters: [1, 2, 3] },
  { key: 'chapters_b', label: 'Chapters 4–6', chapters: [4, 5, 6] },
  { key: 'chapters_c', label: 'Chapters 7–10', chapters: [7, 8, 9, 10] }
];
PARTS.forEach(function (p) {
  if (!p.chapters) return;
  const list = CHAPTERS.filter(function (c) { return p.chapters.indexOf(c.n) !== -1; });
  p.task = 'Write these detailed chapters exactly as Section 10B describes. Each chapter: answer its question in the first two sentences; at least one notable chart fact or piece of lore explained; at least one everyday picture; the required features; end with a "takeaway" block. Do not copy the summary pages.\n' + list.map(chapterSpec).join('\n');
  p.schema = '{"chapters":[{"number":' + list[0].n + ',"title":"' + list[0].title + '","question":"' + list[0].question + '","blocks":[ ...blocks... ]}' + (list.length > 1 ? ', ...one object per chapter in order' : '') + ']}';
});

module.exports = {
  type: 'love',
  title: 'Personalized Love Report',
  guide: GUIDE,
  guideName: 'Love Report Prompt v11',
  chapters: CHAPTERS,
  parts: PARTS,
  blocks: BLOCKS,
  wordTargets: { chapters: [3300, 4300], summaries: [660, 900], summaryPage: [220, 300] }
};
