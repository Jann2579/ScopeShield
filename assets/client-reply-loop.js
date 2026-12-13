(function (global) {
  'use strict';

  var UNRESOLVED_HEDGES_RE = /\b(not sure|unsure|don't know|do not know|tbd|to be decided|haven't decided|have not decided|still deciding|still thinking|need to check|check with|get back to you|let you know|maybe|perhaps|possibly|might|depends|we'll see|we will see|no idea|later|eventually|soon|sometime|asap|roughly|whatever works)\b/i;

  var BUDGET_VALUE_RE = /(?:\bbetween\s+[\$\u20b9\u20ac\u00a3]?\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?\s*(?:and|to|-)\s+[\$\u20b9\u20ac\u00a3]?\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|[\$\u20b9\u20ac\u00a3]\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?\s*(?:and|to|-)\s*[\$\u20b9\u20ac\u00a3]?\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|[\$\u20b9\u20ac\u00a3]\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|inr|eur|gbp|dollars|rupees|euros|pounds|k)\b|\bno budget limit\b|\bfixed at\s+[\$\u20b9\u20ac\u00a3]?\s?\d[\d,]*)/i;

  var CONCRETE_DATE_RE = /(?:\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s*\d{4})?\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b(?:in|within|by)\s+\d+\s+(?:days?|weeks?|months?)\b|\b(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)/i;

  var PLATFORM_CHOICE_RE = /\b(squarespace|shopify|wordpress|webflow|wix|react|next\.?js|custom\s+(?:html|site|build|code)|ios\s+and\s+android|ios\s+only|android\s+only|web\s+only|stripe|paypal|mailchimp|hubspot|whatsapp)\b/i;

  var CONCRETE_COUNT_OR_LIST_RE = /(?:\b\d+\s+(?:revisions?|rounds?|pages?|products?|items?|skus?|screens?|concepts?|variations?|weeks?|days?|hours?|months?|stickers?|walkers?)\b|\b(?:unlimited|no|zero|none|included|not needed|skip)\s+(?:revisions?|maintenance|support|retainer|copywriting)\b)/i;

  function verifyExactQuote(quoteCandidate, sourceText) {
    if (typeof quoteCandidate !== 'string' || typeof sourceText !== 'string') {
      return { valid: false, quote: '' };
    }
    var trimmed = quoteCandidate.trim();
    if (!trimmed) {
      return { valid: false, quote: '' };
    }
    if (sourceText.indexOf(trimmed) !== -1) {
      return { valid: true, quote: trimmed };
    }
    var idx = sourceText.toLowerCase().indexOf(trimmed.toLowerCase());
    if (idx !== -1) {
      return { valid: true, quote: sourceText.slice(idx, idx + trimmed.length) };
    }
    return { valid: false, quote: '' };
  }

  function inferRequirementCategory(rawLabel, rawExplanation, sourceType) {
    var combined = (String(rawLabel || '') + ' ' + String(rawExplanation || '')).toLowerCase();
    if (/\b(budget|cost|price|pricing|fee|invest|rate)\b/.test(combined)) return 'Budget';
    if (/\b(date|deadline|launch|timeline|schedule|fair|october|month|week|when|urgent)\b/.test(combined)) return 'Timeline';
    if (/\b(platform|hosting|domain|squarespace|shopify|wordpress|vendor|store|account|cms)\b/.test(combined)) return 'Platform';
    if (/\b(text|copy|copywriting|content|page|pages|assets|photos|images|logo)\b/.test(combined)) return 'Content & Copy';
    if (/\b(revision|round|tweaks|maintenance|support|retainer|post-launch)\b/.test(combined)) return 'Revisions & Support';
    if (/\b(quantity|how many|products|items|skus|size|dimensions|specs)\b/.test(combined)) return 'Deliverable Specs';
    if (/\b(mailchimp|whatsapp|stripe|payment|integration|api|connect|booking|admin)\b/.test(combined)) return 'Integrations & Features';
    return sourceType === 'missing' ? 'Missing Requirement' : 'Scope Boundary';
  }

  function mapCategoryToConfirmedCategory(reqCategory, labelText) {
    var c = String(reqCategory || '').toLowerCase();
    var l = String(labelText || '').toLowerCase();
    if (c === 'budget' || /\bbudget\b/.test(l)) return 'Budget';
    if (c === 'timeline' || /\b(date|deadline|launch)\b/.test(l)) return 'Date';
    if (c === 'platform' || /\b(platform|hosting|squarespace|shopify|wordpress)\b/.test(l)) return 'Platform';
    if (/\b(client|provide|supply|responsibility)\b/.test(l)) return 'Responsibility';
    if (c === 'integrations & features' || /\b(feature|integration|mailchimp|payment|booking|admin)\b/.test(l)) return 'Feature';
    return 'Deliverable';
  }

  function findLinkedQuestion(project, sourceType, sourceId, label) {
    var questions = Array.isArray(project && project.questions) ? project.questions : [];
    for (var i = 0; i < questions.length; i++) {
      var q = questions[i];
      if (!q) continue;
      if (q.sourceType === sourceType && q.sourceId === sourceId) {
        return q;
      }
    }
    var normLabel = String(label || '').trim().toLowerCase();
    if (normLabel) {
      for (var j = 0; j < questions.length; j++) {
        var q2 = questions[j];
        if (q2 && q2.text && q2.text.toLowerCase().indexOf(normLabel) !== -1) {
          return q2;
        }
      }
    }
    return null;
  }

  function getUnresolvedRequirements(project) {
    var p = project || {};
    var origText = String(p.originalText || '');
    var list = [];

    (Array.isArray(p.unclear) ? p.unclear : []).forEach(function (u) {
      if (!u) return;
      var quoteCheck = verifyExactQuote(u.quote || '', origText);
      var cat = inferRequirementCategory(u.quote, u.explanation, 'unclear');
      var linkedQ = findLinkedQuestion(p, 'unclear', u.id, u.quote);
      list.push({
        id: u.id,
        sourceType: 'unclear',
        status: 'Unclear',
        category: cat,
        label: u.quote || 'Unclear requirement',
        explanation: u.explanation || 'Needs clarification before confirming scope.',
        suggestedQuestion: u.question || '',
        priority: u.priority || 'Important',
        supportingEvidence: quoteCheck.valid ? quoteCheck.quote : '',
        evidenceVerified: quoteCheck.valid,
        evidenceNote: quoteCheck.valid ? 'Exact quote from original request' : 'Added or edited during review',
        linkedQuestion: linkedQ
      });
    });

    (Array.isArray(p.missing) ? p.missing : []).forEach(function (m) {
      if (!m) return;
      var cat = inferRequirementCategory(m.topic, m.why, 'missing');
      var linkedQ = findLinkedQuestion(p, 'missing', m.id, m.topic);
      list.push({
        id: m.id,
        sourceType: 'missing',
        status: 'Missing',
        category: cat,
        label: m.topic || 'Missing detail',
        explanation: m.why || 'Not mentioned in the original request.',
        suggestedQuestion: '',
        priority: m.priority || 'Important',
        supportingEvidence: '',
        evidenceVerified: false,
        evidenceNote: 'Not mentioned in original request',
        linkedQuestion: linkedQ
      });
    });

    return list;
  }

  function buildQuestionTemplates(reqItem) {
    var cat = reqItem.category || inferRequirementCategory(reqItem.label, reqItem.explanation, reqItem.sourceType);
    var label = String(reqItem.label || '').trim();
    var lower = label.toLowerCase();

    if (cat === 'Budget') {
      return [
        'Could you share your target budget range for this project so I can align the scope and platform recommendations?',
        'What investment range have you set aside for this work so we can tailor the deliverables accordingly?',
        'Do you have an approved budget cap or range you would like us to work within?'
      ];
    }
    if (cat === 'Timeline') {
      return [
        reqItem.suggestedQuestion && reqItem.suggestedQuestion.indexOf('?') !== -1
          ? reqItem.suggestedQuestion
          : 'What is the exact calendar target date (including day, month, and year) you need the project launched by?',
        'Could you confirm your exact target launch date and any key milestone deadlines we should plan around?',
        'When do you ideally need the final deliverables live, and is that a firm calendar date?'
      ];
    }
    if (cat === 'Platform') {
      return [
        'Have you decided which platform you would like to use (for example, staying on your current setup vs. migrating), and will you provide account access?',
        'Which hosting/platform option should we base the quote on, and do you already have an active account set up?',
        'Could you confirm the target platform and whether any migration from an existing provider is needed?'
      ];
    }
    if (cat === 'Content & Copy') {
      return [
        reqItem.suggestedQuestion && reqItem.suggestedQuestion.indexOf('?') !== -1
          ? reqItem.suggestedQuestion
          : 'Will you be providing the final text/copy for these pages, or would you like copywriting included in our scope?',
        'Which specific pages or sections need text/content help, and can you share rough notes or drafts by kickoff?',
        'Could you clarify who is responsible for supplying the final copy and brand assets, and when they will be ready?'
      ];
    }
    if (cat === 'Revisions & Support') {
      if (/\bmaintenance|support|post-launch\b/.test(lower)) {
        return [
          'Would you like ongoing post-launch maintenance and updates included as a separate retainer, or just a one-time handover?',
          'After launch, how would you like ongoing updates and technical support handled?',
          'Do you need a monthly support plan after launch, or only handover documentation for your team?'
        ];
      }
      return [
        'How many rounds of design revisions would you like included before final sign-off (for example, 2 rounds)?',
        'Could you confirm how many revision cycles you expect so we can build a clear review schedule?',
        'Does 2 included rounds of consolidated feedback work for your team, or do you anticipate additional review rounds?'
      ];
    }
    if (cat === 'Deliverable Specs') {
      return [
        'Could you confirm the exact quantities, sizes, or specifications needed for "' + label + '"?',
        'How many items/variations should we plan for regarding "' + label + '", and who will provide the source details?',
        'To estimate "' + label + '" accurately, could you share the specific counts, dimensions, or file formats required?'
      ];
    }

    if (reqItem.sourceType === 'unclear') {
      var baseQ = reqItem.suggestedQuestion && reqItem.suggestedQuestion.trim()
        ? reqItem.suggestedQuestion.trim()
        : ('Could you clarify what you have in mind for "' + label + '" so we can define the exact deliverables?');
      return [
        baseQ,
        'Regarding "' + label + '", could you share specific examples or exact requirements so we can lock this into the scope?',
        'To make sure we quote "' + label + '" accurately, what specific outcomes or features should be included?'
      ];
    }

    return [
      'Could you confirm your requirements for ' + label.toLowerCase() + ' so we can finalize the project scope?',
      'Before we lock the brief, what details can you share about ' + label.toLowerCase() + '?',
      'To ensure nothing is missed, could you clarify your expectations around ' + label.toLowerCase() + '?'
    ];
  }

  function generateQuestionForRequirement(reqItem, project, options) {
    var opts = options || {};
    var templates = buildQuestionTemplates(reqItem);
    var variant = typeof opts.variantIndex === 'number' ? Math.abs(opts.variantIndex) % templates.length : 0;
    var text = templates[variant];
    var reason = reqItem.explanation || ('Clarifies ' + (reqItem.category || 'scope') + ' before finalizing the project brief.');

    return {
      sourceId: reqItem.id,
      sourceType: reqItem.sourceType,
      category: reqItem.category || inferRequirementCategory(reqItem.label, reqItem.explanation, reqItem.sourceType),
      priority: reqItem.priority || 'Important',
      text: text,
      reason: reason,
      supportingEvidence: reqItem.supportingEvidence || '',
      variantIndex: variant
    };
  }

  function generateCombinedMessage(questions, format, project) {
    var list = (Array.isArray(questions) ? questions : []).filter(function (q) {
      return q && q.text && String(q.text).trim() && q.replyStatus !== 'resolved';
    });
    var fmt = format || 'email';
    var projLabel = (project && project.projectType) ? project.projectType.toLowerCase() : 'project';

    if (!list.length) {
      return 'No open clarification questions right now.';
    }

    if (fmt === 'whatsapp') {
      var wa = ['Hi! Thanks for sharing the details for the ' + projLabel + '. Could you clarify a few quick points so I can lock in the scope and timeline?'];
      list.forEach(function (q, i) {
        wa.push((i + 1) + '. *' + q.text.trim() + '*');
      });
      wa.push('Reply whenever convenient and I will update the brief!');
      return wa.join('\n');
    }

    if (fmt === 'markdown') {
      var md = ['### Clarification Questions (' + (project && project.projectType ? project.projectType : 'Project') + ')', ''];
      ['Blocker', 'Important', 'Nice-to-have'].forEach(function (prio) {
        var grp = list.filter(function (q) { return (q.priority || 'Important') === prio; });
        if (grp.length) {
          md.push('**' + prio + '**');
          grp.forEach(function (q) { md.push('- ' + q.text.trim()); });
          md.push('');
        }
      });
      return md.join('\n').trim();
    }

    var em = [
      'Hi there,',
      '',
      'Thanks for sending over the details for your ' + projLabel + '! To finalize an accurate scope, timeline, and brief, could you confirm the following details?',
      ''
    ];
    list.forEach(function (q, i) {
      em.push((i + 1) + '. ' + q.text.trim());
    });
    em.push('', 'Once you reply with these details, I will update the project brief and send over the agreed plan.', '', 'Best regards,');
    return em.join('\n');
  }

  function pickSupportingQuote(responseText, matchedRe) {
    var raw = String(responseText || '').trim();
    if (!raw) return '';
    var parts = raw.match(/[^.!?\n]+[.!?]?/g) || [raw];
    if (matchedRe) {
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim();
        if (p && matchedRe.test(p)) {
          var check = verifyExactQuote(p, raw);
          if (check.valid) return check.quote;
        }
      }
    }
    var first = parts[0] ? parts[0].trim() : raw;
    var checkFirst = verifyExactQuote(first, raw);
    return checkFirst.valid ? checkFirst.quote : raw;
  }

  function detectPotentialScopeAdditions(responseText, project) {
    var additions = [];
    if (global.ScopeShieldChangeDetector &&
        typeof global.ScopeShieldChangeDetector.analyzeMessageAgainstBaseline === 'function' &&
        project && project.approvedBaseline && project.approvedBaseline.established) {
      var res = global.ScopeShieldChangeDetector.analyzeMessageAgainstBaseline(responseText, project.approvedBaseline);
      (res.items || []).forEach(function (item) {
        if (item.classification === 'Outside Scope' || item.classification === 'Modified Scope') {
          additions.push({
            classification: item.classification,
            quote: item.quote,
            reason: item.reason
          });
        }
      });
      return additions;
    }

    // Fallback check even before baseline is locked: flag explicit additive requests like "also add ..."
    var addMatch = String(responseText || '').match(/(?:also\s+(?:please\s+)?add|can we also include|plus\s+(?:a|an)\s+new)\s+[^.!?\n]+/i);
    if (addMatch) {
      additions.push({
        classification: 'Outside Scope',
        quote: addMatch[0].trim(),
        reason: 'Client response mentions an extra deliverable/request that requires separate review before approving.'
      });
    }
    return additions;
  }

  function formatConfirmedStatement(reqLabel, reqCategory, quote, responseText) {
    var cleanQuote = String(quote || '').trim().replace(/[.!?]+$/, '');
    var cat = reqCategory || 'Scope Boundary';
    if (cat === 'Budget') {
      var money = responseText.match(BUDGET_VALUE_RE);
      return 'Agreed budget range: ' + (money ? money[0].trim() : cleanQuote);
    }
    if (cat === 'Timeline') {
      return 'Target timeline confirmed: ' + cleanQuote;
    }
    if (cat === 'Platform') {
      return 'Platform confirmed: ' + cleanQuote;
    }
    if (cat === 'Revisions & Support') {
      return (/\bmaintenance|support|retainer\b/i.test(reqLabel) ? 'Maintenance & support: ' : 'Revisions agreed: ') + cleanQuote;
    }
    if (cat === 'Content & Copy') {
      return 'Content & copy plan: ' + cleanQuote;
    }
    if (cat === 'Deliverable Specs') {
      return reqLabel + ': ' + cleanQuote;
    }
    return (reqLabel ? reqLabel + ' — ' : '') + cleanQuote;
  }

  function analyzeClientReply(questionObj, requirementObj, clientResponseText, project) {
    var response = String(clientResponseText || '').trim();
    var reqLabel = (requirementObj && (requirementObj.label || requirementObj.quote || requirementObj.topic)) || (questionObj && questionObj.text) || 'Requirement';
    var reqType = (requirementObj && requirementObj.sourceType) || (questionObj && questionObj.sourceType) || 'unclear';
    var reqCategory = (requirementObj && requirementObj.category) || inferRequirementCategory(reqLabel, requirementObj && (requirementObj.explanation || requirementObj.why), reqType);
    var currentStatus = reqType === 'missing' ? 'Missing' : 'Unclear';

    if (!response) {
      return {
        resolved: false,
        updatedStatus: currentStatus,
        confirmedCategory: mapCategoryToConfirmedCategory(reqCategory, reqLabel),
        updatedText: '',
        supportingQuote: '',
        quoteVerified: false,
        reason: 'Client response is empty. Requirement remains ' + currentStatus + '.',
        potentialNewScopeItems: []
      };
    }

    var potentialNewScopeItems = detectPotentialScopeAdditions(response, project);
    var lower = response.toLowerCase();
    var wordCount = (lower.match(/[a-z0-9$₹€£]+/g) || []).length;
    var hasHedge = UNRESOLVED_HEDGES_RE.test(lower);
    var endsWithQuestionOnly = /\?$/.test(response) && wordCount < 10 && !BUDGET_VALUE_RE.test(response) && !CONCRETE_DATE_RE.test(response) && !PLATFORM_CHOICE_RE.test(response);

    // Check specific domain resolution evidence
    var hasBudget = BUDGET_VALUE_RE.test(response);
    var hasConcreteDate = CONCRETE_DATE_RE.test(response);
    var hasPlatform = PLATFORM_CHOICE_RE.test(response);
    var hasCountOrExplicitNone = CONCRETE_COUNT_OR_LIST_RE.test(response);
    var hasCopyOwnership = /\b(we(?:'ll| will)?\s+(?:write|provide|send|supply)|client\s+(?:provides?|supplies?)|you(?:'ll| will| can)?\s+(?:write|draft|handle)|copywriting\s+included|bullet points|all\s+\d+\s+pages|home(?:page)?\s*,|about\s*,)\b/i.test(lower);

    var resolved = false;
    var matchedRe = null;
    var reason = '';

    if (reqCategory === 'Budget') {
      if (hasBudget && !hasHedge) {
        resolved = true;
        matchedRe = BUDGET_VALUE_RE;
        reason = 'Client provided a concrete budget figure/range, resolving the missing budget requirement.';
      } else {
        resolved = false;
        reason = 'Response does not specify a concrete budget figure or range; kept as ' + currentStatus + '.';
      }
    } else if (reqCategory === 'Timeline') {
      if (hasConcreteDate && !hasHedge) {
        resolved = true;
        matchedRe = CONCRETE_DATE_RE;
        reason = 'Client provided a specific calendar date or delivery timeframe, resolving the timeline uncertainty.';
      } else {
        resolved = false;
        reason = 'Response still lacks a specific calendar date or concrete timeframe; kept as ' + currentStatus + '.';
      }
    } else if (reqCategory === 'Platform') {
      if (hasPlatform && !hasHedge) {
        resolved = true;
        matchedRe = PLATFORM_CHOICE_RE;
        reason = 'Client confirmed the target platform decision.';
      } else {
        resolved = false;
        reason = 'Platform choice remains undecided or ambiguous; kept as ' + currentStatus + '.';
      }
    } else if (reqCategory === 'Revisions & Support') {
      if (hasCountOrExplicitNone && !hasHedge) {
        resolved = true;
        matchedRe = CONCRETE_COUNT_OR_LIST_RE;
        reason = 'Client specified concrete revision/support expectations.';
      } else if (/\b(no maintenance|handle it ourselves|in-house|2 rounds|two rounds|3 rounds|three rounds|one round)\b/i.test(lower) && !hasHedge) {
        resolved = true;
        matchedRe = /\b(no maintenance|handle it ourselves|in-house|2 rounds|two rounds|3 rounds|three rounds|one round)\b/i;
        reason = 'Client clarified revision or post-launch maintenance expectations.';
      } else {
        resolved = false;
        reason = 'Response does not define specific revision limits or support terms; kept as ' + currentStatus + '.';
      }
    } else if (reqCategory === 'Content & Copy') {
      if ((hasCopyOwnership || hasCountOrExplicitNone || (!hasHedge && wordCount >= 5)) && !endsWithQuestionOnly) {
        resolved = true;
        matchedRe = hasCopyOwnership ? /\b(we(?:'ll| will)?|provide|write|draft|pages|bullet points)\b/i : null;
        reason = 'Client clarified copy/content ownership and page expectations.';
      } else {
        resolved = false;
        reason = 'Content responsibility or affected pages remain unclear; kept as ' + currentStatus + '.';
      }
    } else if (reqCategory === 'Deliverable Specs') {
      if ((hasCountOrExplicitNone || (!hasHedge && wordCount >= 4)) && !endsWithQuestionOnly) {
        resolved = true;
        matchedRe = hasCountOrExplicitNone ? CONCRETE_COUNT_OR_LIST_RE : null;
        reason = 'Client provided concrete quantities or specifications.';
      } else {
        resolved = false;
        reason = 'Quantities or specifications remain incomplete; kept as ' + currentStatus + '.';
      }
    } else {
      // General unclear / integration / scope boundary
      var hasConcreteAnswer = !hasHedge && !endsWithQuestionOnly && (wordCount >= 4 || hasPlatform || hasConcreteDate || hasBudget || hasCountOrExplicitNone || /\b(yes,?\s+\w{3,}|no,?\s+\w{3,}|skip|exclude|only\s+\w{3,})\b/i.test(lower));
      if (hasConcreteAnswer) {
        resolved = true;
        reason = 'Client response supplies concrete, actionable scope details resolving the uncertainty.';
      } else {
        resolved = false;
        reason = hasHedge
          ? 'Client response contains tentative/uncertain wording and does not resolve the requirement.'
          : 'Response is too brief or ambiguous to verify scope; kept as ' + currentStatus + '.';
      }
    }

    var supportingQuote = pickSupportingQuote(response, matchedRe);
    var quoteCheck = verifyExactQuote(supportingQuote, response);

    if (!quoteCheck.valid) {
      resolved = false;
      reason = 'Could not verify an exact supporting quote from the client response.';
    }

    return {
      resolved: resolved,
      updatedStatus: resolved ? 'Confirmed' : currentStatus,
      confirmedCategory: mapCategoryToConfirmedCategory(reqCategory, reqLabel),
      updatedText: resolved ? formatConfirmedStatement(reqLabel, reqCategory, quoteCheck.quote, response) : '',
      supportingQuote: quoteCheck.valid ? quoteCheck.quote : '',
      quoteVerified: quoteCheck.valid,
      reason: reason,
      potentialNewScopeItems: potentialNewScopeItems
    };
  }

  async function analyzeClientReplyWithAI(questionObj, requirementObj, clientResponseText, project, options) {
    var opts = options || {};
    var ruleResult = analyzeClientReply(questionObj, requirementObj, clientResponseText, project);
    var response = String(clientResponseText || '').trim();
    if (!response) return ruleResult;

    if (typeof opts.aiEvaluator === 'function') {
      try {
        var aiRaw = await opts.aiEvaluator({
          originalRequest: (project && project.originalText) || '',
          requirement: requirementObj,
          question: questionObj,
          clientResponse: response
        });
        if (aiRaw && typeof aiRaw === 'object') {
          var qCheck = verifyExactQuote(aiRaw.supportingQuote || '', response);
          if (qCheck.valid && typeof aiRaw.resolved === 'boolean') {
            return {
              resolved: aiRaw.resolved,
              updatedStatus: aiRaw.resolved ? 'Confirmed' : ruleResult.updatedStatus,
              confirmedCategory: aiRaw.confirmedCategory || ruleResult.confirmedCategory,
              updatedText: aiRaw.resolved ? (String(aiRaw.updatedText || '').trim() || ruleResult.updatedText) : '',
              supportingQuote: qCheck.quote,
              quoteVerified: true,
              reason: String(aiRaw.reason || '').trim() || ruleResult.reason,
              potentialNewScopeItems: ruleResult.potentialNewScopeItems,
              analyzedBy: 'AI + Quote Verification'
            };
          }
        }
      } catch (e) {
        // Fall back safely to rule-based analysis
      }
    }

    ruleResult.analyzedBy = 'Rules + Quote Verification';
    return ruleResult;
  }

  var api = {
    verifyExactQuote: verifyExactQuote,
    inferRequirementCategory: inferRequirementCategory,
    getUnresolvedRequirements: getUnresolvedRequirements,
    generateQuestionForRequirement: generateQuestionForRequirement,
    generateCombinedMessage: generateCombinedMessage,
    analyzeClientReply: analyzeClientReply,
    analyzeClientReplyWithAI: analyzeClientReplyWithAI
  };

  if (global) {
    global.ScopeShieldReplyLoop = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
