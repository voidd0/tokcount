const fs = require('fs');
const path = require('path');

// Prices live in prices.json (shared by tokcount, ctxstuff and promptdiff).
// `input` / `output` are USD per 1,000,000 tokens as stated on the provider
// page on the entry's `checked` date. `context` is the context window in
// tokens, or null when the provider page read for the prices did not state it.
// `ratio` (characters per token) feeds the estimate in countTokens().
const PRICES = JSON.parse(fs.readFileSync(path.join(__dirname, 'prices.json'), 'utf8'));
const PRICES_CHECKED = PRICES.checked;
const PRICE_SOURCES = PRICES.sources;

const MODELS = {};
for (const [key, m] of Object.entries(PRICES.models)) {
  MODELS[key] = {
    ratio: m.provider === 'anthropic' ? 3.5 : 4.0,
    limit: m.context,
    input: m.input,
    output: m.output,
    provider: m.provider,
    tags: m.tags || [],
    checked: m.checked,
    note: m.note || null,
  };
}

// Fallback, used when an unknown model name is passed.
MODELS.default = { ratio: 4.0, limit: 4096, input: 0, output: 0, provider: 'unknown', tags: ['fallback'], checked: null, note: null };

// Short aliases to canonical model keys. The resolver below is case-insensitive.
const ALIASES = PRICES.aliases;

function resolveModel(model) {
  if (!model) return 'default';
  const key = String(model).toLowerCase();
  if (MODELS[key]) return key;
  if (ALIASES[key]) return ALIASES[key];
  return 'default';
}

// Percent of the context window, or null when the window is not known.
function usagePct(tokens, limit) {
  return limit ? ((tokens / limit) * 100).toFixed(2) : null;
}

function getModelConfig(model) {
  const key = resolveModel(model);
  return { ...MODELS[key], canonical: key };
}

// Estimate, not an exact count. No tokenizer is used: the result blends a
// word count (x1.3), a punctuation count and characters / ratio, where the
// ratio is 3.5 for Claude models and 4.0 for the rest. Real tokenizers differ.
function countTokens(text, model = 'default') {
  if (!text || text.length === 0) return 0;

  const config = getModelConfig(model);

  const words = text.match(/\b\w+\b/g) || [];
  const punctuation = text.match(/[^\w\s]/g) || [];

  const wordTokens = words.length * 1.3;
  const punctTokens = punctuation.length;
  const charEstimate = text.length / config.ratio;

  const estimate = (wordTokens + punctTokens + charEstimate) / 2;
  return Math.ceil(estimate);
}

function estimateTokens(text) {
  return Math.ceil((text || '').length / 4);
}

// Compute cost for a given token count. outputTokens defaults to 0:
// users typically know their prompt size and estimate output separately.
function estimateCost(inputTokens, outputTokens = 0, model = 'default') {
  const config = getModelConfig(model);
  const inputCost = (inputTokens / 1_000_000) * (config.input || 0);
  const outputCost = (outputTokens / 1_000_000) * (config.output || 0);
  return {
    inputTokens,
    outputTokens,
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
    model: config.canonical,
    pricing: { input: config.input, output: config.output },
  };
}

function countFile(filePath, model = 'default') {
  if (!fs.existsSync(filePath)) {
    return { error: 'File not found: ' + filePath };
  }

  const stats = fs.statSync(filePath);
  if (stats.isDirectory()) {
    return countDirectory(filePath, model);
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const tokens = countTokens(content, model);
  const config = getModelConfig(model);
  const cost = estimateCost(tokens, 0, model);

  return {
    file: filePath,
    tokens,
    chars: content.length,
    lines: content.split('\n').length,
    model: config.canonical,
    limit: config.limit,
    usage: usagePct(tokens, config.limit),
    cost: cost.totalCost,
    pricing: cost.pricing,
  };
}

// Text-file extensions we care about for directory counting. Comprehensive
// enough that "tokcount ." on a typical repo hits source + config + docs.
const TEXT_EXTS = new Set([
  '.txt', '.md', '.markdown', '.rst',
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.py', '.rb', '.php', '.go', '.rs', '.java', '.kt', '.scala',
  '.c', '.cpp', '.cc', '.h', '.hpp', '.m', '.mm', '.swift',
  '.cs', '.fs', '.vb', '.clj', '.cljs', '.ex', '.exs', '.erl', '.hs',
  '.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.env',
  '.html', '.htm', '.xml', '.svg',
  '.css', '.scss', '.sass', '.less', '.styl',
  '.sh', '.bash', '.zsh', '.fish', '.ps1', '.bat', '.cmd',
  '.sql', '.graphql', '.gql', '.prisma',
  '.vue', '.svelte', '.astro',
  '.lua', '.r', '.jl', '.dart', '.elm', '.ml', '.nim', '.zig', '.v',
  '.proto', '.thrift', '.capnp',
  '.dockerfile', '.makefile', '.cmake',
  '.tex', '.bib', '.log', '.csv', '.tsv',
]);

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'target',
  'vendor', '__pycache__', '.venv', 'venv', 'env', '.env',
  '.next', '.nuxt', '.cache', '.turbo', 'coverage', '.nyc_output',
]);

// Rough binary detection: sample first 1 KB for NUL bytes.
function looksBinary(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(1024);
    const n = fs.readSync(fd, buf, 0, 1024, 0);
    fs.closeSync(fd);
    for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
    return false;
  } catch {
    return true;
  }
}

function countDirectory(dirPath, model = 'default') {
  const files = [];
  let totalTokens = 0;
  let totalChars = 0;

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir);
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.startsWith('.') && entry !== '.env') continue;
      if (SKIP_DIRS.has(entry)) continue;

      const fullPath = path.join(dir, entry);
      let stats;
      try { stats = fs.statSync(fullPath); } catch { continue; }

      if (stats.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!stats.isFile()) continue;

      const ext = path.extname(entry).toLowerCase();
      const basename = entry.toLowerCase();
      const knownByName = ['dockerfile', 'makefile', 'readme', 'license', 'changelog'].some(
        (n) => basename === n || basename.startsWith(n + '.'),
      );

      if (!TEXT_EXTS.has(ext) && !knownByName) continue;
      if (stats.size > 10 * 1024 * 1024) continue; // skip >10 MB files
      if (looksBinary(fullPath)) continue;

      try {
        const content = fs.readFileSync(fullPath, 'utf-8');
        const tokens = countTokens(content, model);
        totalTokens += tokens;
        totalChars += content.length;
        files.push({ file: fullPath, tokens, chars: content.length });
      } catch {
        // skip unreadable
      }
    }
  }

  walk(dirPath);

  const config = getModelConfig(model);
  const cost = estimateCost(totalTokens, 0, model);

  return {
    directory: dirPath,
    files,
    totalTokens,
    totalChars,
    fileCount: files.length,
    model: config.canonical,
    limit: config.limit,
    usage: usagePct(totalTokens, config.limit),
    cost: cost.totalCost,
    pricing: cost.pricing,
  };
}

function getModelLimits(model) {
  return getModelConfig(model).limit;
}

function compareModels(text, outputTokens = 0, filter = null) {
  const results = {};

  for (const key of Object.keys(MODELS)) {
    if (key === 'default') continue;
    const config = MODELS[key];
    if (filter && filter.tag && !(config.tags || []).includes(filter.tag)) continue;
    if (filter && filter.provider && config.provider !== filter.provider) continue;

    const tokens = countTokens(text, key);
    const cost = estimateCost(tokens, outputTokens, key);
    results[key] = {
      tokens,
      limit: config.limit,
      usage: usagePct(tokens, config.limit),
      provider: config.provider,
      input: config.input,
      output: config.output,
      checked: config.checked,
      tags: config.tags || [],
      cost: cost.totalCost,
    };
  }

  return results;
}

function getAllModels() {
  return Object.keys(MODELS).filter((m) => m !== 'default');
}

function listModels(filter = null) {
  return Object.entries(MODELS)
    .filter(([k]) => k !== 'default')
    .filter(([, v]) => !filter || !filter.tag || (v.tags || []).includes(filter.tag))
    .filter(([, v]) => !filter || !filter.provider || v.provider === filter.provider)
    .map(([k, v]) => ({
      model: k,
      provider: v.provider,
      limit: v.limit,
      input: v.input,
      output: v.output,
      checked: v.checked,
      note: v.note,
      tags: v.tags || [],
    }));
}

module.exports = {
  countTokens,
  estimateTokens,
  estimateCost,
  countFile,
  countDirectory,
  getModelLimits,
  compareModels,
  getAllModels,
  listModels,
  resolveModel,
  getModelConfig,
  MODELS,
  ALIASES,
  PRICES_CHECKED,
  PRICE_SOURCES,
  // Back-compat export: some callers may import TOKENIZERS.
  TOKENIZERS: MODELS,
};
