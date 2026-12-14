(function (global) {
  'use strict';

  var CLASSIFICATIONS = ['Inside Scope', 'Outside Scope', 'Modified Scope', 'Unclear'];

  var STOPWORDS = {
    the: 1, a: 1, an: 1, and: 1, or: 1, but: 1, if: 1, of: 1, to: 1, for: 1,
    in: 1, on: 1, at: 1, by: 1, with: 1, from: 1, as: 1, is: 1, are: 1, was: 1,
    were: 1, be: 1, been: 1, being: 1, have: 1, has: 1, had: 1, do: 1, does: 1,
    did: 1, will: 1, would: 1, could: 1, should: 1, can: 1, may: 1, might: 1,
    we: 1, you: 1, they: 1, i: 1, our: 1, your: 1, us: 1, it: 1, its: 1,
    this: 1, that: 1, these: 1, those: 1, also: 1, too: 1, very: 1, just: 1,
    really: 1, please: 1, thanks: 1, thank: 1, hi: 1, hello: 1, hey: 1,
    need: 1, want: 1, like: 1, get: 1, make: 1, keep: 1, use: 1, using: 1,
    still: 1, already: 1, now: 1, let: 1, know: 1, about: 1
  };

  var TOPIC_RULES = [
    { topic: 'website_pages', re: /\b(\d+[-\s]?page|pages?|homepage|landing page|about page|contact page|website|site|redesign|refresh)\b/i },
    { topic: 'ordering_ecommerce', re: /\b(catering|order(?:ing)?|cart|checkout|payment|stripe|paypal|e-?commerce|store|shop|catalog(?:ue)?|product|booking|reservation|subscription)\b/i },
    { topic: 'platform', re: /\b(squarespace|shopify|wordpress|webflow|wix|react|next\.?js|ios|android|mobile app|native app|platform|cms|hosting)\b/i },
    { topic: 'copywriting', re: /\b(copywriting|copy|text|content|blog|articles?|writing|proofread)\b/i },
    { topic: 'assets', re: /\b(logo|photo(?:s|graphy)?|images?|pictures?|icons?|brand(?:ing)?|video|illustrations?|assets?)\b/i },
    { topic: 'integrations', re: /\b(whatsapp|instagram|facebook|twitter|tiktok|linkedin|youtube|social media|mailchimp|newsletter|email marketing|crm|analytics|seo|multi-?language|translation|login|user accounts?|sign[- ]?in|admin|dashboard|chat|map|calendar|sms|notifications?|api|webhook)\b/i },
    { topic: 'timeline', re: /\b(deadline|launch|deliver(?:y)?|timeline|schedule|urgent|asap|rush|before|by\s+(?:next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|\d)|in\s+\d+\s+(?:days?|weeks?|months?)|within\s+\d+\s+(?:days?|weeks?|months?))\b/i },
    { topic: 'budget', re: /\b(budget|cost|price|pricing|fee|rate|quote)\b|[\$\u20b9\u20ac\u00a3]\s?\d/i },
    { topic: 'revisions_support', re: /\b(revisions?|rounds?|tweaks?|maintenance|support|retainer|training|handover)\b/i }
  ];

  var CONCRETE_TERM_SPECS = [
    { key: 'blog', re: /\bblogs?\b/i },
    { key: 'seo', re: /\bseo\b/i },
    { key: 'mobile app', re: /\bmobile apps?\b/i },
    { key: 'ios', re: /\bios\b/i },
    { key: 'android', re: /\bandroid\b/i },
    { key: 'whatsapp', re: /\bwhatsapp\b/i },
    { key: 'instagram', re: /\binstagram\b/i },
    { key: 'facebook', re: /\bfacebook\b/i },
    { key: 'twitter', re: /\btwitter\b/i },
    { key: 'tiktok', re: /\btiktok\b/i },
    { key: 'linkedin', re: /\blinkedin\b/i },
    { key: 'youtube', re: /\byoutube\b/i },
    { key: 'mailchimp', re: /\bmailchimp\b/i },
    { key: 'newsletter', re: /\bnewsletters?\b/i },
    { key: 'email marketing', re: /\bemail marketing\b/i },
    { key: 'crm', re: /\bcrm\b/i },
    { key: 'analytics', re: /\banalytics\b/i },
    { key: 'multi-language', re: /\b(?:multi-?language|multilingual)\b/i },
    { key: 'translation', re: /\btranslations?\b/i },
    { key: 'login', re: /\blogin\b/i },
    { key: 'user account', re: /\buser accounts?\b/i },
    { key: 'sign in', re: /\bsign[- ]?in\b/i },
    { key: 'admin', re: /\badmin\b/i },
    { key: 'dashboard', re: /\bdashboards?\b/i },
    { key: 'live chat', re: /\blive chat\b/i },
    { key: 'chatbot', re: /\bchatbots?\b/i },
    { key: 'map', re: /\bmaps?\b/i },
    { key: 'calendar', re: /\bcalendars?\b/i },
    { key: 'booking', re: /\bbookings?\b/i },
    { key: 'reservation', re: /\breservations?\b/i },
    { key: 'sms', re: /\bsms\b/i },
    { key: 'notifications', re: /\bnotifications?\b/i },
    { key: 'api', re: /\bapi\b/i },
    { key: 'payment', re: /\bpayments?\b/i },
    { key: 'stripe', re: /\bstripe\b/i },
    { key: 'paypal', re: /\bpaypal\b/i },
    { key: 'checkout', re: /\bcheckout\b/i },
    { key: 'shopping cart', re: /\bshopping carts?\b/i },
    { key: 'subscription', re: /\bsubscriptions?\b/i },
    { key: 'dark mode', re: /\bdark mode\b/i },
    { key: 'social media', re: /\bsocial media\b/i },
    { key: 'copywriting', re: /\bcopywriting\b/i },
    { key: 'illustrations', re: /\billustrations?\b/i },
    { key: 'video', re: /\bvideos?\b/i },
    { key: 'training', re: /\btraining\b/i },
    { key: 'maintenance', re: /\bmaintenance\b/i },
    { key: 'retainer', re: /\bretainer\b/i },
    { key: 'hosting', re: /\bhosting\b/i },
    { key: 'e-commerce', re: /\be-?commerce\b/i },
    { key: 'portal', re: /\bportals?\b/i },
    { key: 'cms', re: /\bcms\b/i },
    { key: 'shopify', re: /\bshopify\b/i },
    { key: 'wordpress', re: /\bwordpress\b/i },
    { key: 'webflow', re: /\bwebflow\b/i },
    { key: 'wix', re: /\bwix\b/i },
    { key: 'squarespace', re: /\bsquarespace\b/i },
    { key: 'contact form', re: /\bcontact forms?\b/i },
    { key: 'gallery', re: /\bgaller(?:y|ies)\b/i },
    { key: 'catalogue', re: /\bcatalog(?:ue)?s?\b/i },
    { key: 'testimonials', re: /\btestimonials?\b/i },
    { key: 'reviews', re: /\breviews?\b/i },
    { key: 'loyalty', re: /\bloyalty\b/i },
    { key: 'gift card', re: /\bgift cards?\b/i },
    { key: 'invoice', re: /\binvoic(?:e|es|ing)\b/i },
    { key: 'pdf', re: /\bpdf\b/i },
    { key: 'export', re: /\bexport\b/i }
  ];

  var PLATFORM_NAMES = ['squarespace', 'shopify', 'wordpress', 'webflow', 'wix', 'react', 'nextjs', 'next.js', 'ios', 'android'];

  var MODIFICATION_CUE_RE = /\b(instead of|rather than|switch(?:ing)? to|migrat(?:e|ing) to|mov(?:e|ing) from|chang(?:e|ing)|replac(?:e|ing)|(?<!quick\s)(?<!status\s)(?<!brief\s)updat(?:e|ing)(?!\s+on\b)|expand(?:ing)?|increas(?:e|ing)|extend(?:ing)?|shorten(?:ing)?|mov(?:e|ing) up|pull(?:ing)? forward|earlier|now need|actually|bump(?:ing)?|upgrad(?:e|ing)|convert(?:ing)? to|more pages|extra pages|additional pages)\b/i;

  var ADDITION_CUE_RE = /\b(also|in addition|additionally|plus|on top of|another|extra|new feature|new page|can we add|could we add|please add|we(?:'d| would) like to add|want to (?:add|include)|need to add|include an?|throw in)\b|^\s*add\b(?!\s+to\s+cart\b)/i;

  var HARD_UNCLEAR_CUE_RE = /\b(maybe|might|possibly|perhaps|not sure|unsure|haven't decided|have not decided|tbd|to be decided|later|eventually|think about|wondering if|if possible|something like|kind of|sort of|make it pop|looks? dated|wow factor|stand out|vibe|feel)\b/i;

  var SUBJECTIVE_UNCLEAR_RE = /\b(?:(more|less|cleaner|sleeker|fancier|better|nicer)\s+)?(modern|dynamic|clean(?:er)?|premium|interactive|polished|sleek(?:er)?|fancier|better|nicer|elevated|upscale|high-end|professional|attractive|appealing)\b/i;

  var UNCLEAR_CUE_RE = new RegExp(HARD_UNCLEAR_CUE_RE.source + '|' + SUBJECTIVE_UNCLEAR_RE.source, 'i');

  var GREETING_ONLY_RE = /^(hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|best|regards|cheers|talk soon|let me know)[\s!.,]*$/i;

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
    return { valid: false, quote: '' };
  }

  function tokenize(text) {
    var raw = String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];
    var tokens = [];
    var seen = {};
    for (var i = 0; i < raw.length; i++) {
      var w = raw[i];
      if (w.length <= 1 && !/^\d$/.test(w)) continue;
      if (STOPWORDS[w]) continue;
      var stem = w;
      if (stem.length > 4 && /ies$/.test(stem)) stem = stem.slice(0, -3) + 'y';
      else if (stem.length > 4 && /ing$/.test(stem)) stem = stem.slice(0, -3);
      else if (stem.length > 3 && /s$/.test(stem) && !/ss$/.test(stem)) stem = stem.slice(0, -1);
      if (!seen[stem]) {
        seen[stem] = true;
        tokens.push(stem);
      }
    }
    return tokens;
  }

  function extractTopics(text) {
    var s = String(text || '');
    var topics = [];
    for (var i = 0; i < TOPIC_RULES.length; i++) {
      if (TOPIC_RULES[i].re.test(s)) {
        topics.push(TOPIC_RULES[i].topic);
      }
    }
    return topics;
  }

  function extractConcreteTerms(text) {
    var lower = String(text || '').toLowerCase();
    var found = [];
    for (var i = 0; i < CONCRETE_TERM_SPECS.length; i++) {
      var spec = CONCRETE_TERM_SPECS[i];
      if (spec.re.test(lower)) {
        found.push(spec.key);
      }
    }
    return found;
  }

  function hasUnclearIntent(lowerText, baselineFullText) {
    if (HARD_UNCLEAR_CUE_RE.test(lowerText)) {
      return true;
    }
    var m = lowerText.match(SUBJECTIVE_UNCLEAR_RE);
    if (!m) return false;
    var modifier = m[1] || '';
    var term = m[2] || '';
    if (modifier || /(?:er)$/.test(term) || /\bmake\b/.test(lowerText)) {
      return true;
    }
    if (!baselineFullText) return true;
    var termRe = new RegExp('\\b' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
    return !termRe.test(baselineFullText);
  }

  function extractPlatforms(text) {
    var lower = String(text || '').toLowerCase();
    var found = [];
    for (var i = 0; i < PLATFORM_NAMES.length; i++) {
      var p = PLATFORM_NAMES[i];
      var escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp('\\b' + escaped + '\\b', 'i').test(lower)) {
        found.push(p);
      }
    }
    return found;
  }

  function extractPageCounts(text) {
    var s = String(text || '');
    var counts = [];
    var re = /\b(\d+)\s*[-\s]?\s*pages?\b/gi;
    var m;
    while ((m = re.exec(s)) !== null) {
      counts.push(parseInt(m[1], 10));
    }
    return counts;
  }

  function extractMoneyValues(text) {
    var s = String(text || '');
    var vals = [];
    var re = /[\$\u20b9\u20ac\u00a3]\s?([\d,]+(?:\.\d+)?)/g;
    var m;
    while ((m = re.exec(s)) !== null) {
      vals.push(parseFloat(m[1].replace(/,/g, '')));
    }
    return vals;
  }

  function extractTimeMarkers(text) {
    var s = String(text || '').toLowerCase();
    var markers = [];
    var re = /\b(urgent|asap|rush|tomorrow|next week|this week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter|\d+\s+(?:days?|weeks?|months?))\b/gi;
    var m;
    while ((m = re.exec(s)) !== null) {
      markers.push(m[1].toLowerCase());
    }
    return markers;
  }

  function splitIntoStatements(rawText) {
    var text = String(rawText || '');
    if (!text.trim()) return [];

    var spans = [];
    var lineStart = 0;
    var lines = text.split(/\r?\n/);

    for (var li = 0; li < lines.length; li++) {
      var line = lines[li];
      var lineOffset = text.indexOf(line, lineStart);
      if (lineOffset === -1) lineOffset = lineStart;
      lineStart = lineOffset + line.length + 1;

      if (!line.trim()) continue;

      // Split sentences within the line while tracking exact offsets
      var sentenceRe = /[^.!?]+[.!?]?/g;
      var sm;
      while ((sm = sentenceRe.exec(line)) !== null) {
        var rawSent = sm[0];
        var sentTrim = rawSent.trim();
        if (!sentTrim) continue;
        var sentStartInLine = sm.index + rawSent.indexOf(sentTrim);
        var sentGlobalStart = lineOffset + sentStartInLine;

        // Clean trailing punctuation only if appropriate, keeping exact substring in text
        var subClauses = splitLongSentenceClauses(text, sentGlobalStart, sentTrim);
        for (var ci = 0; ci < subClauses.length; ci++) {
          var clause = subClauses[ci];
          if (isRelevantStatement(clause.quote)) {
            spans.push(clause);
          }
        }
      }
    }

    return spans;
  }

  function hasClauseMeaning(text) {
    var s = String(text || '').trim();
    if (!s || GREETING_ONLY_RE.test(s)) return false;
    if (tokenize(s).length >= 2) return true;
    if (extractTopics(s).length > 0 || extractConcreteTerms(s).length > 0) return true;
    if (extractPageCounts(s).length > 0 || extractMoneyValues(s).length > 0) return true;
    return UNCLEAR_CUE_RE.test(s);
  }

  function splitLongSentenceClauses(fullText, globalStart, sentenceText) {
    // Split compound clauses on "; ", ", also/plus/and/but ...", or " and/but <action/clause>"
    var splitRe = /\s*(?:;\s+|\s*,\s*(?:(?:and|but)\s+(?=(?:please\s+)?(?:also\s+)?(?:add|include|integrate|connect|build|create|implement|set\s+up|setup|switch|change|increase|expand|extend|update|upgrade|modify|replace|remove|keep|make|we|can|could|actually|now)\b)|(?=(?:also|plus|switch|change|increase|expand|add|make|keep)\b))|\s+(?:and|but)\s+(?=(?:please\s+)?(?:also\s+)?(?:add|include|integrate|connect|build|create|implement|set\s+up|setup|switch|change|increase|expand|extend|update|upgrade|modify|replace|remove|keep|make|we(?:'d|\s+would|\s+will|\s+need|\s+want|\s+also)?|can\s+(?:we|you)|could\s+(?:we|you))\b)|\s+(?=(?:also|plus|and\s+also|instead\s+of)\b))/gi;
    var parts = [];
    var lastIdx = 0;
    var m;

    while ((m = splitRe.exec(sentenceText)) !== null) {
      var left = sentenceText.slice(lastIdx, m.index).trim();
      var rightStart = m.index + m[0].length;
      var right = sentenceText.slice(rightStart).trim();

      if (hasClauseMeaning(left) && hasClauseMeaning(right)) {
        var leftClean = left.replace(/^[,;\s]+|[,;\s]+$/g, '');
        if (leftClean) {
          var leftOff = fullText.indexOf(leftClean, globalStart + lastIdx);
          if (leftOff !== -1) {
            parts.push({ quote: leftClean, start: leftOff, end: leftOff + leftClean.length });
          }
        }
        lastIdx = rightStart;
      }
    }

    var tail = sentenceText.slice(lastIdx).trim().replace(/^[,\s]+/, '');
    if (tail) {
      var tailOff = fullText.indexOf(tail, globalStart + lastIdx);
      if (tailOff !== -1) {
        parts.push({ quote: tail, start: tailOff, end: tailOff + tail.length });
      }
    }

    if (!parts.length) {
      var fallback = sentenceText.trim();
      var fbOff = fullText.indexOf(fallback, globalStart);
      if (fbOff !== -1) {
        parts.push({ quote: fallback, start: fbOff, end: fbOff + fallback.length });
      }
    }
    return parts;
  }

  function isRelevantStatement(quote) {
    var trimmed = String(quote || '').trim();
    if (!trimmed || trimmed.length < 4) return false;
    if (GREETING_ONLY_RE.test(trimmed)) return false;
    var toks = tokenize(trimmed);
    var topics = extractTopics(trimmed);
    var concrete = extractConcreteTerms(trimmed);
    if (toks.length === 0 && topics.length === 0 && concrete.length === 0) return false;
    if (toks.length === 1 && topics.length === 0 && concrete.length === 0 && !UNCLEAR_CUE_RE.test(trimmed)) return false;
    return true;
  }

  function buildBaselineRecords(baseline) {
    var records = [];
    var confirmed = (baseline && Array.isArray(baseline.confirmed)) ? baseline.confirmed : [];
    var deliverables = (baseline && Array.isArray(baseline.deliverables)) ? baseline.deliverables : [];

    confirmed.forEach(function (item) {
      if (!item || !item.text) return;
      var combined = [item.category || '', item.text || '', item.quote || ''].join(' ');
      records.push({
        id: item.id || '',
        category: item.category || 'Deliverable',
        text: item.text,
        quote: item.quote || '',
        tokens: tokenize(combined),
        topics: extractTopics(combined),
        concrete: extractConcreteTerms(combined),
        platforms: extractPlatforms(combined),
        pageCounts: extractPageCounts(combined),
        moneyValues: extractMoneyValues(combined),
        timeMarkers: extractTimeMarkers(combined),
        isClientResponsibility: item.category === 'Responsibility' || /\b(client will|already have|client provides?|supplied by client)\b/i.test(combined)
      });
    });

    deliverables.forEach(function (deliv, idx) {
      var txt = typeof deliv === 'string' ? deliv : (deliv && deliv.text ? deliv.text : '');
      if (!txt) return;
      var alreadyCovered = records.some(function (r) {
        return r.text.toLowerCase() === txt.toLowerCase() || txt.toLowerCase().indexOf(r.text.toLowerCase()) !== -1;
      });
      if (!alreadyCovered) {
        records.push({
          id: (deliv && deliv.id) || ('base_dod_' + idx),
          category: 'Agreed Deliverable',
          text: txt,
          quote: '',
          tokens: tokenize(txt),
          topics: extractTopics(txt),
          concrete: extractConcreteTerms(txt),
          platforms: extractPlatforms(txt),
          pageCounts: extractPageCounts(txt),
          moneyValues: extractMoneyValues(txt),
          timeMarkers: extractTimeMarkers(txt),
          isClientResponsibility: /\bclient\b/i.test(txt)
        });
      }
    });

    if (records.length === 0 && baseline && baseline.originalText) {
      var fallbackSpans = splitIntoStatements(baseline.originalText);
      fallbackSpans.forEach(function (sp, idx) {
        var txt = sp.quote;
        records.push({
          id: 'base_orig_' + idx,
          category: 'Deliverable',
          text: txt,
          quote: txt,
          tokens: tokenize(txt),
          topics: extractTopics(txt),
          concrete: extractConcreteTerms(txt),
          platforms: extractPlatforms(txt),
          pageCounts: extractPageCounts(txt),
          moneyValues: extractMoneyValues(txt),
          timeMarkers: extractTimeMarkers(txt),
          isClientResponsibility: /\b(client will|already have|client provides?|supplied by client)\b/i.test(txt)
        });
      });
    }

    return records;
  }

  function scoreBaselineMatch(stmtInfo, baseRec) {
    var sharedTokens = 0;
    var baseTokSet = {};
    baseRec.tokens.forEach(function (t) { baseTokSet[t] = true; });
    stmtInfo.tokens.forEach(function (t) {
      if (baseTokSet[t]) sharedTokens += 1;
    });

    var sharedTopics = [];
    stmtInfo.topics.forEach(function (tp) {
      if (baseRec.topics.indexOf(tp) !== -1) sharedTopics.push(tp);
    });

    var sharedConcrete = [];
    stmtInfo.concrete.forEach(function (ct) {
      if (baseRec.concrete.indexOf(ct) !== -1) sharedConcrete.push(ct);
    });

    var unionLen = Math.max(1, stmtInfo.tokens.length + baseRec.tokens.length - sharedTokens);
    var jaccard = sharedTokens / unionLen;
    var score = (sharedTokens * 2) + (sharedTopics.length * 2.5) + (sharedConcrete.length * 3) + (jaccard * 4);

    return {
      score: score,
      sharedTokens: sharedTokens,
      sharedTopics: sharedTopics,
      sharedConcrete: sharedConcrete,
      jaccard: jaccard
    };
  }

  function buildImpact(classification, stmtInfo, deltaReason) {
    var topics = stmtInfo.topics;
    var concrete = stmtInfo.concrete;

    if (classification === 'Inside Scope') {
      return {
        deliverables: 'No new deliverables added; aligns with existing approved baseline.',
        timeline: 'No timeline impact expected under current scope.',
        budget: 'No additional budget required.',
        workload: 'Included in planned baseline effort.',
        summary: 'No scope expansion; covered by approved baseline.'
      };
    }

    if (classification === 'Unclear') {
      return {
        deliverables: 'Uncertain until ambiguous wording is clarified with the client.',
        timeline: 'Potential schedule risk if clarification introduces extra work.',
        budget: 'Estimate cannot be confirmed until scope boundary is defined.',
        workload: 'Requires discovery / clarification before committing effort.',
        summary: 'Unverified scope boundary; clarify before quoting or committing.'
      };
    }

    if (classification === 'Modified Scope') {
      var hasTimeline = topics.indexOf('timeline') !== -1 || /\b(urgent|asap|rush|earlier|days?|weeks?|friday|monday)\b/i.test(stmtInfo.quote);
      var hasPlatform = stmtInfo.platforms.length > 0;
      var hasBudget = topics.indexOf('budget') !== -1 || stmtInfo.moneyValues.length > 0;
      var hasCopy = topics.indexOf('copywriting') !== -1;
      var hasPages = stmtInfo.pageCounts.length > 0 || /\b(extra|more)\s+pages?\b/i.test(stmtInfo.quote);
      var hasPayment = concrete.some(function (t) { return /payment|stripe|paypal|checkout|cart|e-?commerce|booking/.test(t); });

      return {
        deliverables: hasPlatform
          ? 'Changes implementation platform/architecture for an approved deliverable.'
          : (hasPages ? 'Expands approved page count and layout deliverables.' : (hasPayment ? 'Upgrades existing feature with transactional/checkout deliverables.' : 'Modifies specification of an existing approved deliverable.')),
        timeline: hasTimeline
          ? 'Direct timeline pressure: target delivery window shifted or tightened.'
          : (hasPlatform || hasPayment || hasPages ? 'Likely extends build & QA schedule beyond original baseline estimate.' : 'May require schedule adjustment depending on change complexity.'),
        budget: hasBudget
          ? 'Direct budget impact: pricing/budget constraint altered.'
          : 'Change order or revised fee estimate recommended to cover the modification.',
        workload: hasCopy
          ? 'Shifts content creation/copywriting effort onto the freelancer.'
          : (hasPlatform ? 'Requires rework or re-implementation on the newly requested platform.' : 'Increases design, build, and testing workload relative to baseline.'),
        summary: deltaReason || 'Modifies an existing approved requirement; review timeline and budget impact.'
      };
    }

    // Outside Scope
    var isIntegration = topics.indexOf('integrations') !== -1 || concrete.some(function (t) { return /payment|stripe|paypal|whatsapp|mailchimp|crm|api|analytics|seo|login|admin|dashboard/.test(t); });
    var isNewDeliverable = topics.indexOf('copywriting') !== -1 || topics.indexOf('platform') !== -1 || concrete.some(function (t) { return /blog|mobile app|ios|android|multi-language|video|illustrations/.test(t); });

    return {
      deliverables: isNewDeliverable
        ? 'Adds a new deliverable outside the approved baseline.'
        : (isIntegration ? 'Adds a new feature/integration not included in the approved baseline.' : 'Introduces additional work beyond agreed deliverables.'),
      timeline: 'Adds design, implementation, and testing time; launch date may shift unless phased.',
      budget: 'Additional cost / change-order quote required outside original fee.',
      workload: isIntegration
        ? 'Increases technical integration, configuration, and QA workload.'
        : 'Increases total project hours and review overhead.',
      summary: 'New out-of-scope work requiring client approval and revised timeline/budget.'
    };
  }

  function classifyStatement(span, baselineRecords, baseline) {
    var quote = span.quote;
    var lower = quote.toLowerCase();
    var stmtInfo = {
      quote: quote,
      tokens: tokenize(quote),
      topics: extractTopics(quote),
      concrete: extractConcreteTerms(quote),
      platforms: extractPlatforms(quote),
      pageCounts: extractPageCounts(quote),
      moneyValues: extractMoneyValues(quote),
      timeMarkers: extractTimeMarkers(quote)
    };

    var baselineFullText = [
      (baseline && baseline.originalText) || '',
      baselineRecords.map(function (r) { return r.text + ' ' + r.quote; }).join(' ')
    ].join(' ').toLowerCase();

    var baselinePlatforms = extractPlatforms(baselineFullText);
    var baselinePageCounts = extractPageCounts(baselineFullText);
    var baselineMoney = extractMoneyValues(baselineFullText);
    var baselineConcrete = extractConcreteTerms(baselineFullText);

    // Find best matching baseline record
    var bestMatch = null;
    var bestEval = { score: 0, sharedTokens: 0, sharedTopics: [], sharedConcrete: [], jaccard: 0 };

    for (var i = 0; i < baselineRecords.length; i++) {
      var ev = scoreBaselineMatch(stmtInfo, baselineRecords[i]);
      if (ev.score > bestEval.score) {
        bestEval = ev;
        bestMatch = baselineRecords[i];
      }
    }

    var hasModCue = MODIFICATION_CUE_RE.test(lower);
    var hasAddCue = ADDITION_CUE_RE.test(lower);
    var hasUnclearCue = hasUnclearIntent(lower, baselineFullText);

    // Identify genuinely new concrete terms not present anywhere in the baseline
    var unseenConcrete = stmtInfo.concrete.filter(function (term) {
      if (baselineConcrete.indexOf(term) !== -1) return false;
      // Avoid flagging generic 'website'/'page' if website_pages is already in baseline
      if ((term === 'contact form' || term === 'gallery') && baselineConcrete.indexOf(term) !== -1) return false;
      return true;
    });

    // Check explicit platform change vs baseline
    var newPlatformDiff = stmtInfo.platforms.filter(function (p) {
      return baselinePlatforms.length > 0 && baselinePlatforms.indexOf(p) === -1;
    });
    var unseenPlatform = stmtInfo.platforms.filter(function (p) {
      return baselinePlatforms.indexOf(p) === -1;
    });

    // Check page count delta (e.g., 5-page -> 8-page or "3 extra pages")
    var hasPageCountDiff = stmtInfo.pageCounts.some(function (cnt) {
      return baselinePageCounts.length > 0 && baselinePageCounts.indexOf(cnt) === -1;
    }) || /\b(extra|additional|more)\s+\d*\s*pages?\b/i.test(lower);

    // Check money/budget delta
    var hasBudgetDiff = stmtInfo.moneyValues.some(function (v) {
      return baselineMoney.length > 0 && baselineMoney.indexOf(v) === -1;
    });

    // Check responsibility flip (e.g., baseline says client provides logo/photos/copy, new message asks us to create/write it)
    var asksFreelancerToWriteOrCreate = /\b(can you|could you|please|need you to|want you to|you(?:'ll| will) need to)\s+(write|create|design|shoot|source|provide|draft|handle)\b/i.test(lower);
    var responsibilityFlip = false;
    if (bestMatch && bestMatch.isClientResponsibility && asksFreelancerToWriteOrCreate) {
      responsibilityFlip = true;
    } else if (asksFreelancerToWriteOrCreate && /\b(copy|text|content|photos?|images?|logo)\b/i.test(lower)) {
      var assetBaseline = baselineRecords.filter(function (r) {
        return r.isClientResponsibility && (r.topics.indexOf('assets') !== -1 || r.topics.indexOf('copywriting') !== -1);
      })[0];
      if (assetBaseline) {
        bestMatch = assetBaseline;
        responsibilityFlip = true;
      }
    }

    // Check timeline change against baseline date/timeline requirement
    var timelineRecord = baselineRecords.filter(function (r) {
      return r.category === 'Date' || r.topics.indexOf('timeline') !== -1;
    })[0] || null;
    var hasTimelineShift = false;
    if (stmtInfo.topics.indexOf('timeline') !== -1 && (hasModCue || /\b(urgent|asap|rush|earlier|sooner|move up|instead|by friday|by monday|next week|within \d+ days?|in \d+ days?)\b/i.test(lower))) {
      hasTimelineShift = true;
      if (!bestMatch && timelineRecord) bestMatch = timelineRecord;
    }

    // 1. MODIFIED SCOPE checks
    if (newPlatformDiff.length > 0 && bestMatch) {
      var platReason = 'Requests switching or changing platform to "' + newPlatformDiff.join(', ') + '" compared to the approved baseline (' + baselinePlatforms.join(', ') + ').';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: platReason,
        impact: buildImpact('Modified Scope', stmtInfo, platReason)
      };
    }

    if (hasPageCountDiff && bestMatch) {
      var pageReason = 'Changes the approved page scope (' + bestMatch.text + ') by modifying or adding page counts.';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: pageReason,
        impact: buildImpact('Modified Scope', stmtInfo, pageReason)
      };
    }

    if (responsibilityFlip && bestMatch) {
      var respReason = 'Shifts responsibility for "' + bestMatch.text + '" from client-provided to freelancer-delivered.';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: respReason,
        impact: buildImpact('Modified Scope', stmtInfo, respReason)
      };
    }

    if (hasBudgetDiff && bestMatch) {
      var budReason = 'Alters the stated budget figure relative to the approved baseline requirement.';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: budReason,
        impact: buildImpact('Modified Scope', stmtInfo, budReason)
      };
    }

    if (hasTimelineShift && (bestMatch || timelineRecord)) {
      var matchedTl = timelineRecord || bestMatch;
      var tlReason = 'Modifies or accelerates the delivery timeline compared to the approved baseline (' + matchedTl.text + ').';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: matchedTl.id, category: matchedTl.category, text: matchedTl.text, quote: matchedTl.quote },
        reason: tlReason,
        impact: buildImpact('Modified Scope', stmtInfo, tlReason)
      };
    }

    if (hasModCue && bestMatch && bestEval.score >= 2.5 && unseenConcrete.length === 0) {
      var modReason = 'Modifies or adjusts an existing approved baseline requirement ("' + bestMatch.text + '").';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: modReason,
        impact: buildImpact('Modified Scope', stmtInfo, modReason)
      };
    }

    // If a statement modifies an existing ordering/ecommerce capability AND adds an unseen transactional upgrade (e.g. Stripe checkout on catering ordering) without an addition cue
    if (bestMatch && bestEval.score >= 3 && unseenConcrete.length > 0 && !hasAddCue &&
        bestEval.sharedTopics.indexOf('ordering_ecommerce') !== -1 &&
        (bestEval.sharedConcrete.length > 0 || bestEval.sharedTokens >= 2 || hasModCue)) {
      var upgReason = 'Expands "' + bestMatch.text + '" by adding capabilities not in the approved baseline (' + unseenConcrete.join(', ') + ').';
      return {
        classification: 'Modified Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: upgReason,
        impact: buildImpact('Modified Scope', stmtInfo, upgReason)
      };
    }

    // 2. UNCLEAR checks (ambiguous, hedged, or subjective without concrete deliverable)
    if (hasUnclearCue && unseenConcrete.length === 0 && newPlatformDiff.length === 0 && unseenPlatform.length === 0 && !hasPageCountDiff && !hasBudgetDiff && !hasTimelineShift && !responsibilityFlip) {
      return {
        classification: 'Unclear',
        quote: quote,
        baselineMatch: bestMatch && bestEval.score >= 2.5 ? { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote } : null,
        reason: 'Uses tentative or subjective language without specifying concrete deliverables or boundaries against the approved baseline.',
        impact: buildImpact('Unclear', stmtInfo)
      };
    }

    // 3. OUTSIDE SCOPE checks (new features, platforms, integrations, deliverables not in baseline)
    if (unseenConcrete.length > 0 || unseenPlatform.length > 0) {
      var newItems = unseenConcrete.concat(unseenPlatform.filter(function (p) { return unseenConcrete.indexOf(p) === -1; }));
      return {
        classification: 'Outside Scope',
        quote: quote,
        baselineMatch: null,
        reason: 'Requests "' + newItems.join(', ') + '", which is not covered in the approved baseline requirements or deliverables.',
        impact: buildImpact('Outside Scope', stmtInfo)
      };
    }

    if (hasAddCue && (!bestMatch || bestEval.score < 5)) {
      if (hasUnclearCue) {
        return {
          classification: 'Unclear',
          quote: quote,
          baselineMatch: null,
          reason: 'Mentions a potential addition with tentative wording; concrete requirements are missing.',
          impact: buildImpact('Unclear', stmtInfo)
        };
      }
      return {
        classification: 'Outside Scope',
        quote: quote,
        baselineMatch: null,
        reason: 'Uses additive phrasing requesting additional work not present in the approved scope baseline.',
        impact: buildImpact('Outside Scope', stmtInfo)
      };
    }

    // Even if baseline had no platform mention, explicit new platform/deliverable request without baseline overlap
    if (stmtInfo.topics.length > 0 && (!bestMatch || bestEval.score < 2.5)) {
      if (hasUnclearCue || /\?$/.test(quote.trim()) && stmtInfo.topics.indexOf('budget') === -1 && stmtInfo.concrete.length === 0) {
        return {
          classification: 'Unclear',
          quote: quote,
          baselineMatch: null,
          reason: 'Insufficient detail in the new message to confirm whether this falls inside or outside the approved baseline.',
          impact: buildImpact('Unclear', stmtInfo)
        };
      }
      return {
        classification: 'Outside Scope',
        quote: quote,
        baselineMatch: null,
        reason: 'Introduces a new requirement or constraint (' + stmtInfo.topics.join(', ').replace(/_/g, ' ') + ') that does not match any approved baseline item.',
        impact: buildImpact('Outside Scope', stmtInfo)
      };
    }

    // 4. INSIDE SCOPE checks
    if (bestMatch && !hasUnclearCue && unseenConcrete.length === 0 && unseenPlatform.length === 0 &&
        !hasPageCountDiff && !hasBudgetDiff && !hasTimelineShift && !responsibilityFlip &&
        (bestEval.score >= 3.5 || bestEval.sharedConcrete.length > 0 || (bestEval.sharedTokens >= 2 && bestEval.sharedTopics.length >= 1))) {
      return {
        classification: 'Inside Scope',
        quote: quote,
        baselineMatch: { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote },
        reason: 'Matches approved baseline requirement "' + bestMatch.text + '" without adding new deliverables or expanding constraints.',
        impact: buildImpact('Inside Scope', stmtInfo)
      };
    }

    // 5. Fallback: Unclear (never fabricate an Inside/Outside claim without evidence)
    return {
      classification: 'Unclear',
      quote: quote,
      baselineMatch: bestMatch && bestEval.score >= 2 ? { id: bestMatch.id, category: bestMatch.category, text: bestMatch.text, quote: bestMatch.quote } : null,
      reason: 'Not enough concrete requirement overlap or change detail to classify reliably against the approved baseline.',
      impact: buildImpact('Unclear', stmtInfo)
    };
  }

  function inferProposedText(item) {
    if (!item || !item.quote) return '';
    var q = item.quote.trim().replace(/[.!?]+$/, '');
    if (item.classification === 'Modified Scope' && item.baselineMatch && item.baselineMatch.text) {
      return item.baselineMatch.text + ' — updated: ' + q;
    }
    return q.charAt(0).toUpperCase() + q.slice(1);
  }

  function inferCategory(item) {
    var q = String((item && item.quote) || '').toLowerCase();
    if (/\b(ios|android|shopify|wordpress|squarespace|webflow|wix|platform)\b/.test(q)) return 'Platform';
    if (/\b(deadline|launch|before|by\s+|in\s+\d+\s+(?:days?|weeks?|months?)|urgent|asap)\b/.test(q)) return 'Date';
    if (/[\$\u20b9\u20ac\u00a3]\s?\d|\bbudget\b/.test(q)) return 'Budget';
    if (/\b(client|we will|provide|supply)\b/.test(q)) return 'Responsibility';
    if (/\b(page|blog|app|website|site|catalogue|catalog|section|portal|dashboard)\b/.test(q)) return 'Deliverable';
    return 'Feature';
  }

  function analyzeMessageAgainstBaseline(newMessage, baseline) {
    var rawMessage = String(newMessage || '');
    if (!rawMessage.trim()) {
      return {
        messageText: '',
        analyzedAt: new Date().toISOString(),
        baselineEstablished: Boolean(baseline && baseline.established),
        items: [],
        rejectedItemsCount: 0,
        quoteVerification: { verified: 0, total: 0, rejected: 0 },
        summary: { inside: 0, outside: 0, modified: 0, unclear: 0, total: 0 }
      };
    }

    var baselineRecords = buildBaselineRecords(baseline);
    var spans = splitIntoStatements(rawMessage);
    var items = [];
    var verifiedCount = 0;
    var rejectedCount = 0;

    for (var i = 0; i < spans.length; i++) {
      var span = spans[i];
      var qCheck = verifyExactQuote(span.quote, rawMessage);
      if (!qCheck.valid) {
        rejectedCount += 1;
        continue;
      }

      var result = classifyStatement(span, baselineRecords, baseline);
      var postCheck = verifyExactQuote(result.quote, rawMessage);
      if (!postCheck.valid) {
        rejectedCount += 1;
        continue;
      }

      verifiedCount += 1;
      var idx = items.length + 1;
      items.push({
        id: 'sc_' + Date.now().toString(36) + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
        classification: CLASSIFICATIONS.indexOf(result.classification) !== -1 ? result.classification : 'Unclear',
        quote: postCheck.quote,
        quoteVerified: true,
        startOffset: span.start,
        endOffset: span.end,
        baselineMatch: result.baselineMatch || null,
        reason: result.reason,
        impact: result.impact,
        proposedText: inferProposedText(result),
        proposedCategory: inferCategory(result),
        decision: 'pending',
        decidedAt: null,
        manuallyEdited: false
      });
    }

    var summary = {
      inside: items.filter(function (x) { return x.classification === 'Inside Scope'; }).length,
      outside: items.filter(function (x) { return x.classification === 'Outside Scope'; }).length,
      modified: items.filter(function (x) { return x.classification === 'Modified Scope'; }).length,
      unclear: items.filter(function (x) { return x.classification === 'Unclear'; }).length,
      total: items.length
    };

    return {
      messageText: rawMessage,
      analyzedAt: new Date().toISOString(),
      baselineEstablished: Boolean(baseline && baseline.established),
      items: items,
      rejectedItemsCount: rejectedCount,
      quoteVerification: {
        verified: verifiedCount,
        total: verifiedCount + rejectedCount,
        rejected: rejectedCount
      },
      summary: summary
    };
  }

  var api = {
    CLASSIFICATIONS: CLASSIFICATIONS,
    verifyExactQuote: verifyExactQuote,
    splitIntoStatements: splitIntoStatements,
    buildBaselineRecords: buildBaselineRecords,
    analyzeMessageAgainstBaseline: analyzeMessageAgainstBaseline
  };

  if (global) {
    global.ScopeShieldChangeDetector = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
