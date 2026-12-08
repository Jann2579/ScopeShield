(function (global) {
  'use strict';

  var STORAGE_KEY = 'scopeShielProject';
  var LEGACY_KEY = 'scopeshiel_project_state_v1';

  var idCounter = 0;
  var listeners = [];
  var memoryProject = null;
  var lastKnownRevision = 0;

  function generateId(prefix) {
    idCounter += 1;
    var p = prefix ? String(prefix) + '_' : 'id_';
    return p + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6) + '_' + idCounter;
  }

  function clone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  function isStorageAvailable() {
    try {
      if (typeof global.localStorage === 'undefined' || !global.localStorage) {
        return false;
      }
      var testKey = '__scopeshiel_storage_test__';
      global.localStorage.setItem(testKey, '1');
      global.localStorage.removeItem(testKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  var HAS_STORAGE = isStorageAvailable();

  function createDefaultProject() {
    return {
      originalText: "Hi! We need a refresh of our 5-page bakery website before the spring food fair. We want local cafes to order catering trays more easily online. We already have our logo and pastry photos ready. Not sure yet if we should stay on Squarespace or switch, and we'll need help with text on a couple of pages. Let me know!",
      maskedText: '',
      mode: 'Rules only',
      analysisEngine: 'Rules only',
      requestedMode: 'Rules only',
      fallbackReason: '',
      aiModel: '',
      aiSummary: '',
      masked: true,
      projectType: 'Website redesign',
      removedNotice: false,
      removedItemsCount: 0,
      quoteVerification: { verified: 0, total: 0, rejected: 0 },
      selectedItemId: 'c1',
      confirmed: [
        { id: 'c1', category: 'Deliverable', text: 'Refresh of 5-page bakery website', quote: 'refresh of our 5-page bakery website' },
        { id: 'c2', category: 'Feature', text: 'Easier online catering tray ordering for local cafes', quote: 'local cafes to order catering trays more easily online' },
        { id: 'c3', category: 'Responsibility', text: 'Client will provide existing logo and pastry photography', quote: 'already have our logo and pastry photos ready' }
      ],
      unclear: [
        { id: 'u1', quote: 'before the spring food fair', explanation: 'No exact calendar date or launch deadline is given.', question: 'What is the exact date of the spring food fair, and when do you need the site live?' },
        { id: 'u2', quote: 'help with text on a couple of pages', explanation: 'Unclear whether you are editing client drafts or writing copy from scratch.', question: 'Which specific pages need copywriting, and will you provide rough bullet points?' }
      ],
      missing: [
        { id: 'm1', topic: 'Budget range', why: 'Helps match platform and design scope to what the client can invest.', priority: 'Blocker' },
        { id: 'm2', topic: 'Hosting & platform decision', why: 'Staying on Squarespace vs. migrating changes build time and cost.', priority: 'Important' },
        { id: 'm3', topic: 'Included revision rounds', why: 'Prevents open-ended design tweaks after layout approval.', priority: 'Important' },
        { id: 'm4', topic: 'Ongoing maintenance plan', why: 'Clarifies post-launch support expectations.', priority: 'Nice-to-have' }
      ],
      conflicting: [],
      briefSummary: '',
      briefSummaryEdited: false,
      hasManualReviewEdits: false,
      reviewDirty: false,
      dodItems: [],
      dodInitialized: false,
      dismissedDodSourceIds: [],
      checklist: [],
      checklistInitialized: false,
      dismissedChecklistSourceIds: [],
      questions: [],
      questionsInitialized: false,
      dismissedQuestionSourceIds: [],
      riskRadar: [],
      hasUserDraft: false,
      projectId: null,
      createdAt: null,
      status: 'active',
      briefBuilt: false,
      revision: 1,
      updatedAt: new Date().toISOString()
    };
  }

  function buildDefaultSummary(project, options) {
    var opts = options || {};
    if (!opts.ignoreAiSummary && project && project.aiSummary && project.analysisEngine === 'AI Analysis') {
      return String(project.aiSummary);
    }
    var count = (project.confirmed || []).length;
    return (project.projectType || 'Project') + ' brief based on the client request, capturing ' + count + ' confirmed requirements and highlighting open questions to resolve before kickoff.';
  }

  function buildProjectTypeExtras(projectType) {
    if (/website/i.test(projectType || '')) {
      return [
        'Website works on mobile and desktop screens',
        'Navigation and all agreed links work',
        'Client-supplied text and images are placed in the agreed sections'
      ];
    }
    if (/logo|brand/i.test(projectType || '')) {
      return [
        'Final logo supplied in agreed file formats',
        'Approved colour palette and typography documented',
        'Artwork tested at intended print or digital sizes'
      ];
    }
    return [
      'All agreed deliverables are provided',
      'Core agreed functionality is tested',
      'Final files and handover notes are delivered'
    ];
  }

  function computeRiskRadar(project) {
    var risks = [];
    (project.missing || []).forEach(function (m) {
      var level = m.priority === 'Blocker' ? 'High' : (m.priority === 'Nice-to-have' ? 'Low' : 'Medium');
      risks.push({
        level: level,
        title: m.topic || 'Missing detail',
        reason: m.why || 'This information has not been provided.',
        sourceId: m.id,
        sourceType: 'missing'
      });
    });
    (project.unclear || []).forEach(function (u) {
      risks.push({
        level: 'Medium',
        title: u.quote || 'Unclear requirement',
        reason: u.explanation || 'This requirement needs clarification.',
        sourceId: u.id,
        sourceType: 'unclear'
      });
    });
    (project.conflicting || []).forEach(function (cf) {
      risks.push({
        level: 'High',
        title: cf.items || cf.title || 'Conflicting requirement',
        reason: cf.explanation || 'Conflicting requirements detected in client request.',
        sourceId: cf.id,
        sourceType: 'conflicting'
      });
    });
    return risks;
  }

  function ensureIds(project) {
    project.confirmed = Array.isArray(project.confirmed) ? project.confirmed.map(function (c, i) {
      return {
        id: c && c.id ? String(c.id) : generateId('c' + i),
        category: (c && c.category) || 'Deliverable',
        text: (c && c.text) || '',
        quote: (c && c.quote) || '',
        manuallyEdited: Boolean(c && c.manuallyEdited)
      };
    }) : [];

    project.unclear = Array.isArray(project.unclear) ? project.unclear.map(function (u, i) {
      return {
        id: u && u.id ? String(u.id) : generateId('u' + i),
        quote: (u && u.quote) || '',
        explanation: (u && u.explanation) || '',
        question: (u && u.question) || '',
        priority: (u && u.priority) || 'Important',
        manuallyEdited: Boolean(u && u.manuallyEdited)
      };
    }) : [];

    project.missing = Array.isArray(project.missing) ? project.missing.map(function (m, i) {
      return {
        id: m && m.id ? String(m.id) : generateId('m' + i),
        topic: (m && m.topic) || '',
        why: (m && m.why) || '',
        priority: (m && m.priority) || 'Important',
        manuallyEdited: Boolean(m && m.manuallyEdited)
      };
    }) : [];

    project.conflicting = Array.isArray(project.conflicting) ? project.conflicting.map(function (cf, i) {
      return {
        id: cf && cf.id ? String(cf.id) : generateId('cf' + i),
        items: (cf && (cf.items || cf.title)) || 'Conflicting requirement',
        explanation: (cf && cf.explanation) || '',
        quote: (cf && cf.quote) || ''
      };
    }) : [];
  }

  function syncChecklist(project) {
    var dismissed = {};
    (project.dismissedChecklistSourceIds || []).forEach(function (id) { dismissed[id] = true; });

    var existing = Array.isArray(project.checklist) ? project.checklist : [];
    if (!project.checklistInitialized && existing.length === 0) {
      project.checklist = project.confirmed.map(function (c) {
        return {
          id: generateId('cl'),
          sourceId: c.id,
          text: c.text,
          done: false,
          custom: false
        };
      });
      project.checklistInitialized = true;
      return;
    }

    project.checklistInitialized = true;
    var confirmedMap = {};
    project.confirmed.forEach(function (c) { confirmedMap[c.id] = c; });

    var bySourceId = {};
    var nextChecklist = [];

    existing.forEach(function (item) {
      if (!item) return;
      var sid = item.sourceId || null;

      // Legacy migration match: id === 'cl_' + confirmed.id or exact text match
      if (!sid && !item.custom) {
        var matched = null;
        for (var i = 0; i < project.confirmed.length; i++) {
          var c = project.confirmed[i];
          if (item.id === 'cl_' + c.id || item.text === c.text) {
            matched = c;
            break;
          }
        }
        if (matched) {
          sid = matched.id;
        } else {
          // Keep unmatched legacy items as custom so user additions are never lost
          nextChecklist.push({
            id: item.id || generateId('cl'),
            text: item.text || '',
            done: !!item.done,
            custom: true
          });
          return;
        }
      }

      if (item.custom) {
        nextChecklist.push({
          id: item.id || generateId('cl'),
          text: item.text || '',
          done: !!item.done,
          custom: true
        });
        return;
      }

      if (sid && confirmedMap[sid]) {
        bySourceId[sid] = true;
        nextChecklist.push({
          id: item.id || generateId('cl'),
          sourceId: sid,
          text: confirmedMap[sid].text,
          done: !!item.done,
          custom: false
        });
      }
    });

    // Append newly added confirmed requirements unless user dismissed them from checklist
    project.confirmed.forEach(function (c) {
      if (!bySourceId[c.id] && !dismissed[c.id]) {
        nextChecklist.push({
          id: generateId('cl'),
          sourceId: c.id,
          text: c.text,
          done: false,
          custom: false
        });
      }
    });

    project.checklist = nextChecklist;
  }

  function syncDodItems(project) {
    var dismissed = {};
    (project.dismissedDodSourceIds || []).forEach(function (id) { dismissed[id] = true; });

    var existing = Array.isArray(project.dodItems) ? project.dodItems : [];
    var confirmedMap = {};
    project.confirmed.forEach(function (c) { confirmedMap[c.id] = c; });

    var bySourceId = {};
    var nextDod = [];

    existing.forEach(function (item) {
      if (!item) return;
      var text = String(item.text || '');
      if (text.indexOf('完成: ') === 0) {
        text = 'Complete: ' + text.slice(4);
      }

      if (item.custom) {
        nextDod.push({
          id: item.id || generateId('dod'),
          text: text,
          done: !!item.done,
          custom: true,
          proposed: item.proposed !== false,
          manuallyEdited: true
        });
        return;
      }

      if (item.proposed && !item.sourceId) {
        nextDod.push({
          id: item.id || generateId('dod'),
          text: text,
          done: !!item.done,
          proposed: true,
          manuallyEdited: !!item.manuallyEdited
        });
        return;
      }

      var sid = item.sourceId || null;
      if (!sid) {
        for (var i = 0; i < project.confirmed.length; i++) {
          var c = project.confirmed[i];
          if ((item.source && (item.source === c.quote || item.source === c.text)) || text === 'Complete: ' + c.text) {
            sid = c.id;
            break;
          }
        }
      }

      if (sid && confirmedMap[sid]) {
        bySourceId[sid] = true;
        nextDod.push({
          id: item.id || generateId('dod'),
          sourceId: sid,
          source: confirmedMap[sid].quote || confirmedMap[sid].text,
          text: item.manuallyEdited ? text : ('Complete: ' + confirmedMap[sid].text),
          done: !!item.done,
          manuallyEdited: !!item.manuallyEdited
        });
      }
    });

    // Add missing linked DoD entries for confirmed requirements
    project.confirmed.forEach(function (c) {
      if (!bySourceId[c.id] && !dismissed[c.id]) {
        nextDod.push({
          id: generateId('dod'),
          sourceId: c.id,
          source: c.quote || c.text,
          text: 'Complete: ' + c.text,
          done: false
        });
      }
    });

    // Add default project-type proposed checks once (or on rebuild if none exist)
    if (!project.dodInitialized) {
      var extras = buildProjectTypeExtras(project.projectType);
      extras.forEach(function (extraText, idx) {
        var extraId = 'extra_' + idx;
        if (!dismissed[extraId] && !nextDod.some(function (d) { return d.text === extraText; })) {
          nextDod.push({
            id: generateId('dod_extra'),
            text: extraText,
            done: false,
            proposed: true
          });
        }
      });
      project.dodInitialized = true;
    }

    project.dodItems = nextDod;
  }

  function syncQuestions(project) {
    var dismissed = {};
    (project.dismissedQuestionSourceIds || []).forEach(function (id) { dismissed[id] = true; });

    var existing = Array.isArray(project.questions) ? project.questions : [];
    var missingMap = {};
    var unclearMap = {};
    project.missing.forEach(function (m) { missingMap[m.id] = m; });
    project.unclear.forEach(function (u) { unclearMap[u.id] = u; });

    if (!project.questionsInitialized && existing.length === 0) {
      var seeded = [];
      project.missing.forEach(function (m) {
        seeded.push({
          id: generateId('q'),
          sourceId: m.id,
          sourceType: 'missing',
          priority: m.priority || 'Important',
          text: 'Could you share more details about ' + (m.topic || 'this requirement').toLowerCase() + '?',
          reason: m.why || 'Helps clarify project scope.',
          custom: false
        });
      });
      project.unclear.forEach(function (u) {
        seeded.push({
          id: generateId('q'),
          sourceId: u.id,
          sourceType: 'unclear',
          priority: u.priority || 'Important',
          text: u.question || ('Could you clarify "' + (u.quote || 'this item') + '"?'),
          reason: u.explanation || 'Needs clarification before quoting.',
          custom: false
        });
      });
      project.questions = seeded;
      project.questionsInitialized = true;
      return;
    }

    project.questionsInitialized = true;
    var seenSource = {};
    var nextQuestions = [];

    existing.forEach(function (q) {
      if (!q) return;
      if (q.custom || q.origin === 'ai') {
        nextQuestions.push({
          id: q.id || generateId('q'),
          priority: q.priority || 'Important',
          text: q.text || '',
          reason: q.reason || '',
          custom: Boolean(q.custom),
          origin: q.origin || undefined,
          manuallyEdited: Boolean(q.manuallyEdited)
        });
        return;
      }

      var sid = q.sourceId || null;
      var stype = q.sourceType || null;

      if (!sid) {
        // Attempt best-effort link for migrated legacy questions
        for (var i = 0; i < project.unclear.length; i++) {
          var u = project.unclear[i];
          if (q.text === u.question) {
            sid = u.id;
            stype = 'unclear';
            break;
          }
        }
        if (!sid) {
          for (var j = 0; j < project.missing.length; j++) {
            var m = project.missing[j];
            if (q.reason === m.why || (m.topic && q.text.toLowerCase().indexOf(m.topic.toLowerCase()) !== -1)) {
              sid = m.id;
              stype = 'missing';
              break;
            }
          }
        }
        if (!sid) {
          nextQuestions.push({
            id: q.id || generateId('q'),
            priority: q.priority || 'Important',
            text: q.text || '',
            reason: q.reason || '',
            custom: true
          });
          return;
        }
      }

      if (stype === 'missing' && missingMap[sid]) {
        var ms = missingMap[sid];
        seenSource['missing:' + sid] = true;
        nextQuestions.push({
          id: q.id || generateId('q'),
          sourceId: sid,
          sourceType: 'missing',
          priority: ms.priority || q.priority || 'Important',
          text: q.manuallyEdited ? q.text : ('Could you share more details about ' + (ms.topic || 'this item').toLowerCase() + '?'),
          reason: ms.why || q.reason || '',
          manuallyEdited: !!q.manuallyEdited,
          custom: false
        });
      } else if (stype === 'unclear' && unclearMap[sid]) {
        var uc = unclearMap[sid];
        seenSource['unclear:' + sid] = true;
        nextQuestions.push({
          id: q.id || generateId('q'),
          sourceId: sid,
          sourceType: 'unclear',
          priority: uc.priority || q.priority || 'Important',
          text: uc.question || q.text || '',
          reason: uc.explanation || q.reason || '',
          custom: false
        });
      }
    });

    project.missing.forEach(function (m) {
      if (!seenSource['missing:' + m.id] && !dismissed['missing:' + m.id]) {
        nextQuestions.push({
          id: generateId('q'),
          sourceId: m.id,
          sourceType: 'missing',
          priority: m.priority || 'Important',
          text: 'Could you share more details about ' + (m.topic || 'this requirement').toLowerCase() + '?',
          reason: m.why || 'Helps clarify project scope.',
          custom: false
        });
      }
    });

    project.unclear.forEach(function (u) {
      if (!seenSource['unclear:' + u.id] && !dismissed['unclear:' + u.id]) {
        nextQuestions.push({
          id: generateId('q'),
          sourceId: u.id,
          sourceType: 'unclear',
          priority: u.priority || 'Important',
          text: u.question || ('Could you clarify "' + (u.quote || 'this item') + '"?'),
          reason: u.explanation || 'Needs clarification before quoting.',
          custom: false
        });
      }
    });

    project.questions = nextQuestions;
  }

  function normalizeAndSync(rawProject) {
    var base = createDefaultProject();
    var p = rawProject && typeof rawProject === 'object' ? clone(rawProject) : {};

    var merged = {
      originalText: typeof p.originalText === 'string' ? p.originalText : base.originalText,
      maskedText: typeof p.maskedText === 'string' ? p.maskedText : '',
      mode: typeof p.mode === 'string' ? p.mode : base.mode,
      analysisEngine: typeof p.analysisEngine === 'string' && p.analysisEngine ? p.analysisEngine : (typeof p.mode === 'string' && p.mode ? p.mode : base.analysisEngine),
      requestedMode: typeof p.requestedMode === 'string' && p.requestedMode ? p.requestedMode : (typeof p.analysisEngine === 'string' && p.analysisEngine ? p.analysisEngine : base.requestedMode),
      fallbackReason: typeof p.fallbackReason === 'string' ? p.fallbackReason : '',
      aiModel: typeof p.aiModel === 'string' ? p.aiModel : '',
      aiSummary: typeof p.aiSummary === 'string' ? p.aiSummary : '',
      masked: typeof p.masked === 'boolean' ? p.masked : base.masked,
      projectType: typeof p.projectType === 'string' ? p.projectType : base.projectType,
      removedNotice: typeof p.removedNotice === 'boolean' ? p.removedNotice : false,
      removedItemsCount: typeof p.removedItemsCount === 'number' && p.removedItemsCount >= 0 ? p.removedItemsCount : 0,
      quoteVerification: p.quoteVerification && typeof p.quoteVerification === 'object' ? {
        verified: Number(p.quoteVerification.verified) || 0,
        total: Number(p.quoteVerification.total) || 0,
        rejected: Number(p.quoteVerification.rejected) || 0
      } : { verified: 0, total: 0, rejected: 0 },
      selectedItemId: p.selectedItemId !== undefined ? p.selectedItemId : null,
      confirmed: Array.isArray(p.confirmed) ? p.confirmed : base.confirmed,
      unclear: Array.isArray(p.unclear) ? p.unclear : base.unclear,
      missing: Array.isArray(p.missing) ? p.missing : base.missing,
      conflicting: Array.isArray(p.conflicting) ? p.conflicting : [],
      briefSummary: typeof p.briefSummary === 'string' ? p.briefSummary : '',
      briefSummaryEdited: Boolean(p.briefSummaryEdited),
      hasManualReviewEdits: Boolean(p.hasManualReviewEdits),
      reviewDirty: Boolean(p.reviewDirty),
      dodItems: Array.isArray(p.dodItems) ? p.dodItems : [],
      dodInitialized: Boolean(p.dodInitialized || (Array.isArray(p.dodItems) && p.dodItems.length > 0)),
      dismissedDodSourceIds: Array.isArray(p.dismissedDodSourceIds) ? p.dismissedDodSourceIds : [],
      checklist: Array.isArray(p.checklist) ? p.checklist : [],
      checklistInitialized: Boolean(p.checklistInitialized || (Array.isArray(p.checklist) && p.checklist.length > 0)),
      dismissedChecklistSourceIds: Array.isArray(p.dismissedChecklistSourceIds) ? p.dismissedChecklistSourceIds : [],
      questions: Array.isArray(p.questions) ? p.questions : [],
      questionsInitialized: Boolean(p.questionsInitialized || (Array.isArray(p.questions) && p.questions.length > 0)),
      dismissedQuestionSourceIds: Array.isArray(p.dismissedQuestionSourceIds) ? p.dismissedQuestionSourceIds : [],
      riskRadar: [],
      hasUserDraft: Boolean(p.hasUserDraft || (p.hasUserDraft === undefined && p.originalText && p.originalText !== base.originalText && !p.isDefaultFallback)),
      projectId: typeof p.projectId === 'string' && p.projectId ? p.projectId : null,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : null,
      status: p.status === 'completed' ? 'completed' : 'active',
      briefBuilt: Boolean(p.briefBuilt),
      revision: typeof p.revision === 'number' && p.revision > 0 ? p.revision : 1,
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString()
    };

    ensureIds(merged);
    syncChecklist(merged);
    syncDodItems(merged);
    syncQuestions(merged);
    merged.riskRadar = computeRiskRadar(merged);

    if (!merged.briefSummaryEdited && !merged.briefSummary) {
      merged.briefSummary = buildDefaultSummary(merged);
    }

    return merged;
  }

  function readRawFromStorage() {
    if (!HAS_STORAGE) {
      return memoryProject ? clone(memoryProject) : null;
    }

    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }

      // Migrate legacy key seamlessly if present
      var legacyRaw = global.localStorage.getItem(LEGACY_KEY);
      if (legacyRaw) {
        var legacyParsed = JSON.parse(legacyRaw);
        if (legacyParsed && typeof legacyParsed === 'object') {
          var migrated = normalizeAndSync(legacyParsed);
          migrated.hasUserDraft = true;
          writeRawToStorage(migrated);
          try {
            global.localStorage.removeItem(LEGACY_KEY);
          } catch (removeErr) {}
          return migrated;
        }
      }
    } catch (e) {
      // Corrupt JSON or blocked storage: fall back safely without crashing
      return memoryProject ? clone(memoryProject) : null;
    }
    return null;
  }

  function writeRawToStorage(project) {
    memoryProject = clone(project);
    lastKnownRevision = project.revision || lastKnownRevision;
    if (!HAS_STORAGE) return;
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch (e) {
      // Storage quota or private mode error — keep in-memory copy
    }
  }

  function notifyListeners(project) {
    var snapshot = clone(project);
    listeners.forEach(function (fn) {
      try {
        fn(snapshot);
      } catch (e) {}
    });
  }

  function getProject() {
    var stored = readRawFromStorage();
    if (!stored) {
      var initial = normalizeAndSync(createDefaultProject());
      initial.hasUserDraft = false;
      writeRawToStorage(initial);
      return clone(initial);
    }
    var normalized = normalizeAndSync(stored);
    lastKnownRevision = normalized.revision;
    return clone(normalized);
  }

  function syncToDashboardStore(project, source) {
    if (!project || !project.hasUserDraft) return;
    if (global.ScopeShieldStore && typeof global.ScopeShieldStore.upsertFromState === 'function') {
      var record = global.ScopeShieldStore.upsertFromState(project, {
        source: source || 'sync',
        skipActiveWrite: true
      });
      if (record) {
        project.projectId = record.id;
        project.createdAt = record.createdAt;
        project.status = record.status;
      }
    }
  }

  function saveProject(project, options) {
    var opts = options || {};
    var currentStored = readRawFromStorage();
    var currentRev = currentStored && typeof currentStored.revision === 'number' ? currentStored.revision : 0;

    var incoming = clone(project || {});
    // Guard against accidentally overwriting newer cross-tab/cross-page data unless explicitly forced
    if (!opts.force && currentRev > lastKnownRevision && typeof incoming.revision === 'number' && incoming.revision < currentRev) {
      incoming = Object.assign({}, currentStored, incoming, { revision: currentRev });
    }

    var next = normalizeAndSync(incoming);
    next.revision = Math.max(currentRev, typeof incoming.revision === 'number' ? incoming.revision : 0) + 1;
    next.updatedAt = new Date().toISOString();

    if (!opts.skipStoreSync) {
      syncToDashboardStore(next, opts.source || 'sync');
    }

    writeRawToStorage(next);
    notifyListeners(next);
    return clone(next);
  }

  function mutateProject(mutator, source) {
    var latest = getProject();
    mutator(latest);
    latest.hasUserDraft = true;
    return saveProject(latest, { force: true, source: source || 'sync' });
  }

  function findRequirementLocation(project, id, preferredType) {
    var types = preferredType ? [preferredType] : ['confirmed', 'unclear', 'missing'];
    for (var t = 0; t < types.length; t++) {
      var type = types[t];
      var arr = project[type] || [];
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].id === id) {
          return { type: type, index: i, item: arr[i] };
        }
      }
    }
    return null;
  }

  function updateRequirement(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      var loc = findRequirementLocation(project, id);
      if (!loc) return;
      var target = loc.item;
      Object.keys(updates).forEach(function (key) {
        if (key !== 'id') {
          target[key] = updates[key];
        }
      });
      target.manuallyEdited = true;
      project.hasManualReviewEdits = true;
      project.reviewDirty = true;
      if (!project.briefSummaryEdited) {
        project.briefSummary = buildDefaultSummary(project);
      }
    }, 'review');
  }

  function addRequirement(type, item) {
    var validType = type === 'confirmed' || type === 'unclear' || type === 'missing' ? type : 'confirmed';
    var entry = clone(item || {});
    var prefix = validType === 'confirmed' ? 'c' : (validType === 'unclear' ? 'u' : 'm');
    if (!entry.id) {
      entry.id = generateId(prefix);
    }
    return mutateProject(function (project) {
      project[validType].push(entry);
      project.hasManualReviewEdits = true;
      project.reviewDirty = true;
      if (!project.briefSummaryEdited) {
        project.briefSummary = buildDefaultSummary(project);
      }
    }, 'review');
  }

  function deleteRequirement(type, id) {
    var targetId = id || type;
    var preferredType = id ? type : null;
    if (!targetId) return getProject();
    return mutateProject(function (project) {
      var loc = findRequirementLocation(project, targetId, preferredType);
      if (!loc) return;
      project[loc.type].splice(loc.index, 1);
      if (project.selectedItemId === targetId) {
        project.selectedItemId = project.confirmed[0] ? project.confirmed[0].id : null;
      }
      project.hasManualReviewEdits = true;
      project.reviewDirty = true;
      if (!project.briefSummaryEdited) {
        project.briefSummary = buildDefaultSummary(project);
      }
    }, 'review');
  }

  function updateChecklistItem(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      project.checklistInitialized = true;
      for (var i = 0; i < project.checklist.length; i++) {
        var item = project.checklist[i];
        if (item.id === id) {
          if (typeof updates.done === 'boolean') item.done = updates.done;
          if (typeof updates.text === 'string') {
            item.text = updates.text;
            // Sync back to linked confirmed requirement if applicable
            if (item.sourceId) {
              for (var j = 0; j < project.confirmed.length; j++) {
                if (project.confirmed[j].id === item.sourceId) {
                  project.confirmed[j].text = updates.text;
                  project.reviewDirty = true;
                  break;
                }
              }
            }
          }
          break;
        }
      }
    });
  }

  function addChecklistItem(item) {
    var entry = clone(item || {});
    return mutateProject(function (project) {
      project.checklistInitialized = true;
      project.checklist.push({
        id: entry.id || generateId('cl'),
        text: entry.text || '',
        done: !!entry.done,
        custom: true
      });
    });
  }

  function deleteChecklistItem(id) {
    if (!id) return getProject();
    return mutateProject(function (project) {
      project.checklistInitialized = true;
      var next = [];
      project.checklist.forEach(function (item) {
        if (item.id === id) {
          if (item.sourceId && project.dismissedChecklistSourceIds.indexOf(item.sourceId) === -1) {
            project.dismissedChecklistSourceIds.push(item.sourceId);
          }
        } else {
          next.push(item);
        }
      });
      project.checklist = next;
    });
  }

  function updateClientQuestion(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      project.questionsInitialized = true;
      for (var i = 0; i < project.questions.length; i++) {
        var q = project.questions[i];
        if (q.id === id) {
          if (typeof updates.text === 'string') {
            q.text = updates.text;
            q.manuallyEdited = true;
          }
          if (typeof updates.reason === 'string') q.reason = updates.reason;
          if (typeof updates.priority === 'string') q.priority = updates.priority;

          // Sync edits back to linked source item in Review
          if (q.sourceId && q.sourceType === 'unclear') {
            project.unclear.forEach(function (u) {
              if (u.id === q.sourceId) {
                if (typeof updates.text === 'string') u.question = updates.text;
                if (typeof updates.reason === 'string') u.explanation = updates.reason;
                if (typeof updates.priority === 'string') u.priority = updates.priority;
              }
            });
          } else if (q.sourceId && q.sourceType === 'missing') {
            project.missing.forEach(function (m) {
              if (m.id === q.sourceId) {
                if (typeof updates.reason === 'string') m.why = updates.reason;
                if (typeof updates.priority === 'string') m.priority = updates.priority;
              }
            });
          }
          break;
        }
      }
    });
  }

  function addClientQuestion(item) {
    var entry = clone(item || {});
    return mutateProject(function (project) {
      project.questionsInitialized = true;
      project.questions.push({
        id: entry.id || generateId('q'),
        priority: entry.priority || 'Important',
        text: entry.text || '',
        reason: entry.reason || 'Added during client question review.',
        custom: true
      });
    });
  }

  function deleteClientQuestion(id) {
    if (!id) return getProject();
    return mutateProject(function (project) {
      project.questionsInitialized = true;
      var next = [];
      project.questions.forEach(function (q) {
        if (q.id === id) {
          if (q.sourceId && q.sourceType) {
            var key = q.sourceType + ':' + q.sourceId;
            if (project.dismissedQuestionSourceIds.indexOf(key) === -1) {
              project.dismissedQuestionSourceIds.push(key);
            }
          }
        } else {
          next.push(q);
        }
      });
      project.questions = next;
    });
  }

  function updateDefinitionOfDone(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      project.dodInitialized = true;
      for (var i = 0; i < project.dodItems.length; i++) {
        var item = project.dodItems[i];
        if (item.id === id) {
          if (typeof updates.done === 'boolean') item.done = updates.done;
          if (typeof updates.text === 'string') {
            item.text = updates.text;
            item.manuallyEdited = true;
          }
          break;
        }
      }
    });
  }

  function addDefinitionOfDone(item) {
    var entry = clone(item || {});
    return mutateProject(function (project) {
      project.dodInitialized = true;
      project.dodItems.push({
        id: entry.id || generateId('dod'),
        text: entry.text || '',
        done: !!entry.done,
        custom: true,
        proposed: true,
        manuallyEdited: true
      });
    });
  }

  function deleteDefinitionOfDone(id) {
    if (!id) return getProject();
    return mutateProject(function (project) {
      project.dodInitialized = true;
      var next = [];
      project.dodItems.forEach(function (item) {
        if (item.id === id) {
          if (item.sourceId && project.dismissedDodSourceIds.indexOf(item.sourceId) === -1) {
            project.dismissedDodSourceIds.push(item.sourceId);
          }
        } else {
          next.push(item);
        }
      });
      project.dodItems = next;
    });
  }

  function rebuildBrief(options) {
    var opts = options || {};
    return mutateProject(function (project) {
      if (opts.replaceAiSummary) {
        project.aiSummary = '';
        project.briefSummaryEdited = false;
        project.briefSummary = buildDefaultSummary(project, { ignoreAiSummary: true });
      } else if (opts.resetSummary || !project.briefSummaryEdited) {
        if (project.aiSummary && project.analysisEngine === 'AI Analysis') {
          project.briefSummary = project.aiSummary;
        } else {
          project.briefSummary = buildDefaultSummary(project);
        }
        project.briefSummaryEdited = false;
      }
      project.reviewDirty = false;
      project.briefBuilt = true;
      project.dismissedDodSourceIds = [];
      project.dodInitialized = false;
    }, 'brief');
  }

  function startAnalysisProject(analysisPayload) {
    var payload = clone(analysisPayload || {});
    var current = readRawFromStorage();
    var reuseExisting = current && current.hasUserDraft && current.projectId && !payload.forceNew;
    var engine = payload.analysisEngine || payload.mode || 'Rules only';
    var incomingQuestions = Array.isArray(payload.questions) ? payload.questions : [];
    var incomingSummary = typeof payload.briefSummary === 'string' ? payload.briefSummary : (typeof payload.aiSummary === 'string' ? payload.aiSummary : '');
    var fresh = normalizeAndSync({
      originalText: payload.originalText || '',
      maskedText: typeof payload.maskedText === 'string' ? payload.maskedText : '',
      mode: engine,
      analysisEngine: engine,
      requestedMode: payload.requestedMode || engine,
      fallbackReason: payload.fallbackReason || '',
      aiModel: payload.aiModel || '',
      aiSummary: typeof payload.aiSummary === 'string' ? payload.aiSummary : '',
      masked: Boolean(payload.masked),
      projectType: payload.projectType || 'Freelance project',
      removedNotice: Boolean(payload.removedNotice || (payload.removedItemsCount && payload.removedItemsCount > 0)),
      removedItemsCount: Number(payload.removedItemsCount) || 0,
      quoteVerification: payload.quoteVerification || null,
      selectedItemId: payload.selectedItemId || (payload.confirmed && payload.confirmed[0] ? payload.confirmed[0].id : null),
      confirmed: payload.confirmed || [],
      unclear: payload.unclear || [],
      missing: payload.missing || [],
      conflicting: payload.conflicting || [],
      briefSummary: incomingSummary,
      briefSummaryEdited: false,
      hasManualReviewEdits: false,
      reviewDirty: false,
      briefBuilt: false,
      dodItems: [],
      dodInitialized: false,
      dismissedDodSourceIds: [],
      checklist: [],
      checklistInitialized: false,
      dismissedChecklistSourceIds: [],
      questions: incomingQuestions,
      questionsInitialized: false,
      dismissedQuestionSourceIds: [],
      projectId: payload.projectId || (reuseExisting ? current.projectId : null),
      createdAt: payload.createdAt || (reuseExisting ? current.createdAt : null),
      status: payload.status || (reuseExisting ? current.status : 'active'),
      hasUserDraft: true
    });
    return saveProject(fresh, { force: true, source: 'analyze' });
  }

  function resetProject() {
    if (HAS_STORAGE) {
      try {
        global.localStorage.removeItem(STORAGE_KEY);
        global.localStorage.removeItem(LEGACY_KEY);
      } catch (e) {}
    }
    var emptyDraft = normalizeAndSync({
      originalText: '',
      maskedText: '',
      mode: 'Rules only',
      analysisEngine: 'Rules only',
      requestedMode: 'Rules only',
      fallbackReason: '',
      aiModel: '',
      aiSummary: '',
      masked: true,
      projectType: 'Freelance project',
      removedNotice: false,
      removedItemsCount: 0,
      quoteVerification: { verified: 0, total: 0, rejected: 0 },
      selectedItemId: null,
      confirmed: [],
      unclear: [],
      missing: [],
      conflicting: [],
      briefSummary: '',
      briefSummaryEdited: false,
      hasManualReviewEdits: false,
      reviewDirty: false,
      dodItems: [],
      dodInitialized: true,
      checklist: [],
      checklistInitialized: true,
      questions: [],
      questionsInitialized: true,
      hasUserDraft: false
    });
    memoryProject = clone(emptyDraft);
    lastKnownRevision = emptyDraft.revision;
    notifyListeners(emptyDraft);
    return clone(emptyDraft);
  }

  function subscribe(callback) {
    if (typeof callback !== 'function') {
      return function () {};
    }
    listeners.push(callback);
    return function unsubscribe() {
      listeners = listeners.filter(function (fn) { return fn !== callback; });
    };
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('storage', function (event) {
      if (event.key === STORAGE_KEY || event.key === LEGACY_KEY) {
        var latest = getProject();
        notifyListeners(latest);
      }
    });
  }

  global.ScopeShielDataManager = {
    STORAGE_KEY: STORAGE_KEY,
    LEGACY_KEY: LEGACY_KEY,
    generateId: generateId,
    buildDefaultSummary: buildDefaultSummary,
    computeRiskRadar: computeRiskRadar,
    getProject: getProject,
    saveProject: saveProject,
    startAnalysisProject: startAnalysisProject,
    updateRequirement: updateRequirement,
    addRequirement: addRequirement,
    deleteRequirement: deleteRequirement,
    updateChecklistItem: updateChecklistItem,
    addChecklistItem: addChecklistItem,
    deleteChecklistItem: deleteChecklistItem,
    updateClientQuestion: updateClientQuestion,
    addClientQuestion: addClientQuestion,
    deleteClientQuestion: deleteClientQuestion,
    updateDefinitionOfDone: updateDefinitionOfDone,
    addDefinitionOfDone: addDefinitionOfDone,
    deleteDefinitionOfDone: deleteDefinitionOfDone,
    rebuildBrief: rebuildBrief,
    resetProject: resetProject,
    subscribe: subscribe
  };
})(typeof window !== 'undefined' ? window : globalThis);
