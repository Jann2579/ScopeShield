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
      riskRadarInitialized: false,
      dismissedRiskKeys: [],
      approvedBaseline: {
        established: false,
        establishedAt: null,
        projectType: '',
        originalText: '',
        confirmed: [],
        deliverables: [],
        notes: ''
      },
      followUpMessages: [],
      clientReplyThreads: [],
      scopeChangeHistory: [],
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

  function buildRequirementExtras(project) {
    var text = String((project && project.originalText) || '').toLowerCase();
    var projectType = String((project && project.projectType) || '');
    var extras = [];

    function pushUnique(label) {
      if (extras.indexOf(label) === -1) extras.push(label);
    }

    if (/\b(responsive|mobile|ios|android)\b/.test(text) || /website/i.test(projectType)) {
      pushUnique('Verified responsive layout and navigation on mobile and desktop screens');
    }
    if (/\b(checkout|payment|stripe|cart|e-?commerce|order)\b/.test(text)) {
      pushUnique('End-to-end cart, checkout, and payment integration tested in sandbox');
    }
    if (/\b(product|catalogue|catalog|listing)\b/.test(text)) {
      pushUnique('Product listing, detail pages, and supplied imagery populated accurately');
    }
    if (/\b(content|copy|text)\b/.test(text)) {
      pushUnique('Final client-approved copy and content placed in all agreed sections');
    }
    if (/\b(mailchimp|whatsapp|form|email)\b/.test(text)) {
      pushUnique('Lead capture, form submission, and third-party notification flow verified');
    }

    if (/logo|brand/i.test(projectType)) {
      pushUnique('Final logo supplied in agreed vector and web file formats');
      pushUnique('Approved colour palette and typography documented');
      pushUnique('Artwork tested at intended print or digital sizes');
    } else if (/website/i.test(projectType)) {
      pushUnique('Navigation and all agreed links tested without errors');
      pushUnique('Client-supplied text and images placed in the agreed sections');
    } else {
      pushUnique('All agreed deliverables reviewed and accepted against scope');
      pushUnique('Core functionality tested and final handover notes delivered');
    }

    return extras.slice(0, 5);
  }

  function formatDodCriterion(confirmedItem) {
    var cat = (confirmedItem && confirmedItem.category) || 'Deliverable';
    var txt = String((confirmedItem && confirmedItem.text) || '').trim();
    if (!txt) return '';
    if (cat === 'Responsibility') return 'Client asset handover verified: ' + txt;
    if (cat === 'Budget') return 'Budget and payment milestones confirmed: ' + txt;
    if (cat === 'Date') return 'Delivery timeline milestone agreed: ' + txt;
    return 'Delivered & verified: ' + txt;
  }

  function normalizeRiskLevel(level) {
    if (level === 'High' || level === 'Medium' || level === 'Low') return level;
    return 'Medium';
  }

  function normalizeRiskStatus(status) {
    if (status === 'Open' || status === 'Monitoring' || status === 'Resolved') return status;
    return 'Open';
  }

  function extractMatchedPhrase(text, re) {
    var m = String(text || '').match(re);
    return m && m[0] ? m[0].trim() : '';
  }

  function hasResolvedDomainClarification(confirmed, domain) {
    return (confirmed || []).some(function (c) {
      if (!c || c.clarificationSource !== 'client-reply-loop') return false;
      var combined = [c.text || '', c.quote || '', c.category || ''].join(' ').toLowerCase();
      if (domain === 'content') return /\b(copy|text|content|write|draft|provide|pages|bullet points)\b/i.test(combined);
      if (domain === 'platform') return c.category === 'Platform' || /\b(squarespace|shopify|wordpress|webflow|wix|react|next\.?js|platform|hosting)\b/i.test(combined);
      if (domain === 'timeline') return c.category === 'Date' || /\b(date|deadline|launch|timeline|weeks?|days?|months?)\b/i.test(combined);
      return false;
    });
  }

  function computeRiskRadar(project) {
    var risks = [];
    var seenKeys = {};
    var text = String((project && project.originalText) || '');
    var lower = text.toLowerCase();
    var confirmed = Array.isArray(project && project.confirmed) ? project.confirmed : [];
    var unclear = Array.isArray(project && project.unclear) ? project.unclear : [];
    var missing = Array.isArray(project && project.missing) ? project.missing : [];
    var conflicting = Array.isArray(project && project.conflicting) ? project.conflicting : [];
    var questions = Array.isArray(project && project.questions) ? project.questions : [];

    if (!text.trim() && !confirmed.length && !unclear.length && !missing.length && !conflicting.length && !questions.length) {
      return [];
    }

    function addRisk(key, risk) {
      var safeKey = key || ('risk_' + risks.length);
      if (seenKeys[safeKey]) return;
      seenKeys[safeKey] = true;
      risk.key = safeKey;
      risk.id = risk.id || ('risk_' + safeKey.replace(/[^a-z0-9_-]/gi, '_'));
      risk.level = normalizeRiskLevel(risk.level);
      risk.status = normalizeRiskStatus(risk.status);
      risk.sourceEvidence = risk.sourceEvidence ? String(risk.sourceEvidence) : '';
      risks.push(risk);
    }

    // 1. Missing requirements
    missing.forEach(function (m) {
      var topic = String(m.topic || 'Missing detail');
      var topicLower = topic.toLowerCase();
      var category = 'Missing requirement';
      var mitigation = 'Confirm this decision with the client in writing before project kickoff.';

      if (/\b(date|deadline|launch|timeline|schedule)\b/.test(topicLower)) {
        category = 'Unclear deadline';
        mitigation = 'Lock in an exact calendar delivery date and intermediate review milestones before starting.';
      } else if (/\b(content|copy|product|quantity|assets|images|text)\b/.test(topicLower)) {
        category = 'Missing content';
        mitigation = 'Set a fixed deadline for client content handover and specify that delays shift the launch date.';
      } else if (/\b(hosting|platform|domain|store|account|vendor|payment|api)\b/.test(topicLower)) {
        category = 'Dependency';
        mitigation = 'Collect required account access, platform decisions, and third-party credentials upfront.';
      } else if (/\b(budget|revision|maintenance)\b/.test(topicLower)) {
        category = 'Scope ambiguity';
        mitigation = /\bbudget\b/.test(topicLower)
          ? 'Confirm an approved budget range before finalizing architecture and deliverable scope.'
          : 'Define exact included revision rounds or post-launch support terms in the agreement.';
      }

      var level = m.priority === 'Blocker' ? 'High' : (m.priority === 'Nice-to-have' ? 'Low' : 'Medium');
      addRisk('missing:' + m.id, {
        level: level,
        category: category,
        title: topic,
        reason: m.why || 'This information has not been provided in the request.',
        sourceEvidence: 'Not specified in original request (' + topic + ')',
        mitigation: mitigation,
        status: 'Open',
        sourceId: m.id,
        sourceType: 'missing'
      });
    });

    // 2. Unclear requirements
    unclear.forEach(function (u) {
      var quote = String(u.quote || 'Unclear requirement');
      var quoteLower = quote.toLowerCase();
      var category = 'Unclear requirement';
      var level = u.priority === 'Blocker' ? 'High' : (u.priority === 'Nice-to-have' ? 'Low' : 'Medium');
      var mitigation = 'Send a focused clarification question and document the agreed boundary in the brief.';

      if (/\b(before|next month|october|january|weeks?|days?|urgent|asap|deadline|launch|ready)\b/.test(quoteLower)) {
        category = 'Unclear deadline';
        if (/\b(urgent|asap|rush)\b/.test(quoteLower) || /\b(1?\d|20|21)\s+days?\b/.test(quoteLower)) {
          level = 'High';
        }
        mitigation = 'Confirm the exact target date, client review turnaround, and whether rush delivery applies.';
      } else if (/\b(text|copy|content|not yet decided|undecided)\b/.test(quoteLower)) {
        category = 'Missing content';
        mitigation = 'Clarify whether the client supplies final copy or if copywriting should be quoted separately.';
      } else if (/\b(mailchimp|squarespace|shopify|wordpress|payment|stripe|api)\b/.test(quoteLower)) {
        category = 'Dependency';
        mitigation = 'Verify platform ownership, API access, and integration requirements before committing to estimates.';
      } else if (/\b(modern|minimal|clean|timeless|trendy|simple)\b/.test(quoteLower)) {
        if (u.priority !== 'Blocker') level = 'Low';
        mitigation = 'Request 2–3 reference examples and explicitly list what is included in the design scope.';
      }

      addRisk('unclear:' + u.id, {
        level: level,
        category: category,
        title: quote,
        reason: u.explanation || 'This requirement needs clarification before quoting.',
        sourceEvidence: quote,
        mitigation: mitigation,
        status: 'Open',
        sourceId: u.id,
        sourceType: 'unclear'
      });
    });

    // 3. Conflicting requirements (AI-detected + rule-based)
    conflicting.forEach(function (cf, idx) {
      if (!cf || typeof cf !== 'object') return;
      var cfId = cf.id ? String(cf.id) : ('idx_' + idx);
      addRisk('conflicting:' + cfId, {
        level: 'High',
        category: 'Conflicting requirements',
        title: cf.items || cf.title || 'Conflicting requirement',
        reason: cf.explanation || 'Conflicting requirements detected in client request.',
        sourceEvidence: cf.quote || cf.items || 'Conflicting statements detected',
        mitigation: 'Clarify both competing expectations with the client and agree on a single scope baseline.',
        status: 'Open',
        sourceId: cfId,
        sourceType: 'conflicting'
      });
    });

    var hasOpenCopyUnclear = unclear.some(function (u) {
      return /\b(text|copy|content|not yet decided|undecided)\b/i.test((u.quote || '') + ' ' + (u.explanation || ''));
    });
    var hasOpenPlatformGap = missing.some(function (m) {
      return /\b(platform|hosting|squarespace|shopify|wordpress)\b/i.test(m.topic || '');
    }) || unclear.some(function (u) {
      return /\b(platform|squarespace|shopify|wordpress|switch|mailchimp)\b/i.test(u.quote || '');
    });
    var hasOpenTimelineGap = missing.some(function (m) {
      return /\b(date|deadline|launch|timeline)\b/i.test(m.topic || '');
    }) || unclear.some(function (u) {
      return /\b(before|next month|october|january|weeks?|days?|urgent|asap|deadline|launch|fair)\b/i.test(u.quote || '');
    });

    var hasClientProvidesAssets = /\b(client will provide|already have our|provide product images|photos ready)\b/i.test(text) ||
      confirmed.some(function (c) { return c.category === 'Responsibility'; });
    var undecidedContentRe = /\b(content is not yet decided|not yet decided|help with text|content.*tbd|copy.*tbd)\b/i;
    var hasUndecidedContent = undecidedContentRe.test(text) && !(hasResolvedDomainClarification(confirmed, 'content') && !hasOpenCopyUnclear);

    if (hasClientProvidesAssets && hasUndecidedContent) {
      addRisk('conflict:content_responsibility', {
        level: 'High',
        category: 'Conflicting requirements',
        title: 'Client asset handover conflicts with undecided content',
        reason: 'The request states the client will supply media/assets, while website copy or content remains undecided.',
        sourceEvidence: extractMatchedPhrase(text, undecidedContentRe) || 'Client assets vs. undecided copy in request',
        mitigation: 'Separate image handover from copywriting deliverables and set a firm content freeze date.',
        status: 'Open',
        sourceType: 'conflict'
      });
    } else if (hasUndecidedContent) {
      addRisk('text:missing_content', {
        level: 'High',
        category: 'Missing content',
        title: 'Website content not yet decided',
        reason: 'Pages cannot be finalized or tested accurately while copy and content remain undecided.',
        sourceEvidence: extractMatchedPhrase(text, undecidedContentRe) || 'Undecided copy/content in request',
        mitigation: 'Add a content freeze milestone and clarify whether placeholder text or copywriting is included.',
        status: 'Open',
        sourceType: 'analysis'
      });
    }

    var platformUncertainRe = /\b(not sure yet if|stay on squarespace or switch|maybe connect|or switch)\b/i;
    var hasPlatformUncertain = platformUncertainRe.test(text) && !(hasResolvedDomainClarification(confirmed, 'platform') && !hasOpenPlatformGap);
    var hasSpecificFeature = confirmed.some(function (c) { return c.category === 'Feature' || c.category === 'Deliverable'; });
    if (hasPlatformUncertain && hasSpecificFeature) {
      addRisk('conflict:platform_vs_features', {
        level: 'Medium',
        category: 'Conflicting requirements',
        title: 'Platform choice undecided despite specific feature scope',
        reason: 'Deliverables and integrations depend on whether the build stays on the current platform or migrates.',
        sourceEvidence: extractMatchedPhrase(text, platformUncertainRe) || 'Undecided platform phrase in request',
        mitigation: 'Confirm platform selection before finalizing architecture, estimates, or integration scope.',
        status: 'Open',
        sourceType: 'conflict'
      });
    }

    var simpleClaimRe = /\b(nothing crazy|simple|just clean|quick quote|minimal)\b/i;
    var hasSimpleClaim = simpleClaimRe.test(text);
    var complexScopeCount = confirmed.length;
    var heavyFeaturesRe = /\b(e-?commerce|payment gateway|checkout|shopping cart|ios and android|live walk maps)\b/i;
    var hasHeavyFeatures = heavyFeaturesRe.test(text);
    var daysMatch = lower.match(/\bwithin\s+(\d+)\s+days?\b|\b(\d+)\s+days?\b/);
    var weeksMatch = lower.match(/\bin\s+(\d+)\s+weeks?\b/);
    var tightDays = daysMatch ? parseInt(daysMatch[1] || daysMatch[2], 10) : null;
    var tightWeeks = weeksMatch ? parseInt(weeksMatch[1], 10) : null;
    var isTightTimeline = (tightDays !== null && tightDays <= 25) || (tightWeeks !== null && tightWeeks <= 8) || /\b(urgent|asap|rush)\b/i.test(text);
    var budgetMatch = text.match(/\$\s?([\d,]+)/);
    var statedBudget = budgetMatch ? parseInt(budgetMatch[1].replace(/,/g, ''), 10) : null;
    var isLowBudgetHeavy = statedBudget !== null && statedBudget <= 5000 && (hasHeavyFeatures || complexScopeCount >= 3);

    if (hasSimpleClaim && (hasHeavyFeatures || complexScopeCount >= 4)) {
      addRisk('conflict:simplicity_vs_scope', {
        level: 'Medium',
        category: 'Conflicting requirements',
        title: 'Requested simplicity conflicts with multi-part scope',
        reason: 'The client describes the build as simple or lightweight while requesting multiple deliverables or integrations.',
        sourceEvidence: extractMatchedPhrase(text, simpleClaimRe) || 'Simplicity wording vs. multi-item scope',
        mitigation: 'Walk through each requested page and feature line-by-line to align expectations on effort and cost.',
        status: 'Open',
        sourceType: 'conflict'
      });
    }

    if ((hasHeavyFeatures && isTightTimeline) || isLowBudgetHeavy) {
      addRisk('conflict:constraints_vs_scope', {
        level: 'High',
        category: 'Conflicting requirements',
        title: isLowBudgetHeavy ? 'Stated budget conflicts with multi-platform scope' : 'Tight timeline conflicts with multi-feature scope',
        reason: isLowBudgetHeavy
          ? 'Delivering the requested scope (' + complexScopeCount + ' confirmed items) on a $' + statedBudget.toLocaleString() + ' budget requires prioritization.'
          : 'Delivering full functionality (' + complexScopeCount + ' confirmed items) within the stated short timeframe increases delivery risk.',
        sourceEvidence: isLowBudgetHeavy
          ? (budgetMatch ? budgetMatch[0] : 'Low stated budget')
          : (extractMatchedPhrase(text, /\b(within\s+\d+\s+days?|in\s+\d+\s+weeks?|urgent|asap|rush)\b/i) || 'Short target timeframe'),
        mitigation: 'Propose a phased MVP rollout or adjust timeline and budget before signing off on scope.',
        status: 'Open',
        sourceType: 'conflict'
      });
    } else if (hasHeavyFeatures && complexScopeCount >= 4) {
      addRisk('text:unrealistic', {
        level: 'Medium',
        category: 'Unrealistic expectations',
        title: 'Complex feature scope requires phasing',
        reason: 'Multiple interconnected deliverables and integrations require structured milestones and buffer time.',
        sourceEvidence: extractMatchedPhrase(text, heavyFeaturesRe) || (complexScopeCount + ' confirmed scope items'),
        mitigation: 'Propose a phased rollout (core MVP first) and include integration testing buffers.',
        status: 'Open',
        sourceType: 'analysis'
      });
    }

    var distinctMonths = text.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/gi) || [];
    var hasTimelineResolved = hasResolvedDomainClarification(confirmed, 'timeline') && !hasOpenTimelineGap;
    if (!hasTimelineResolved && ((distinctMonths.length >= 2) || (distinctMonths.length >= 1 && (tightDays !== null || tightWeeks !== null)))) {
      addRisk('conflict:timeline_dates', {
        level: 'High',
        category: 'Conflicting requirements',
        title: 'Multiple or conflicting timeline targets mentioned',
        reason: 'The request references competing target timeframes that must be reconciled into one launch date.',
        sourceEvidence: distinctMonths.join(', '),
        mitigation: 'Confirm one authoritative launch deadline and align all milestone dates to it.',
        status: 'Open',
        sourceType: 'conflict'
      });
    }

    // 4. Dependencies from request text
    var externalDepRe = /\b(payment gateway|stripe|paypal|mailchimp|squarespace|whatsapp|app store|hosting|domain)\b/i;
    if (externalDepRe.test(text)) {
      addRisk('text:dependency_external', {
        level: 'Medium',
        category: 'Dependency',
        title: 'Third-party platform or gateway dependency',
        reason: 'External accounts, API keys, or approval processes can delay testing and launch if not ready early.',
        sourceEvidence: extractMatchedPhrase(text, externalDepRe) || 'Third-party dependency in request',
        mitigation: 'Request client account credentials, sandbox access, and provider confirmation in week 1.',
        status: 'Open',
        sourceType: 'analysis'
      });
    }

    var clientAssetsRe = /\b(client will provide|already have our)\b/i;
    if (clientAssetsRe.test(text)) {
      var assetsReady = /\balready have\b/i.test(text);
      addRisk('text:dependency_client_assets', {
        level: assetsReady ? 'Low' : 'Medium',
        category: 'Dependency',
        title: 'Client-supplied media & assets dependency',
        reason: assetsReady
          ? 'Client states assets are ready, though file formats and resolutions still need verification.'
          : 'Project completion depends on timely delivery of client-provided images and brand assets.',
        sourceEvidence: extractMatchedPhrase(text, /\b(client will provide[^.!?\n]*|already have our[^.!?\n]*)\b/i) || 'Client asset handover mention',
        mitigation: 'Collect and audit all client media files before build begins, with a clear asset handover date.',
        status: 'Open',
        sourceType: 'analysis'
      });
    }

    // 5. Important unanswered client questions (custom or unlinked Blocker/Important questions)
    questions.forEach(function (q) {
      if (!q || (q.priority !== 'Blocker' && q.priority !== 'Important')) return;
      var sourceKey = q.sourceId && q.sourceType ? (q.sourceType + ':' + q.sourceId) : null;
      if (sourceKey && seenKeys[sourceKey]) return;
      addRisk('question:' + q.id, {
        level: q.priority === 'Blocker' ? 'High' : 'Medium',
        category: 'Unanswered question',
        title: 'Unanswered ' + q.priority.toLowerCase() + ' client question',
        reason: q.text + (q.reason ? ' — ' + q.reason : ''),
        sourceEvidence: q.text || '',
        mitigation: 'Send this question to the client and record their decision before finalizing scope.',
        status: 'Open',
        sourceId: q.id,
        sourceType: 'question'
      });
    });

    var order = { High: 0, Medium: 1, Low: 2 };
    risks.sort(function (a, b) {
      return (order[a.level] !== undefined ? order[a.level] : 1) - (order[b.level] !== undefined ? order[b.level] : 1);
    });
    return risks;
  }

  function isRiskResolvedByConfirmed(prevRisk, riskKey, confirmedList) {
    var confirmed = Array.isArray(confirmedList) ? confirmedList : [];
    var hasSourceResolved = confirmed.some(function (c) {
      if (!c) return false;
      if (prevRisk.sourceId && (c.sourceRequirementId === prevRisk.sourceId || c.id === prevRisk.sourceId)) {
        return true;
      }
      if (riskKey && c.sourceRequirementId && (riskKey === 'missing:' + c.sourceRequirementId || riskKey === 'unclear:' + c.sourceRequirementId)) {
        return true;
      }
      return false;
    });
    if (hasSourceResolved) return true;
    if (riskKey === 'conflict:content_responsibility' || riskKey === 'text:missing_content') {
      return hasResolvedDomainClarification(confirmed, 'content');
    }
    if (riskKey === 'conflict:platform_vs_features') {
      return hasResolvedDomainClarification(confirmed, 'platform');
    }
    if (riskKey === 'conflict:timeline_dates') {
      return hasResolvedDomainClarification(confirmed, 'timeline');
    }
    return false;
  }

  function syncRiskRadar(project) {
    var dismissed = {};
    (project.dismissedRiskKeys || []).forEach(function (k) { dismissed[k] = true; });

    var existing = Array.isArray(project.riskRadar) ? project.riskRadar : [];
    var existingByKey = {};
    var customRisks = [];
    var seenCustomIds = {};

    existing.forEach(function (item) {
      if (!item) return;
      if (item.custom) {
        var cid = item.id || generateId('risk');
        if (seenCustomIds[cid]) return;
        seenCustomIds[cid] = true;
        customRisks.push({
          id: cid,
          key: item.key || ('custom:' + cid),
          title: item.title || 'Custom risk',
          reason: item.reason || '',
          sourceEvidence: item.sourceEvidence || 'Added manually during review',
          level: normalizeRiskLevel(item.level),
          category: item.category || 'Custom risk',
          mitigation: item.mitigation || '',
          status: normalizeRiskStatus(item.status),
          custom: true,
          manuallyEdited: true
        });
        return;
      }
      var k = item.key || (item.sourceType && item.sourceId ? (item.sourceType + ':' + item.sourceId) : null);
      if (k && !existingByKey[k]) existingByKey[k] = item;
    });

    var candidates = computeRiskRadar(project);
    var nextRisks = [];
    var matchedKeys = {};

    candidates.forEach(function (cand) {
      if (dismissed[cand.key]) return;
      matchedKeys[cand.key] = true;
      var prev = existingByKey[cand.key];
      if (prev) {
        nextRisks.push({
          id: prev.id || cand.id || generateId('risk'),
          key: cand.key,
          title: prev.manuallyEdited ? (prev.title || cand.title) : cand.title,
          reason: prev.manuallyEdited ? (prev.reason !== undefined ? prev.reason : cand.reason) : cand.reason,
          sourceEvidence: prev.manuallyEdited ? (prev.sourceEvidence || cand.sourceEvidence || '') : (cand.sourceEvidence || prev.sourceEvidence || ''),
          level: prev.manuallyEdited ? normalizeRiskLevel(prev.level) : cand.level,
          category: prev.manuallyEdited ? (prev.category || cand.category) : cand.category,
          mitigation: prev.manuallyEdited ? (prev.mitigation !== undefined ? prev.mitigation : cand.mitigation) : cand.mitigation,
          status: normalizeRiskStatus(prev.status),
          sourceId: cand.sourceId,
          sourceType: cand.sourceType,
          manuallyEdited: !!prev.manuallyEdited,
          custom: false
        });
      } else {
        nextRisks.push({
          id: cand.id || generateId('risk'),
          key: cand.key,
          title: cand.title,
          reason: cand.reason,
          sourceEvidence: cand.sourceEvidence || '',
          level: cand.level,
          category: cand.category,
          mitigation: cand.mitigation,
          status: 'Open',
          sourceId: cand.sourceId,
          sourceType: cand.sourceType,
          manuallyEdited: false,
          custom: false
        });
      }
    });

    // Transition resolved source risks cleanly without leaving stale Open risks or breaking source links,
    // and preserve manually edited / Monitoring / Resolved non-custom risks (deduplicated by key)
    var seenPreservedKeys = {};
    existing.forEach(function (prev) {
      if (!prev || prev.custom) return;
      var k = prev.key || (prev.sourceType && prev.sourceId ? (prev.sourceType + ':' + prev.sourceId) : null);
      if (!k || matchedKeys[k] || dismissed[k] || seenPreservedKeys[k]) return;

      var resolvedByClarification = isRiskResolvedByConfirmed(prev, k, project.confirmed);
      if (resolvedByClarification || prev.manuallyEdited || prev.status === 'Monitoring' || prev.status === 'Resolved') {
        seenPreservedKeys[k] = true;
        nextRisks.push({
          id: prev.id || generateId('risk'),
          key: k,
          title: prev.title || 'Project risk',
          reason: prev.reason || '',
          sourceEvidence: prev.sourceEvidence || '',
          level: normalizeRiskLevel(prev.level),
          category: prev.category || 'Scope ambiguity',
          mitigation: prev.mitigation || '',
          status: resolvedByClarification ? 'Resolved' : normalizeRiskStatus(prev.status),
          sourceId: prev.sourceId,
          sourceType: prev.sourceType,
          manuallyEdited: !!prev.manuallyEdited,
          custom: false
        });
      }
    });

    customRisks.forEach(function (cr) {
      nextRisks.push(cr);
    });

    var statusOrder = { Open: 0, Monitoring: 1, Resolved: 2 };
    var levelOrder = { High: 0, Medium: 1, Low: 2 };
    nextRisks.sort(function (a, b) {
      var sDiff = (statusOrder[a.status] !== undefined ? statusOrder[a.status] : 0) -
        (statusOrder[b.status] !== undefined ? statusOrder[b.status] : 0);
      if (sDiff !== 0) return sDiff;
      return (levelOrder[a.level] !== undefined ? levelOrder[a.level] : 1) -
        (levelOrder[b.level] !== undefined ? levelOrder[b.level] : 1);
    });

    project.riskRadar = nextRisks;
    project.riskRadarInitialized = true;
  }

  function ensureIds(project) {
    project.confirmed = Array.isArray(project.confirmed) ? project.confirmed.map(function (c, i) {
      var item = {
        id: c && c.id ? String(c.id) : generateId('c' + i),
        category: (c && c.category) || 'Deliverable',
        text: (c && c.text) || '',
        quote: (c && c.quote) || '',
        manuallyEdited: Boolean(c && c.manuallyEdited)
      };
      if (c && c.fromScopeChange) item.fromScopeChange = true;
      if (c && c.scopeChangeId) item.scopeChangeId = String(c.scopeChangeId);
      if (c && c.scopeChangeDecision) item.scopeChangeDecision = String(c.scopeChangeDecision);
      if (c && c.clarificationSource) item.clarificationSource = String(c.clarificationSource);
      if (c && c.sourceRequirementType) item.sourceRequirementType = String(c.sourceRequirementType);
      if (c && c.sourceRequirementId) item.sourceRequirementId = String(c.sourceRequirementId);
      if (c && c.clarificationQuestion) item.clarificationQuestion = String(c.clarificationQuestion);
      if (c && c.clarificationDate) item.clarificationDate = String(c.clarificationDate);
      return item;
    }) : [];

    project.unclear = Array.isArray(project.unclear) ? project.unclear.map(function (u, i) {
      var item = {
        id: u && u.id ? String(u.id) : generateId('u' + i),
        quote: (u && u.quote) || '',
        explanation: (u && u.explanation) || '',
        question: (u && u.question) || '',
        priority: (u && u.priority) || 'Important',
        manuallyEdited: Boolean(u && u.manuallyEdited)
      };
      if (u && u.fromScopeChange) item.fromScopeChange = true;
      if (u && u.sourceChangeId) item.sourceChangeId = String(u.sourceChangeId);
      return item;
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
        if (item.extraKey) bySourceId[item.extraKey] = true;
        nextDod.push({
          id: item.id || generateId('dod'),
          extraKey: item.extraKey || null,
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
          text: item.manuallyEdited ? text : formatDodCriterion(confirmedMap[sid]),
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
          text: formatDodCriterion(c),
          done: false
        });
      }
    });

    // Add requirement-derived and project-type proposed checks once when project has content
    if (!project.dodInitialized && (project.originalText || project.confirmed.length > 0)) {
      var extras = buildRequirementExtras(project);
      extras.forEach(function (extraText) {
        var extraKey = 'extra:' + extraText.toLowerCase().slice(0, 48);
        if (!dismissed[extraKey] && !bySourceId[extraKey] && !nextDod.some(function (d) { return d.text === extraText; })) {
          nextDod.push({
            id: generateId('dod_extra'),
            extraKey: extraKey,
            text: extraText,
            done: false,
            proposed: true
          });
        }
      });
      project.dodInitialized = true;
    } else if (!project.dodInitialized) {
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

  function normalizeBaseline(rawBaseline) {
    var b = rawBaseline && typeof rawBaseline === 'object' ? rawBaseline : {};
    var confirmed = Array.isArray(b.confirmed) ? b.confirmed.map(function (c, i) {
      return {
        id: c && c.id ? String(c.id) : ('base_c' + i),
        category: (c && c.category) || 'Deliverable',
        text: (c && c.text) || '',
        quote: (c && c.quote) || ''
      };
    }).filter(function (c) { return !!c.text; }) : [];
    var deliverables = Array.isArray(b.deliverables) ? b.deliverables.map(function (d) {
      return typeof d === 'string' ? d.trim() : (d && d.text ? String(d.text).trim() : '');
    }).filter(Boolean) : [];
    return {
      established: Boolean(b.established),
      establishedAt: typeof b.establishedAt === 'string' ? b.establishedAt : null,
      projectType: typeof b.projectType === 'string' ? b.projectType : '',
      originalText: typeof b.originalText === 'string' ? b.originalText : '',
      confirmed: confirmed,
      deliverables: deliverables,
      notes: typeof b.notes === 'string' ? b.notes : ''
    };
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
      riskRadar: Array.isArray(p.riskRadar) ? p.riskRadar : [],
      riskRadarInitialized: Boolean(p.riskRadarInitialized || (Array.isArray(p.riskRadar) && p.riskRadar.length > 0)),
      dismissedRiskKeys: Array.isArray(p.dismissedRiskKeys) ? p.dismissedRiskKeys : [],
      approvedBaseline: normalizeBaseline(p.approvedBaseline),
      followUpMessages: Array.isArray(p.followUpMessages) ? clone(p.followUpMessages) : [],
      clientReplyThreads: Array.isArray(p.clientReplyThreads) ? clone(p.clientReplyThreads) : [],
      scopeChangeHistory: Array.isArray(p.scopeChangeHistory) ? clone(p.scopeChangeHistory) : [],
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
    syncRiskRadar(merged);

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
          } catch (removeErr) { }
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
      } catch (e) { }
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
          var dismissKey = item.sourceId || item.extraKey;
          if (dismissKey && project.dismissedDodSourceIds.indexOf(dismissKey) === -1) {
            project.dismissedDodSourceIds.push(dismissKey);
          }
        } else {
          next.push(item);
        }
      });
      project.dodItems = next;
    });
  }

  function updateRiskItem(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      project.riskRadarInitialized = true;
      for (var i = 0; i < project.riskRadar.length; i++) {
        var item = project.riskRadar[i];
        if (item.id === id) {
          if (typeof updates.status === 'string') {
            item.status = normalizeRiskStatus(updates.status);
          }
          if (typeof updates.level === 'string') {
            item.level = normalizeRiskLevel(updates.level);
            item.manuallyEdited = true;
          }
          if (typeof updates.title === 'string') {
            item.title = updates.title;
            item.manuallyEdited = true;
          }
          if (typeof updates.reason === 'string') {
            item.reason = updates.reason;
            item.manuallyEdited = true;
          }
          if (typeof updates.mitigation === 'string') {
            item.mitigation = updates.mitigation;
            item.manuallyEdited = true;
          }
          if (typeof updates.category === 'string') {
            item.category = updates.category;
            item.manuallyEdited = true;
          }
          break;
        }
      }
    }, 'risk');
  }

  function addRiskItem(item) {
    var entry = clone(item || {});
    return mutateProject(function (project) {
      project.riskRadarInitialized = true;
      var id = entry.id || generateId('risk');
      if (project.riskRadar.some(function (r) { return r && r.id === id; })) return;
      project.riskRadar.unshift({
        id: id,
        key: 'custom:' + id,
        title: entry.title || 'Project risk',
        reason: entry.reason || 'Potential scope or delivery risk identified during review.',
        sourceEvidence: entry.sourceEvidence || 'Added manually during brief review',
        level: normalizeRiskLevel(entry.level),
        category: entry.category || 'Custom risk',
        mitigation: entry.mitigation || 'Discuss mitigation steps with the client before starting.',
        status: normalizeRiskStatus(entry.status),
        custom: true,
        manuallyEdited: true
      });
    }, 'risk');
  }

  function deleteRiskItem(id) {
    if (!id) return getProject();
    return mutateProject(function (project) {
      project.riskRadarInitialized = true;
      var next = [];
      project.riskRadar.forEach(function (item) {
        if (item.id === id) {
          var dismissKey = item.key || (item.sourceType && item.sourceId ? (item.sourceType + ':' + item.sourceId) : null);
          if (!item.custom && dismissKey && project.dismissedRiskKeys.indexOf(dismissKey) === -1) {
            project.dismissedRiskKeys.push(dismissKey);
          }
        } else {
          next.push(item);
        }
      });
      project.riskRadar = next;
    }, 'risk');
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
      if (!project.dodItems || !project.dodItems.length) {
        project.dismissedDodSourceIds = [];
      }
      project.dodInitialized = false;
    }, 'brief');
  }

  function startAnalysisProject(analysisPayload) {
    var payload = clone(analysisPayload || {});
    var current = readRawFromStorage();
    var reuseExisting = current && current.hasUserDraft && !payload.forceNew;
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
      riskRadar: [],
      riskRadarInitialized: false,
      dismissedRiskKeys: [],
      approvedBaseline: (reuseExisting && current && current.approvedBaseline && current.approvedBaseline.established)
        ? clone(current.approvedBaseline)
        : normalizeBaseline(null),
      followUpMessages: (reuseExisting && current && Array.isArray(current.followUpMessages))
        ? clone(current.followUpMessages)
        : [],
      clientReplyThreads: (reuseExisting && current && Array.isArray(current.clientReplyThreads))
        ? clone(current.clientReplyThreads)
        : [],
      scopeChangeHistory: (reuseExisting && current && Array.isArray(current.scopeChangeHistory))
        ? clone(current.scopeChangeHistory)
        : [],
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
      } catch (e) { }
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
      riskRadar: [],
      riskRadarInitialized: true,
      dismissedRiskKeys: [],
      approvedBaseline: normalizeBaseline(null),
      followUpMessages: [],
      clientReplyThreads: [],
      scopeChangeHistory: [],
      hasUserDraft: false
    });
    memoryProject = clone(emptyDraft);
    lastKnownRevision = emptyDraft.revision;
    notifyListeners(emptyDraft);
    return clone(emptyDraft);
  }

  function establishApprovedBaseline(options) {
    var opts = options || {};
    return mutateProject(function (project) {
      if (project.approvedBaseline && project.approvedBaseline.established && !opts.forceRebaseline) {
        return;
      }
      var confirmedSource = Array.isArray(opts.confirmed) ? opts.confirmed : project.confirmed;
      var confirmedSnapshot = (confirmedSource || [])
        .filter(function (c) { return c && c.text && String(c.text).trim(); })
        .map(function (c) {
          return {
            id: String(c.id || generateId('bc')),
            category: c.category || 'Deliverable',
            text: String(c.text).trim(),
            quote: String(c.quote || '').trim()
          };
        });

      // Only include deliverables linked to confirmed requirements (never unconfirmed proposed suggestions)
      var agreedDeliverables = [];
      (project.dodItems || []).forEach(function (d) {
        if (d && !d.proposed && d.text && String(d.text).trim()) {
          agreedDeliverables.push(String(d.text).trim());
        }
      });
      confirmedSnapshot.forEach(function (c) {
        if ((c.category === 'Deliverable' || c.category === 'Feature' || c.category === 'Platform') && agreedDeliverables.indexOf(c.text) === -1) {
          agreedDeliverables.push(c.text);
        }
      });

      project.approvedBaseline = {
        established: true,
        establishedAt: new Date().toISOString(),
        projectType: project.projectType || 'Freelance project',
        originalText: project.originalText || '',
        confirmed: confirmedSnapshot,
        deliverables: agreedDeliverables,
        notes: typeof opts.notes === 'string' ? opts.notes : ((project.approvedBaseline && project.approvedBaseline.notes) || '')
      };
    }, 'baseline');
  }

  function analyzeNewClientMessage(messageText, options) {
    var opts = options || {};
    var rawText = String(messageText || '');
    if (!rawText.trim()) return getProject();

    return mutateProject(function (project) {
      if (!project.approvedBaseline || !project.approvedBaseline.established) {
        throw new Error('Establish and save an Approved Scope Baseline before comparing new messages.');
      }
      var detector = global.ScopeShieldChangeDetector;
      if (!detector || typeof detector.analyzeMessageAgainstBaseline !== 'function') {
        throw new Error('Scope change detection engine is not loaded.');
      }
      var analysis = detector.analyzeMessageAgainstBaseline(rawText, project.approvedBaseline);
      var msgRecord = {
        id: generateId('scmsg'),
        text: analysis.messageText,
        analyzedAt: analysis.analyzedAt,
        quoteVerification: analysis.quoteVerification,
        rejectedItemsCount: analysis.rejectedItemsCount,
        summary: analysis.summary,
        items: analysis.items
      };
      if (!Array.isArray(project.followUpMessages)) {
        project.followUpMessages = [];
      }
      project.followUpMessages.unshift(msgRecord);
      if (opts.onResult && typeof opts.onResult === 'function') {
        opts.onResult(clone(msgRecord));
      }
    }, 'scope-change');
  }

  function updateDetectedScopeChange(messageId, changeId, updates) {
    if (!messageId || !changeId || !updates || typeof updates !== 'object') return getProject();
    return mutateProject(function (project) {
      var msgs = Array.isArray(project.followUpMessages) ? project.followUpMessages : [];
      for (var i = 0; i < msgs.length; i++) {
        if (msgs[i].id !== messageId) continue;
        var items = Array.isArray(msgs[i].items) ? msgs[i].items : [];
        for (var j = 0; j < items.length; j++) {
          var item = items[j];
          if (item.id !== changeId) continue;
          if (typeof updates.classification === 'string') {
            item.classification = updates.classification;
            item.manuallyEdited = true;
          }
          if (typeof updates.reason === 'string') {
            item.reason = updates.reason;
            item.manuallyEdited = true;
          }
          if (typeof updates.proposedText === 'string') {
            item.proposedText = updates.proposedText;
            item.manuallyEdited = true;
          }
          if (typeof updates.proposedCategory === 'string') {
            item.proposedCategory = updates.proposedCategory;
            item.manuallyEdited = true;
          }
          if (updates.impact && typeof updates.impact === 'object') {
            item.impact = Object.assign({}, item.impact || {}, updates.impact);
            item.manuallyEdited = true;
          }
          break;
        }
        msgs[i].summary = {
          inside: items.filter(function (x) { return x.classification === 'Inside Scope'; }).length,
          outside: items.filter(function (x) { return x.classification === 'Outside Scope'; }).length,
          modified: items.filter(function (x) { return x.classification === 'Modified Scope'; }).length,
          unclear: items.filter(function (x) { return x.classification === 'Unclear'; }).length,
          total: items.length
        };
        break;
      }
    }, 'scope-change');
  }

  function findScopeChangeItem(project, messageId, changeId) {
    var msgs = Array.isArray(project && project.followUpMessages) ? project.followUpMessages : [];
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i].id === messageId) {
        var items = Array.isArray(msgs[i].items) ? msgs[i].items : [];
        for (var j = 0; j < items.length; j++) {
          if (items[j].id === changeId) {
            return { targetMsg: msgs[i], targetItem: items[j] };
          }
        }
        return { targetMsg: msgs[i], targetItem: null };
      }
    }
    return { targetMsg: null, targetItem: null };
  }

  function findMatchingConfirmedIndex(confirmedList, baselineMatch) {
    if (!Array.isArray(confirmedList) || !baselineMatch) return -1;
    if (baselineMatch.id) {
      for (var i = 0; i < confirmedList.length; i++) {
        if (confirmedList[i].id === baselineMatch.id) return i;
      }
    }
    var targetText = baselineMatch.text ? String(baselineMatch.text).trim().toLowerCase() : '';
    var targetQuote = baselineMatch.quote ? String(baselineMatch.quote).trim() : '';
    for (var j = 0; j < confirmedList.length; j++) {
      var cText = String(confirmedList[j].text || '').trim().toLowerCase();
      var cQuote = String(confirmedList[j].quote || '').trim();
      if ((targetText && cText === targetText) || (targetQuote && cQuote === targetQuote)) {
        return j;
      }
    }
    return -1;
  }

  function canApplyScopeChangeDecision(targetItem, validDecision) {
    if (!targetItem) return false;
    var currentDecision = targetItem.decision || 'pending';
    // Already finalized items ignore repeated or conflicting decisions safely
    if (currentDecision === 'Accepted' || currentDecision === 'Rejected') return false;
    // Repeating the same pending/clarification decision is a no-op
    if (currentDecision === validDecision) return false;
    // Unclear items cannot be accepted until clarified or reclassified
    if (validDecision === 'Accepted' && targetItem.classification === 'Unclear') return false;
    return true;
  }

  function resolveScopeChange(messageId, changeId, decision) {
    if (!messageId || !changeId || !decision) return getProject();
    var validDecision = decision === 'Accepted' || decision === 'Rejected' || decision === 'Clarification'
      ? decision
      : null;
    if (!validDecision) return getProject();

    var currentProject = getProject();
    var preLookup = findScopeChangeItem(currentProject, messageId, changeId);
    if (!preLookup.targetMsg || !canApplyScopeChangeDecision(preLookup.targetItem, validDecision)) {
      return currentProject;
    }

    return mutateProject(function (project) {
      var lookup = findScopeChangeItem(project, messageId, changeId);
      var targetMsg = lookup.targetMsg;
      var targetItem = lookup.targetItem;
      if (!targetMsg || !canApplyScopeChangeDecision(targetItem, validDecision)) return;

      var nowIso = new Date().toISOString();
      targetItem.decision = validDecision;
      targetItem.decidedAt = nowIso;

      // Record chronological entry in Change History without altering approvedBaseline
      if (!Array.isArray(project.scopeChangeHistory)) {
        project.scopeChangeHistory = [];
      }
      var hasDuplicateHistory = project.scopeChangeHistory.some(function (h) {
        return h.messageId === messageId && h.changeId === changeId && h.decision === validDecision;
      });
      if (!hasDuplicateHistory) {
        project.scopeChangeHistory.unshift({
          id: generateId('schist'),
          messageId: messageId,
          changeId: changeId,
          originalRequirement: (targetItem.baselineMatch && targetItem.baselineMatch.text)
            ? targetItem.baselineMatch.text
            : 'None (new request)',
          newRequestQuote: targetItem.quote,
          classification: targetItem.classification,
          decision: validDecision,
          impact: (targetItem.impact && targetItem.impact.summary) || '',
          reason: targetItem.reason || '',
          date: nowIso
        });
      }

      // If transitioning out of Clarification, remove any auto-flagged unclear item for this change
      if (validDecision === 'Accepted' || validDecision === 'Rejected') {
        project.unclear = (project.unclear || []).filter(function (u) {
          return u.sourceChangeId !== targetItem.id;
        });
      }

      // Apply decision to active project scope while preserving approvedBaseline untouched
      if (validDecision === 'Accepted') {
        // Inside Scope items are already covered by the approved baseline; only record history
        if (targetItem.classification === 'Inside Scope') {
          return;
        }

        var newScopeText = (targetItem.proposedText && targetItem.proposedText.trim())
          ? targetItem.proposedText.trim()
          : targetItem.quote;
        var newScopeCat = targetItem.proposedCategory || 'Feature';
        var updatedExisting = false;

        if (targetItem.classification === 'Modified Scope' && targetItem.baselineMatch) {
          var matchIdx = findMatchingConfirmedIndex(project.confirmed, targetItem.baselineMatch);
          if (matchIdx !== -1) {
            project.confirmed[matchIdx].text = newScopeText;
            project.confirmed[matchIdx].manuallyEdited = true;
            project.confirmed[matchIdx].fromScopeChange = true;
            project.confirmed[matchIdx].scopeChangeId = targetItem.id;
            project.confirmed[matchIdx].scopeChangeDecision = 'Accepted';
            updatedExisting = true;
          }
        }

        if (!updatedExisting && targetItem.classification !== 'Unclear') {
          var alreadyLinked = project.confirmed.some(function (c) {
            return c.scopeChangeId === targetItem.id;
          });
          if (!alreadyLinked) {
            project.confirmed.push({
              id: generateId('c_sc'),
              category: newScopeCat,
              text: newScopeText,
              quote: targetItem.quote,
              manuallyEdited: true,
              fromScopeChange: true,
              scopeChangeId: targetItem.id,
              scopeChangeDecision: 'Accepted'
            });
          }
        }

        project.hasManualReviewEdits = true;
        project.reviewDirty = true;
        if (!project.briefSummaryEdited) {
          project.briefSummary = buildDefaultSummary(project);
        }
      } else if (validDecision === 'Clarification') {
        var alreadyUnclear = project.unclear.some(function (u) {
          return u.sourceChangeId === targetItem.id;
        });
        if (!alreadyUnclear) {
          project.unclear.push({
            id: generateId('u_sc'),
            quote: targetItem.quote,
            explanation: targetItem.reason || 'Potential scope change flagged for client clarification.',
            question: 'Regarding "' + targetItem.quote + '" — can you confirm whether this is an addition to our approved scope and how we should handle timeline/budget?',
            priority: 'Important',
            manuallyEdited: true,
            fromScopeChange: true,
            sourceChangeId: targetItem.id
          });
        }
        project.reviewDirty = true;
      }
    }, 'scope-change');
  }

  function subscribe(callback) {
    if (typeof callback !== 'function') {
      return function () { };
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
    updateRiskItem: updateRiskItem,
    addRiskItem: addRiskItem,
    deleteRiskItem: deleteRiskItem,
    rebuildBrief: rebuildBrief,
    establishApprovedBaseline: establishApprovedBaseline,
    analyzeNewClientMessage: analyzeNewClientMessage,
    updateDetectedScopeChange: updateDetectedScopeChange,
    resolveScopeChange: resolveScopeChange,
    resetProject: resetProject,
    subscribe: subscribe
  };
})(typeof window !== 'undefined' ? window : globalThis);
