const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const INDEX_VERSION = 1;

const NON_ASSET_TEXT_KEYS = new Set([
  'notePresentatore',
  'box0Note',
  'pausaNote',
  'itemNotes',
  'videoPreSiglaNote',
  'videoSiglaNote',
  'testo',
  'titolo',
  'sottotitolo',
  'domanda',
  'indizio',
  'indizi',
  'soluzione',
  'soluzioneTesto',
  'risposta',
  'rispostaCorretta',
  'risposta2',
  'risposta3',
  'suggerimenti',
  'nomiSquadre',
  'opzioni',
  'parola',
  'parolaBomba',
  'paroleNulle',
  'ruolo',
  'nomi',
  'fraseFinale',
  'categoria',
  'artista',
  'anno',
  'info',
  'note',
  'bonus',
  'fase1Titolo',
  'fase2Titolo',
  'fase3Titolo',
  'gioco1Titolo',
  'gioco2Titolo',
  'gioco3Titolo',
  'gioco4Titolo',
  'gioco5Titolo',
  'startTime',
  'savedAt',
  'id',
  'tipo',
  'tempo',
  'modalita',
  'velocita',
  'regoleDescrizione',
  'definizione',
  'rispostaAperta',
  'tema',
]);

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.ogv']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp', '.avif']);

function sanitizeEditionId(rawName) {
  const base = String(rawName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || `edizione-${Date.now()}`;
}

function assertSafeEditionId(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(id)) {
    throw new Error(`ID edizione non valido: ${String(id)}`);
  }
  return id;
}

function stripQuery(rawPath) {
  return String(rawPath || '').split('?')[0].split('#')[0];
}

function looksLikeLocalAssetPath(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('\n') || trimmed.includes('\r')) return false;
  if (trimmed.startsWith('data:') || trimmed.startsWith('idb:') || trimmed.startsWith('blob:') || /^https?:\/\//i.test(trimmed)) {
    return false;
  }
  const clean = stripQuery(trimmed);
  if (clean.startsWith('/editions/') || clean.startsWith('editions/') || clean.startsWith('media/')) {
    return true;
  }
  if (!clean.startsWith('/')) return false;
  const ext = path.extname(clean).toLowerCase();
  return VIDEO_EXTS.has(ext) || AUDIO_EXTS.has(ext) || IMAGE_EXTS.has(ext);
}

function getMediaCategory(fileName, explicitCategory) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (explicitCategory === 'video' || VIDEO_EXTS.has(ext)) return 'video';
  if (
    explicitCategory === 'audio' ||
    explicitCategory === 'audio_strumenti' ||
    explicitCategory === 'audio_soluzione' ||
    explicitCategory === 'audio_stacchetto' ||
    AUDIO_EXTS.has(ext)
  ) {
    return 'audio';
  }
  return 'img';
}

function resolveExistingFile(absPath) {
  if (!absPath) return null;
  if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) return absPath;

  const nfc = absPath.normalize('NFC');
  if (nfc !== absPath && fs.existsSync(nfc) && fs.statSync(nfc).isFile()) return nfc;

  const nfd = absPath.normalize('NFD');
  if (nfd !== absPath && fs.existsSync(nfd) && fs.statSync(nfd).isFile()) return nfd;

  // Fallback: match case-insensitive / Unicode-normalized inside parent directory
  const dir = path.dirname(absPath);
  const base = path.basename(absPath).normalize('NFC').toLowerCase();
  const resolvedDir = fs.existsSync(dir)
    ? dir
    : fs.existsSync(dir.normalize('NFC'))
      ? dir.normalize('NFC')
      : fs.existsSync(dir.normalize('NFD'))
        ? dir.normalize('NFD')
        : null;

  if (resolvedDir) {
    try {
      const entries = fs.readdirSync(resolvedDir);
      const match = entries.find((entry) => entry.normalize('NFC').toLowerCase() === base);
      if (match) {
        const candidate = path.join(resolvedDir, match);
        if (fs.statSync(candidate).isFile()) return candidate;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function hashFileQuick(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size <= 512 * 1024) {
    return crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('hex');
  }
  // For large files (videos), hash size + first 64KB + last 64KB
  const fd = fs.openSync(filePath, 'r');
  try {
    const chunk = 64 * 1024;
    const head = Buffer.alloc(chunk);
    const tail = Buffer.alloc(chunk);
    fs.readSync(fd, head, 0, chunk, 0);
    fs.readSync(fd, tail, 0, chunk, Math.max(0, stat.size - chunk));
    return crypto
      .createHash('sha1')
      .update(String(stat.size))
      .update(head)
      .update(tail)
      .digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function walkDirFiles(dirPath) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name === '.DS_Store') continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

function computeEditionStats(config, editionDir) {
  const stats = {
    gioco1Count: 0,
    gioco2Count: 0,
    gioco3Count: 0,
    gioco4Count: 0,
    gioco5Count: 0,
    nadiaCount: 0,
    mediaFilesCount: 0,
    mediaSizeBytes: 0,
  };

  if (config && typeof config === 'object') {
    if (Array.isArray(config.gameSlots)) {
      for (const slot of config.gameSlots) {
        if (!slot || typeof slot !== 'object') continue;
        const d = slot.data || {};
        if (slot.moduleType === 'nessuno') {
          for (const item of Object.values(d.questions || {})) {
            if (!item || typeof item !== 'object') continue;
            const hasSong =
              Boolean(item.canzone?.titolo?.trim()) ||
              Boolean(item.canzone?.soluzioneAudio?.trim()) ||
              (Array.isArray(item.canzone?.audioFiles) && item.canzone.audioFiles.some((f) => Boolean(f && f.trim()))) ||
              (Array.isArray(item.canzone?.indizi) && item.canzone.indizi.some((t) => Boolean(t && t.trim())));
            const hasImg =
              Boolean(item.immagine?.soluzione?.trim()) ||
              Boolean(item.immagine?.immagineJpg?.trim()) ||
              (Array.isArray(item.immagine?.indizi) && item.immagine.indizi.some((t) => Boolean(t && t.trim())));
            if (hasSong || hasImg) stats.gioco1Count++;
          }
        } else if (slot.moduleType === 'classifiche') {
          for (const item of Object.values(d.questions || {})) {
            if (!item || typeof item !== 'object') continue;
            const hasSong =
              Boolean(item.canzone?.titolo?.trim()) ||
              Boolean(item.canzone?.domanda?.trim()) ||
              (Array.isArray(item.canzone?.audioFiles) && item.canzone.audioFiles.some((f) => Boolean(f && f.trim())));
            const hasImg =
              Boolean(item.immagine?.soluzioneTesto?.trim()) ||
              Boolean(item.immagine?.domanda?.trim()) ||
              Boolean(item.immagine?.immagineJpg?.trim()) ||
              (Array.isArray(item.immagine?.lista10) && item.immagine.lista10.some((t) => Boolean(t && t.trim())));
            if (hasSong || hasImg) stats.gioco2Count++;
          }
        } else if (slot.moduleType === 'password') {
          for (const item of Object.values(d.questions || {})) {
            if (!item || typeof item !== 'object') continue;
            const hasWords =
              ['squadra1', 'squadra2', 'squadra3'].some(
                (k) => Array.isArray(item[k]) && item[k].some((w) => Boolean((typeof w === 'string' ? w : w?.parola)?.trim()))
              ) || Boolean(item.parolaBomba?.trim());
            if (hasWords) stats.gioco3Count++;
          }
        } else if (slot.moduleType === 'frase_tempo') {
          const frasi = Array.isArray(d.frasi) ? d.frasi : [];
          stats.gioco4Count += frasi.filter((f) => Boolean((typeof f === 'string' ? f : f?.testo)?.trim())).length;
        } else if (slot.moduleType === 'finale_squadre') {
          const g5Domande = Array.isArray(d.domande) ? d.domande : [];
          stats.gioco5Count += g5Domande.filter((q) => Boolean(q?.testo?.trim() || q?.risposta?.trim())).length;
        } else if (slot.moduleType === 'cruciverba') {
          const livelli = Array.isArray(d.livelli) ? d.livelli : [];
          stats.gioco4Count += livelli.filter(
            (lv) => Array.isArray(lv?.parole) && lv.parole.some((p) => Boolean((typeof p === 'string' ? p : p?.parola)?.trim()))
          ).length;
        } else if (slot.moduleType === 'custom_quiz') {
          const domande = Array.isArray(d.domande) ? d.domande : [];
          stats.gioco1Count += domande.filter((q) => Boolean(q?.domanda?.trim() || q?.rispostaAperta?.trim() || q?.mediaUrl?.trim())).length;
        }
      }
      const nadiaDomande = Array.isArray(config.nadia?.domande) ? config.nadia.domande : [];
      stats.nadiaCount = nadiaDomande.filter((d) => Boolean(d?.domanda?.trim() || d?.rispostaCorretta?.trim())).length;
    } else {
      const q1 = config.gioco1?.questions || {};
      for (const item of Object.values(q1)) {
        if (!item || typeof item !== 'object') continue;
        const hasSong =
          Boolean(item.canzone?.titolo?.trim()) ||
          Boolean(item.canzone?.soluzioneAudio?.trim()) ||
          (Array.isArray(item.canzone?.audioFiles) && item.canzone.audioFiles.some((f) => Boolean(f && f.trim()))) ||
          (Array.isArray(item.canzone?.indizi) && item.canzone.indizi.some((t) => Boolean(t && t.trim())));
        const hasImg =
          Boolean(item.immagine?.soluzione?.trim()) ||
          Boolean(item.immagine?.immagineJpg?.trim()) ||
          (Array.isArray(item.immagine?.indizi) && item.immagine.indizi.some((t) => Boolean(t && t.trim())));
        if (hasSong || hasImg) stats.gioco1Count++;
      }

      const q2 = config.gioco2?.questions || {};
      for (const item of Object.values(q2)) {
        if (!item || typeof item !== 'object') continue;
        const hasSong =
          Boolean(item.canzone?.titolo?.trim()) ||
          Boolean(item.canzone?.domanda?.trim()) ||
          (Array.isArray(item.canzone?.audioFiles) && item.canzone.audioFiles.some((f) => Boolean(f && f.trim())));
        const hasImg =
          Boolean(item.immagine?.soluzioneTesto?.trim()) ||
          Boolean(item.immagine?.domanda?.trim()) ||
          Boolean(item.immagine?.immagineJpg?.trim()) ||
          (Array.isArray(item.immagine?.lista10) && item.immagine.lista10.some((t) => Boolean(t && t.trim())));
        if (hasSong || hasImg) stats.gioco2Count++;
      }

      const q3 = config.gioco3?.questions || {};
      for (const item of Object.values(q3)) {
        if (!item || typeof item !== 'object') continue;
        const hasWords =
          ['squadra1', 'squadra2', 'squadra3'].some(
            (k) => Array.isArray(item[k]) && item[k].some((w) => Boolean((typeof w === 'string' ? w : w?.parola)?.trim()))
          ) || Boolean(item.parolaBomba?.trim());
        if (hasWords) stats.gioco3Count++;
      }

      const frasi = Array.isArray(config.gioco4?.frasi) ? config.gioco4.frasi : [];
      stats.gioco4Count = frasi.filter((f) => {
        const txt = typeof f === 'string' ? f : f?.testo;
        return Boolean(txt && txt.trim());
      }).length;

      const g5Domande = Array.isArray(config.gioco5?.domande) ? config.gioco5.domande : [];
      stats.gioco5Count = g5Domande.filter((d) => Boolean(d?.testo?.trim() || d?.risposta?.trim())).length;

      const nadiaDomande = Array.isArray(config.nadia?.domande) ? config.nadia.domande : [];
      stats.nadiaCount = nadiaDomande.filter((d) => Boolean(d?.domanda?.trim() || d?.rispostaCorretta?.trim())).length;
    }
  }

  if (editionDir) {
    const mediaDir = path.join(editionDir, 'media');
    const files = walkDirFiles(mediaDir);
    stats.mediaFilesCount = files.length;
    for (const f of files) {
      try {
        stats.mediaSizeBytes += fs.statSync(f).size;
      } catch {
        // ignore
      }
    }
  }

  return stats;
}

function createEditionsManager({ editionsRootDir, publicDir, legacyConfigPath, userDataConfigPath }) {
  const indexPath = path.join(editionsRootDir, 'index.json');

  function ensureRootDir() {
    if (!fs.existsSync(editionsRootDir)) {
      fs.mkdirSync(editionsRootDir, { recursive: true });
    }
  }

  function getEditionDir(editionId) {
    const safeId = assertSafeEditionId(editionId);
    const dir = path.resolve(editionsRootDir, safeId);
    const rootResolved = path.resolve(editionsRootDir);
    if (!dir.startsWith(rootResolved + path.sep)) {
      throw new Error('Percorso edizione non consentito');
    }
    return dir;
  }

  function readIndex() {
    ensureRootDir();
    if (!fs.existsSync(indexPath)) {
      return {
        version: INDEX_VERSION,
        activeEditionId: null,
        editions: [],
      };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
      const editions = Array.isArray(parsed.editions) ? parsed.editions : [];
      return {
        version: INDEX_VERSION,
        activeEditionId: parsed.activeEditionId || (editions[0]?.id ?? null),
        editions,
      };
    } catch (err) {
      console.error('[Editions] Errore lettura index.json:', err);
      return {
        version: INDEX_VERSION,
        activeEditionId: null,
        editions: [],
      };
    }
  }

  function writeIndex(indexData) {
    ensureRootDir();
    const tmpPath = `${indexPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(indexData, null, 2), 'utf-8');
    fs.renameSync(tmpPath, indexPath);
  }

  function generateUniqueId(preferredName, existingIds) {
    const base = sanitizeEditionId(preferredName);
    const used = new Set(existingIds);
    if (!used.has(base)) return base;
    let counter = 2;
    while (used.has(`${base}-${counter}`)) {
      counter++;
    }
    return `${base}-${counter}`;
  }

  function resolveAssetSourcePath(assetPath, extraBaseDir) {
    const clean = stripQuery(assetPath).trim();
    if (!clean) return null;

    // 1. /editions/<id>/media/...
    const edMatch = clean.match(/^\/?editions\/([^/]+)\/(.+)$/i);
    if (edMatch) {
      const srcEditionId = edMatch[1];
      const relPart = edMatch[2];
      try {
        const srcDir = getEditionDir(srcEditionId);
        const candidate = path.resolve(srcDir, relPart);
        if (candidate.startsWith(srcDir + path.sep)) {
          const found = resolveExistingFile(candidate);
          if (found) return found;
        }
      } catch {
        // ignore invalid id
      }
    }

    // 2. Portable relative media/... inside an extraBaseDir (e.g. extracted .imperio zip)
    if (extraBaseDir) {
      const cleanRel = clean.replace(/^\/+/, '');
      const candidate = path.resolve(extraBaseDir, cleanRel);
      if (candidate.startsWith(path.resolve(extraBaseDir) + path.sep)) {
        const found = resolveExistingFile(candidate);
        if (found) return found;
      }
      // Also check media/<basename> inside extraBaseDir
      if (edMatch) {
        const candidate2 = path.resolve(extraBaseDir, edMatch[2]);
        if (candidate2.startsWith(path.resolve(extraBaseDir) + path.sep)) {
          const found = resolveExistingFile(candidate2);
          if (found) return found;
        }
      }
    }

    // 3. Quiz/public/...
    if (publicDir && fs.existsSync(publicDir)) {
      const relPublic = clean.replace(/^\/+/, '');
      const candidate = path.resolve(publicDir, relPublic);
      if (candidate.startsWith(path.resolve(publicDir) + path.sep)) {
        const found = resolveExistingFile(candidate);
        if (found) return found;
      }
    }

    return null;
  }

  /**
   * Walks config, copies all referenced local files into targetEditionId/media/{video,audio,img}/,
   * deduplicating identical files and avoiding filename collisions, and returns the rewritten config.
   */
  function bundleConfigMedia(config, targetEditionId, { extraBaseDir = null } = {}) {
    const editionDir = getEditionDir(targetEditionId);
    const mediaRoot = path.join(editionDir, 'media');
    fs.mkdirSync(mediaRoot, { recursive: true });

    const sourceToUrl = new Map();
    const destToHash = new Map();

    function copyIntoEditionMedia(rawValue) {
      const resolvedSrc = resolveAssetSourcePath(rawValue, extraBaseDir);
      if (!resolvedSrc) {
        // Keep original path if file wasn't found on disk (e.g., optional fallback or external URL)
        return rawValue;
      }

      if (sourceToUrl.has(resolvedSrc)) {
        return sourceToUrl.get(resolvedSrc);
      }

      const category = getMediaCategory(resolvedSrc);
      const catDir = path.join(mediaRoot, category);
      fs.mkdirSync(catDir, { recursive: true });

      const origBase = path.basename(resolvedSrc).normalize('NFC');
      const ext = path.extname(origBase);
      const stem = origBase.slice(0, origBase.length - ext.length);

      let chosenName = origBase;
      let destPath = path.join(catDir, chosenName);
      let suffix = 2;

      const srcResolved = path.resolve(resolvedSrc);
      const srcHash = hashFileQuick(srcResolved);

      while (true) {
        const destResolved = path.resolve(destPath);
        if (srcResolved === destResolved) {
          destToHash.set(destResolved, srcHash);
          break;
        }
        if (!fs.existsSync(destResolved)) {
          fs.copyFileSync(srcResolved, destResolved);
          destToHash.set(destResolved, srcHash);
          break;
        }
        // Destination file already exists: check if identical content
        let existingHash = destToHash.get(destResolved);
        if (!existingHash) {
          existingHash = hashFileQuick(destResolved);
          destToHash.set(destResolved, existingHash);
        }
        if (existingHash === srcHash) {
          break;
        }
        chosenName = `${stem}_${suffix}${ext}`;
        destPath = path.join(catDir, chosenName);
        suffix++;
      }

      const newUrl = `/editions/${targetEditionId}/media/${category}/${chosenName}`;
      sourceToUrl.set(resolvedSrc, newUrl);
      return newUrl;
    }

    function transform(node) {
      if (typeof node === 'string') {
        if (looksLikeLocalAssetPath(node)) {
          return copyIntoEditionMedia(node);
        }
        return node;
      }
      if (Array.isArray(node)) {
        return node.map((item) => transform(item));
      }
      if (node && typeof node === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(node)) {
          if (
            NON_ASSET_TEXT_KEYS.has(k) ||
            k.toLowerCase().endsWith('note') ||
            k.toLowerCase().includes('notepresentatore')
          ) {
            out[k] = v;
          } else {
            out[k] = transform(v);
          }
        }
        return out;
      }
      return node;
    }

    return transform(config);
  }

  function collectReferencedEditionFiles(config, editionId) {
    const referenced = new Set();
    const prefix = `/editions/${editionId}/media/`;

    function scan(node) {
      if (typeof node === 'string') {
        const clean = stripQuery(node).trim();
        if (clean.startsWith(prefix)) {
          const rel = clean.slice(prefix.length).normalize('NFC');
          referenced.add(rel);
        }
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(scan);
        return;
      }
      if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          if (
            NON_ASSET_TEXT_KEYS.has(k) ||
            k.toLowerCase().endsWith('note') ||
            k.toLowerCase().includes('notepresentatore')
          ) {
            continue;
          }
          scan(v);
        }
      }
    }

    scan(config);
    return referenced;
  }

  function readEditionConfig(editionId) {
    const editionDir = getEditionDir(editionId);
    const configPath = path.join(editionDir, 'config.json');
    if (!fs.existsSync(configPath)) return null;
    try {
      return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    } catch (err) {
      console.error(`[Editions] Errore lettura config.json per ${editionId}:`, err);
      return null;
    }
  }

  function writeEditionConfigFile(editionId, config) {
    const editionDir = getEditionDir(editionId);
    fs.mkdirSync(editionDir, { recursive: true });
    const configPath = path.join(editionDir, 'config.json');
    const tmpPath = `${configPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf-8');
    fs.renameSync(tmpPath, configPath);
  }

  function refreshEditionStatsInIndex(index, editionId, configOverride) {
    const entry = index.editions.find((e) => e.id === editionId);
    if (!entry) return null;
    const cfg = configOverride || readEditionConfig(editionId);
    entry.stats = computeEditionStats(cfg, getEditionDir(editionId));
    return entry;
  }

  function migrateLegacyIfNeeded() {
    ensureRootDir();
    if (fs.existsSync(indexPath)) {
      const idx = readIndex();
      if (idx.editions.length > 0) {
        return { migrated: false, index: idx };
      }
    }

    let sourceConfig = null;
    for (const candidate of [legacyConfigPath, userDataConfigPath]) {
      if (candidate && fs.existsSync(candidate)) {
        try {
          sourceConfig = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
          break;
        } catch (err) {
          console.error('[Editions] Errore lettura config legacy:', err);
        }
      }
    }

    if (!sourceConfig) {
      const emptyIdx = { version: INDEX_VERSION, activeEditionId: null, editions: [] };
      writeIndex(emptyIdx);
      return { migrated: false, index: emptyIdx };
    }

    const detectedTitle =
      (sourceConfig?.box0?.scenetta?.titolo && String(sourceConfig.box0.scenetta.titolo).trim()) ||
      'IMPERIO VIII';
    const editionId = sanitizeEditionId(detectedTitle);
    const editionDir = getEditionDir(editionId);
    fs.mkdirSync(editionDir, { recursive: true });

    const bundledConfig = bundleConfigMedia(sourceConfig, editionId);
    writeEditionConfigFile(editionId, bundledConfig);

    const now = new Date().toISOString();
    const meta = {
      id: editionId,
      name: detectedTitle,
      year: new Date().getFullYear(),
      description: 'Edizione archiviata pronta all’uso (migrata dalla configurazione originale).',
      locked: true,
      createdAt: now,
      updatedAt: now,
      stats: computeEditionStats(bundledConfig, editionDir),
    };

    const nextIndex = {
      version: INDEX_VERSION,
      activeEditionId: editionId,
      editions: [meta],
    };
    writeIndex(nextIndex);
    console.log(
      `[Editions] Migrata edizione iniziale "${meta.name}" (${editionId}): ${meta.stats.mediaFilesCount} file media (${(
        meta.stats.mediaSizeBytes /
        1024 /
        1024
      ).toFixed(1)} MB)`
    );
    return { migrated: true, index: nextIndex, edition: meta };
  }

  function listEditions() {
    const index = readIndex();
    // Filter out any folders deleted manually from disk
    const validEditions = index.editions.filter((ed) => {
      try {
        return fs.existsSync(path.join(getEditionDir(ed.id), 'config.json'));
      } catch {
        return false;
      }
    });
    if (validEditions.length !== index.editions.length) {
      index.editions = validEditions;
      if (!validEditions.some((e) => e.id === index.activeEditionId)) {
        index.activeEditionId = validEditions[0]?.id ?? null;
      }
      writeIndex(index);
    }
    return {
      rootDir: editionsRootDir,
      activeEditionId: index.activeEditionId,
      editions: index.editions,
    };
  }

  function getActiveEdition() {
    const { activeEditionId, editions } = listEditions();
    if (!activeEditionId) return { edition: null, config: null };
    const edition = editions.find((e) => e.id === activeEditionId) || null;
    if (!edition) return { edition: null, config: null };
    const config = readEditionConfig(edition.id);
    return { edition, config };
  }

  function saveActiveEditionConfig(nextConfig) {
    const index = readIndex();
    if (!index.activeEditionId) {
      return { success: false, noActiveEdition: true, error: 'Nessuna edizione attiva' };
    }
    const entry = index.editions.find((e) => e.id === index.activeEditionId);
    if (!entry) {
      return { success: false, error: 'Edizione attiva non trovata' };
    }
    if (entry.locked) {
      return {
        success: false,
        locked: true,
        error: `L'edizione "${entry.name}" è bloccata come preset in sola lettura.`,
      };
    }

    writeEditionConfigFile(entry.id, nextConfig);
    entry.updatedAt = new Date().toISOString();
    entry.stats = computeEditionStats(nextConfig, getEditionDir(entry.id));
    writeIndex(index);
    return { success: true, edition: entry };
  }

  async function saveAssetToActiveEdition({ fileName, base64, sourcePath, category }) {
    const index = readIndex();
    if (!index.activeEditionId) {
      return { success: false, noActiveEdition: true, error: 'Nessuna edizione attiva' };
    }
    const entry = index.editions.find((e) => e.id === index.activeEditionId);
    if (!entry) {
      return { success: false, error: 'Edizione attiva non trovata' };
    }
    if (entry.locked) {
      return {
        success: false,
        locked: true,
        error: `L'edizione "${entry.name}" è protetta in sola lettura. Sbloccala o crea una nuova edizione prima di caricare file.`,
      };
    }

    const mediaCat = getMediaCategory(fileName, category);
    const editionDir = getEditionDir(entry.id);
    const targetDir = path.join(editionDir, 'media', mediaCat);
    fs.mkdirSync(targetDir, { recursive: true });

    const cleanFileName = path.basename(String(fileName || 'file')).normalize('NFC');
    const targetFilePath = path.join(targetDir, cleanFileName);
    const alreadyExisted = fs.existsSync(targetFilePath);

    if (sourcePath && typeof sourcePath === 'string' && fs.existsSync(sourcePath)) {
      const resolvedSrc = path.resolve(sourcePath);
      const resolvedDst = path.resolve(targetFilePath);
      if (resolvedSrc !== resolvedDst) {
        await fs.promises.copyFile(resolvedSrc, resolvedDst);
      }
    } else if (base64 && typeof base64 === 'string') {
      const base64Data = base64.replace(/^data:[^;]+;base64,/, '');
      await fs.promises.writeFile(targetFilePath, Buffer.from(base64Data, 'base64'));
    } else {
      return { success: false, error: 'Nessun file sorgente o contenuto fornito' };
    }

    const cacheSuffix = mediaCat === 'video' || alreadyExisted ? `?v=${Date.now()}` : '';
    const publicUrl = `/editions/${entry.id}/media/${mediaCat}/${cleanFileName}${cacheSuffix}`;

    entry.updatedAt = new Date().toISOString();
    refreshEditionStatsInIndex(index, entry.id);
    writeIndex(index);

    console.log(`[Editions] File salvato nell'edizione ${entry.id}: ${publicUrl}`);
    return { success: true, publicUrl, edition: entry };
  }

  function activateEdition(editionId) {
    const safeId = assertSafeEditionId(editionId);
    const index = readIndex();
    const entry = index.editions.find((e) => e.id === safeId);
    if (!entry) {
      return { success: false, error: 'Edizione non trovata' };
    }
    const config = readEditionConfig(safeId);
    if (!config) {
      return { success: false, error: 'File config.json dell’edizione non trovato o corrotto' };
    }
    index.activeEditionId = safeId;
    entry.stats = computeEditionStats(config, getEditionDir(safeId));
    writeIndex(index);
    return { success: true, edition: entry, config };
  }

  function createEdition({ name, year, description = '', locked = false, initialConfig, bundleMedia = false, activate = true }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Inserisci un nome per la nuova edizione' };
    }
    if (!initialConfig || typeof initialConfig !== 'object') {
      return { success: false, error: 'Configurazione iniziale mancante' };
    }

    const index = readIndex();
    const newId = generateUniqueId(
      cleanName,
      index.editions.map((e) => e.id)
    );
    const editionDir = getEditionDir(newId);
    fs.mkdirSync(path.join(editionDir, 'media'), { recursive: true });

    const finalConfig = bundleMedia ? bundleConfigMedia(initialConfig, newId) : initialConfig;
    writeEditionConfigFile(newId, finalConfig);

    const now = new Date().toISOString();
    const parsedYear = Number(year);
    const meta = {
      id: newId,
      name: cleanName,
      year: Number.isFinite(parsedYear) && parsedYear >= 1990 && parsedYear <= 2100 ? Math.round(parsedYear) : new Date().getFullYear(),
      description: String(description || '').trim(),
      locked: Boolean(locked),
      createdAt: now,
      updatedAt: now,
      stats: computeEditionStats(finalConfig, editionDir),
    };

    index.editions.unshift(meta);
    if (activate || !index.activeEditionId) {
      index.activeEditionId = newId;
    }
    writeIndex(index);
    return { success: true, edition: meta, config: finalConfig };
  }

  function duplicateEdition(sourceId, { name, year, description, locked = false, activate = true } = {}) {
    const safeSrc = assertSafeEditionId(sourceId);
    const index = readIndex();
    const srcEntry = index.editions.find((e) => e.id === safeSrc);
    if (!srcEntry) {
      return { success: false, error: 'Edizione sorgente non trovata' };
    }
    const srcConfig = readEditionConfig(safeSrc);
    if (!srcConfig) {
      return { success: false, error: 'Configurazione sorgente non leggibile' };
    }

    const nextName = String(name || `${srcEntry.name} (Copia)`).trim();
    const nextDesc =
      description !== undefined ? String(description).trim() : `Duplicata da ${srcEntry.name}`;
    return createEdition({
      name: nextName,
      year: year ?? new Date().getFullYear(),
      description: nextDesc,
      locked: Boolean(locked),
      initialConfig: srcConfig,
      bundleMedia: true,
      activate,
    });
  }

  function updateEditionMeta(editionId, updates = {}) {
    const safeId = assertSafeEditionId(editionId);
    const index = readIndex();
    const entry = index.editions.find((e) => e.id === safeId);
    if (!entry) {
      return { success: false, error: 'Edizione non trovata' };
    }
    if (typeof updates.name === 'string' && updates.name.trim()) {
      entry.name = updates.name.trim();
    }
    if (updates.year !== undefined) {
      const y = Number(updates.year);
      if (Number.isFinite(y) && y >= 1990 && y <= 2100) {
        entry.year = Math.round(y);
      }
    }
    if (typeof updates.description === 'string') {
      entry.description = updates.description.trim();
    }
    if (typeof updates.locked === 'boolean') {
      entry.locked = updates.locked;
    }
    entry.updatedAt = new Date().toISOString();
    writeIndex(index);
    return { success: true, edition: entry };
  }

  function deleteEdition(editionId) {
    const safeId = assertSafeEditionId(editionId);
    const index = readIndex();
    const entryIdx = index.editions.findIndex((e) => e.id === safeId);
    if (entryIdx === -1) {
      return { success: false, error: 'Edizione non trovata' };
    }
    const entry = index.editions[entryIdx];
    if (entry.locked) {
      return {
        success: false,
        locked: true,
        error: `Sblocca prima il lucchetto di "${entry.name}" per poterla eliminare.`,
      };
    }
    if (index.editions.length <= 1) {
      return {
        success: false,
        error: 'Non puoi eliminare l’ultima edizione rimasta. Crea prima una nuova edizione.',
      };
    }

    const editionDir = getEditionDir(safeId);
    fs.rmSync(editionDir, { recursive: true, force: true });
    index.editions.splice(entryIdx, 1);

    let switchedTo = null;
    let switchedConfig = null;
    if (index.activeEditionId === safeId) {
      switchedTo = index.editions[0] || null;
      index.activeEditionId = switchedTo ? switchedTo.id : null;
      if (switchedTo) {
        switchedConfig = readEditionConfig(switchedTo.id);
      }
    }
    writeIndex(index);
    return {
      success: true,
      deletedId: safeId,
      activeEditionId: index.activeEditionId,
      switchedTo,
      switchedConfig,
    };
  }

  function pruneEditionMedia(editionId) {
    const safeId = assertSafeEditionId(editionId);
    const index = readIndex();
    const entry = index.editions.find((e) => e.id === safeId);
    if (!entry) {
      return { success: false, error: 'Edizione non trovata' };
    }
    if (entry.locked) {
      return { success: false, locked: true, error: 'Sblocca prima l’edizione per ottimizzarne i media.' };
    }
    const config = readEditionConfig(safeId);
    if (!config) {
      return { success: false, error: 'config.json non trovato' };
    }

    const editionDir = getEditionDir(safeId);
    const mediaRoot = path.join(editionDir, 'media');
    const referenced = collectReferencedEditionFiles(config, safeId);
    const allFiles = walkDirFiles(mediaRoot);

    let removedCount = 0;
    let freedBytes = 0;
    for (const fullPath of allFiles) {
      const rel = path.relative(mediaRoot, fullPath).split(path.sep).join('/').normalize('NFC');
      if (!referenced.has(rel)) {
        try {
          const size = fs.statSync(fullPath).size;
          fs.unlinkSync(fullPath);
          removedCount++;
          freedBytes += size;
        } catch (err) {
          console.warn('[Editions] Impossibile rimuovere media orfano:', fullPath, err);
        }
      }
    }

    entry.updatedAt = new Date().toISOString();
    entry.stats = computeEditionStats(config, editionDir);
    writeIndex(index);
    return { success: true, removedCount, freedBytes, edition: entry };
  }

  async function exportEditionPackage(editionId, destinationZipPath) {
    const safeId = assertSafeEditionId(editionId);
    const index = readIndex();
    const entry = index.editions.find((e) => e.id === safeId);
    if (!entry) {
      return { success: false, error: 'Edizione non trovata' };
    }
    const config = readEditionConfig(safeId);
    if (!config) {
      return { success: false, error: 'config.json non trovato' };
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imperio-export-'));
    try {
      // Bundle into temporary staging directory so even any shared/referenced assets are included cleanly
      const stagingConfig = JSON.parse(JSON.stringify(config));
      const mediaRoot = path.join(tmpDir, 'media');
      fs.mkdirSync(mediaRoot, { recursive: true });

      const copiedMap = new Map();
      const destHashes = new Map();

      function stageAsset(rawVal) {
        const src = resolveAssetSourcePath(rawVal, null);
        if (!src) return rawVal;
        if (copiedMap.has(src)) return copiedMap.get(src);

        const cat = getMediaCategory(src);
        const catDir = path.join(mediaRoot, cat);
        fs.mkdirSync(catDir, { recursive: true });

        const origBase = path.basename(src).normalize('NFC');
        const ext = path.extname(origBase);
        const stem = origBase.slice(0, origBase.length - ext.length);
        const srcHash = hashFileQuick(src);

        let chosenName = origBase;
        let dest = path.join(catDir, chosenName);
        let idx = 2;
        while (fs.existsSync(dest)) {
          const existingHash = destHashes.get(dest) || hashFileQuick(dest);
          destHashes.set(dest, existingHash);
          if (existingHash === srcHash) break;
          chosenName = `${stem}_${idx}${ext}`;
          dest = path.join(catDir, chosenName);
          idx++;
        }
        if (!fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
          destHashes.set(dest, srcHash);
        }
        const relPortable = `media/${cat}/${chosenName}`;
        copiedMap.set(src, relPortable);
        return relPortable;
      }

      function rewritePortable(node) {
        if (typeof node === 'string') {
          return looksLikeLocalAssetPath(node) ? stageAsset(node) : node;
        }
        if (Array.isArray(node)) return node.map(rewritePortable);
        if (node && typeof node === 'object') {
          const out = {};
          for (const [k, v] of Object.entries(node)) {
            if (
              NON_ASSET_TEXT_KEYS.has(k) ||
              k.toLowerCase().endsWith('note') ||
              k.toLowerCase().includes('notepresentatore')
            ) {
              out[k] = v;
            } else {
              out[k] = rewritePortable(v);
            }
          }
          return out;
        }
        return node;
      }

      const portableConfig = rewritePortable(stagingConfig);
      const manifest = {
        format: 'imperio-edition',
        version: INDEX_VERSION,
        name: entry.name,
        year: entry.year,
        description: entry.description || '',
        exportedAt: new Date().toISOString(),
      };

      fs.writeFileSync(path.join(tmpDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
      fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify(portableConfig, null, 2), 'utf-8');

      if (fs.existsSync(destinationZipPath)) {
        fs.unlinkSync(destinationZipPath);
      }
      // Use -0 (store) for already-compressed media or default fast zip (-1)
      await execFileAsync('/usr/bin/zip', ['-r', '-1', '-q', destinationZipPath, 'manifest.json', 'config.json', 'media'], {
        cwd: tmpDir,
      });

      const sizeBytes = fs.statSync(destinationZipPath).size;
      return { success: true, filePath: destinationZipPath, sizeBytes };
    } catch (err) {
      console.error('[Editions] Errore export pacchetto:', err);
      return { success: false, error: err.message || 'Errore durante la creazione del pacchetto' };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  async function importEditionPackage(sourceZipPath) {
    if (!sourceZipPath || !fs.existsSync(sourceZipPath)) {
      return { success: false, error: 'File pacchetto non trovato' };
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imperio-import-'));
    try {
      // Inspect zip entries first to prevent zip-slip path traversal
      const { stdout: listOut } = await execFileAsync('/usr/bin/unzip', ['-Z1', sourceZipPath]);
      const entries = listOut.split(/\r?\n/).filter(Boolean);
      for (const relEntry of entries) {
        if (relEntry.startsWith('/') || relEntry.includes('..')) {
          return { success: false, error: 'Pacchetto non sicuro: contiene percorsi non validi' };
        }
      }

      await execFileAsync('/usr/bin/unzip', ['-qq', sourceZipPath, '-d', tmpDir]);

      const configPath = path.join(tmpDir, 'config.json');
      if (!fs.existsSync(configPath)) {
        return { success: false, error: 'Pacchetto non valido: config.json mancante' };
      }

      const rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      let manifest = {};
      const manifestPath = path.join(tmpDir, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        try {
          manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        } catch {
          manifest = {};
        }
      }

      const index = readIndex();
      const baseName =
        (typeof manifest.name === 'string' && manifest.name.trim()) ||
        path.basename(sourceZipPath, path.extname(sourceZipPath)) ||
        'Edizione Importata';
      const newId = generateUniqueId(
        baseName,
        index.editions.map((e) => e.id)
      );
      const editionDir = getEditionDir(newId);
      fs.mkdirSync(path.join(editionDir, 'media'), { recursive: true });

      const bundledConfig = bundleConfigMedia(rawConfig, newId, { extraBaseDir: tmpDir });
      writeEditionConfigFile(newId, bundledConfig);

      const now = new Date().toISOString();
      const meta = {
        id: newId,
        name: baseName,
        year: Number(manifest.year) || new Date().getFullYear(),
        description:
          typeof manifest.description === 'string' && manifest.description.trim()
            ? manifest.description.trim()
            : `Importata il ${new Date().toLocaleDateString('it-IT')}`,
        locked: true,
        createdAt: now,
        updatedAt: now,
        stats: computeEditionStats(bundledConfig, editionDir),
      };

      index.editions.unshift(meta);
      writeIndex(index);

      return { success: true, edition: meta };
    } catch (err) {
      console.error('[Editions] Errore import pacchetto:', err);
      return { success: false, error: err.message || 'Impossibile importare il pacchetto' };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  return {
    editionsRootDir,
    getEditionDir,
    migrateLegacyIfNeeded,
    listEditions,
    getActiveEdition,
    saveActiveEditionConfig,
    saveAssetToActiveEdition,
    activateEdition,
    createEdition,
    duplicateEdition,
    updateEditionMeta,
    deleteEdition,
    pruneEditionMedia,
    exportEditionPackage,
    importEditionPackage,
  };
}

module.exports = {
  createEditionsManager,
  sanitizeEditionId,
  computeEditionStats,
};
