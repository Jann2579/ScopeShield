(function () {
  'use strict';

  var dm = window.ScopeShielDataManager;
  var store = window.ScopeShieldStore;
  var replyApi = window.ScopeShieldReplyLoop;
  var selectedProjectId = null;
  var currentProject = null;
  var listEl = document.getElementById('requirements-list');
  var messageEl = document.getElementById('combined-message');
  var statusEl = document.getElementById('page-status');

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function makeId() {
    return 'reply_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function showStatus(message, kind) {
    statusEl.textContent = message;
    statusEl.className = 'rounded-md px-md py-sm text-body-sm ' + (kind === 'error'
      ? 'bg-missing-container text-on-missing-container'
      : (kind === 'success' ? 'bg-confirmed-container text-on-confirmed-container' : 'bg-surface-subtle text-on-surface'));
    statusEl.classList.remove('hidden');
  }

  function hideStatus() { statusEl.classList.add('hidden'); }

  function projectLabel(project) {
    if (!project) return 'Untitled project';
    if (project.projectName) return project.projectName;
    var first = project.confirmed && project.confirmed[0] && project.confirmed[0].text;
    return first ? (first.length > 52 ? first.slice(0, 49) + '…' : first) : (project.projectType || 'Untitled project');
  }

  function loadProject(id) {
    if (id && store) store.openProject(id);
    currentProject = dm.getProject();
    selectedProjectId = currentProject.projectId || id || null;
    render();
  }

  function populateProjects() {
    var select = document.getElementById('project-select');
    var projects = store ? store.readProjects() : [];
    var active = dm.getProject();
    var activeIsDraft = active && active.hasUserDraft;
    select.innerHTML = '';

    if (activeIsDraft && active.projectId && !projects.some(function (p) { return p.id === active.projectId; })) {
      projects.unshift({ id: active.projectId, name: projectLabel(active), state: active });
    }
    if (activeIsDraft && !active.projectId) {
      projects.unshift({ id: '__current__', name: projectLabel(active), state: active });
    }

    if (!projects.length) {
      select.innerHTML = '<option value="">No saved projects found</option>';
      currentProject = active;
      render();
      return;
    }

    projects.forEach(function (p) {
      var option = document.createElement('option');
      option.value = p.id;
      option.textContent = p.name || (p.state ? projectLabel(p.state) : 'Untitled project');
      select.appendChild(option);
    });

    var preferred = activeIsDraft && active.projectId ? active.projectId : (activeIsDraft ? '__current__' : projects[0].id);
    if (!projects.some(function (p) { return p.id === preferred; })) preferred = projects[0].id;
    select.value = preferred;
    if (preferred === '__current__') {
      currentProject = active;
      selectedProjectId = null;
      render();
    } else {
      loadProject(preferred);
    }
  }

  function getThreads(project) {
    return Array.isArray(project.clientReplyThreads) ? project.clientReplyThreads : [];
  }

  function findThread(project, req) {
    return getThreads(project).find(function (t) {
      return t.requirementId === req.id && t.sourceType === req.sourceType;
    }) || null;
  }

  function saveProject(project) {
    project.hasUserDraft = true;
    var saved = dm.saveProject(project, { force: true, source: 'client-reply-loop' });
    currentProject = saved;
    selectedProjectId = saved.projectId || selectedProjectId;
    return saved;
  }

  function ensureThread(req) {
    var project = dm.getProject();
    var threads = getThreads(project);
    var thread = threads.find(function (t) { return t.requirementId === req.id && t.sourceType === req.sourceType; });
    if (!thread) {
      thread = {
        id: makeId(),
        requirementId: req.id,
        sourceType: req.sourceType,
        requirementLabel: req.label,
        status: 'open',
        question: '',
        responses: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      threads.unshift(thread);
      project.clientReplyThreads = threads;
      saveProject(project);
    }
    return thread;
  }

  function updateThread(req, updates) {
    var project = dm.getProject();
    var threads = getThreads(project);
    var thread = threads.find(function (t) { return t.requirementId === req.id && t.sourceType === req.sourceType; });
    if (!thread) {
      thread = { id: makeId(), requirementId: req.id, sourceType: req.sourceType, requirementLabel: req.label, status: 'open', question: '', responses: [], createdAt: new Date().toISOString() };
      threads.unshift(thread);
    }
    Object.keys(updates).forEach(function (key) { thread[key] = updates[key]; });
    thread.updatedAt = new Date().toISOString();
    project.clientReplyThreads = threads;
    return saveProject(project);
  }

  function buildQuestion(req, thread, variant) {
    var generated = replyApi.generateQuestionForRequirement(req, currentProject, { variantIndex: variant || 0 });
    return thread && thread.question ? thread.question : generated.text;
  }

  function renderCounts(project) {
    document.getElementById('count-confirmed').textContent = (project.confirmed || []).length;
    document.getElementById('count-unclear').textContent = (project.unclear || []).length;
    document.getElementById('count-missing').textContent = (project.missing || []).length;
  }

  function renderRequirements(project) {
    var unresolved = replyApi.getUnresolvedRequirements(project);
    document.getElementById('open-count').textContent = unresolved.length + ' open item' + (unresolved.length === 1 ? '' : 's');
    if (!unresolved.length) {
      listEl.innerHTML = '<div class="rounded-md border border-confirmed bg-confirmed-container p-lg"><p class="font-label text-label-lg text-on-confirmed-container">All requirements are clarified.</p><p class="text-body-sm text-on-confirmed-container mt-xs">There are no Unclear or Missing requirements for this project.</p></div>';
      return;
    }

    listEl.innerHTML = unresolved.map(function (req, index) {
      var thread = findThread(project, req) || {};
      var question = thread.question || buildQuestion(req, thread, 0);
      var latestResponse = thread.responses && thread.responses.length ? thread.responses[thread.responses.length - 1] : null;
      return '<article class="border border-outline-variant rounded-lg p-md sm:p-lg flex flex-col gap-md" data-req-id="' + escapeHtml(req.id) + '" data-source-type="' + escapeHtml(req.sourceType) + '">' +
        '<div class="flex flex-wrap items-center justify-between gap-sm"><div class="flex items-center gap-sm"><span class="rounded-full px-3 py-1 text-label-md ' + (req.status === 'Missing' ? 'bg-missing-container text-on-missing-container' : 'bg-unclear-container text-on-unclear-container') + '">' + escapeHtml(req.status) + '</span><span class="text-label-sm text-on-surface-muted">' + escapeHtml(req.category) + '</span></div><span class="text-label-sm text-on-surface-muted">' + escapeHtml(req.priority) + '</span></div>' +
        '<div><h3 class="font-headline text-title-lg text-on-surface">' + escapeHtml(req.label) + '</h3><p class="text-body-sm text-on-surface-muted mt-xs">' + escapeHtml(req.explanation) + '</p></div>' +
        (req.supportingEvidence ? '<blockquote class="border-l-4 border-outline pl-md py-xs text-body-sm text-on-surface">“' + escapeHtml(req.supportingEvidence) + '” <span class="block text-label-sm text-confirmed mt-xs">Verified quote from original request</span></blockquote>' : '<p class="rounded-md bg-surface-subtle px-md py-sm text-body-sm text-on-surface-muted">No supporting quote: this detail was not specified in the original request.</p>') +
        '<div class="flex flex-col gap-xs"><label class="font-label text-label-md text-on-surface" for="question-' + index + '">Clarification question</label><textarea id="question-' + index + '" class="question-input w-full rounded-md border-outline bg-surface text-on-surface text-body-sm focus:border-primary focus:ring-primary" rows="2">' + escapeHtml(question) + '</textarea><div class="flex flex-wrap gap-sm"><button type="button" class="generate-question px-md py-2 rounded-md border border-outline-variant bg-surface-subtle text-on-surface-subtle text-label-md hover:bg-surface-accent">Generate another version</button><button type="button" class="save-question px-md py-2 rounded-md border border-outline-variant bg-surface-subtle text-on-surface-subtle text-label-md hover:bg-surface-accent">Save question</button></div></div>' +
        '<div class="flex flex-col gap-xs"><label class="font-label text-label-md text-on-surface" for="response-' + index + '">Client response</label><textarea id="response-' + index + '" class="response-input w-full rounded-md border-outline bg-surface text-on-surface text-body-sm focus:border-primary focus:ring-primary" rows="3" placeholder="Paste or enter the client’s reply here…"></textarea><button type="button" class="analyze-response self-start px-md py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary-hover">Analyse response &amp; update requirement</button></div>' +
        (latestResponse ? '<div class="rounded-md bg-surface-subtle p-md"><div class="flex flex-wrap items-center justify-between gap-xs"><p class="font-label text-label-md text-on-surface">Previous response</p>' + (latestResponse.result && latestResponse.result.provisional ? '<span class="rounded-full bg-unclear-container text-on-unclear-container px-2.5 py-0.5 text-label-sm">Provisional</span>' : '') + '</div><p class="text-body-sm text-on-surface mt-xs">' + escapeHtml(latestResponse.text) + '</p><p class="text-label-sm text-on-surface-muted mt-xs">' + escapeHtml(latestResponse.result && latestResponse.result.reason || 'Response saved') + '</p></div>' : '') +
        '</article>';
    }).join('');

    Array.prototype.forEach.call(listEl.querySelectorAll('article[data-req-id]'), function (card) {
      var reqId = card.getAttribute('data-req-id');
      var sourceType = card.getAttribute('data-source-type');
      var req = unresolved.find(function (item) { return item.id === reqId && item.sourceType === sourceType; });
      if (!req) return;
      var questionInput = card.querySelector('.question-input');

      card.querySelector('.generate-question').addEventListener('click', function () {
        var project = dm.getProject();
        var thread = findThread(project, req) || {};
        var currentVariant = thread.variantIndex || 0;
        var generated = replyApi.generateQuestionForRequirement(req, project, { variantIndex: currentVariant + 1 });
        questionInput.value = generated.text;
        updateThread(req, { question: generated.text, variantIndex: currentVariant + 1 });
        showStatus('A new question version has been generated. Review it before sending.', 'success');
      });

      card.querySelector('.save-question').addEventListener('click', function () {
        var text = questionInput.value.trim();
        if (!text) { showStatus('Enter a clarification question before saving.', 'error'); return; }
        updateThread(req, { question: text });
        showStatus('Clarification question saved.', 'success');
      });

      var analyzeBtn = card.querySelector('.analyze-response');
      analyzeBtn.addEventListener('click', async function () {
        if (analyzeBtn.disabled) return;
        var responseInput = card.querySelector('.response-input');
        var responseText = responseInput.value.trim();
        var questionText = questionInput.value.trim();
        if (!questionText) { showStatus('Save or generate a clarification question first.', 'error'); return; }
        if (!responseText) { showStatus('Enter the client’s response first.', 'error'); return; }

        analyzeBtn.disabled = true;
        try {
          var project = dm.getProject();
          var liveReq = replyApi.getUnresolvedRequirements(project).find(function (item) { return item.id === req.id && item.sourceType === req.sourceType; });
          if (!liveReq) { showStatus('This requirement is no longer unresolved. Refresh the project.', 'error'); return; }
          var questionObj = { id: makeId(), sourceId: req.id, sourceType: req.sourceType, text: questionText, priority: req.priority };
          var result = await replyApi.analyzeClientReplyWithAI(questionObj, liveReq, responseText, project);
          var threads = getThreads(project);
          var thread = threads.find(function (t) { return t.requirementId === req.id && t.sourceType === req.sourceType; });
          if (!thread) {
            thread = { id: makeId(), requirementId: req.id, sourceType: req.sourceType, requirementLabel: req.label, question: questionText, responses: [], createdAt: new Date().toISOString() };
            threads.unshift(thread);
          }
          thread.question = questionText;
          thread.responses = Array.isArray(thread.responses) ? thread.responses : [];
          var latestSaved = thread.responses.length ? thread.responses[thread.responses.length - 1] : null;
          var isDuplicateSubmission = Boolean(
            latestSaved &&
            String(latestSaved.text || '').trim() === responseText &&
            Boolean(latestSaved.result && latestSaved.result.resolved) === Boolean(result.resolved)
          );
          if (!isDuplicateSubmission) {
            thread.responses.push({ id: makeId(), text: responseText, analyzedAt: new Date().toISOString(), result: result });
          }
          thread.status = result.resolved ? 'resolved' : 'open';
          thread.updatedAt = new Date().toISOString();
          project.clientReplyThreads = threads;

          if (result.resolved && result.quoteVerified && result.supportingQuote) {
            var sourceArray = liveReq.sourceType === 'missing' ? project.missing : project.unclear;
            project[liveReq.sourceType === 'missing' ? 'missing' : 'unclear'] = sourceArray.filter(function (item) { return item.id !== liveReq.id; });
            project.confirmed = Array.isArray(project.confirmed) ? project.confirmed : [];
            var alreadyConfirmed = project.confirmed.some(function (item) {
              return item.id === liveReq.id ||
                (item.sourceRequirementId && item.sourceRequirementId === liveReq.id) ||
                (item.quote && item.quote === result.supportingQuote && item.text === result.updatedText);
            });
            if (!alreadyConfirmed) {
              project.confirmed.push({
                id: liveReq.id,
                category: result.confirmedCategory || 'Deliverable',
                text: result.updatedText,
                quote: result.supportingQuote,
                manuallyEdited: true,
                clarificationSource: 'client-reply-loop',
                sourceRequirementType: liveReq.sourceType,
                sourceRequirementId: liveReq.id,
                clarificationQuestion: questionText,
                clarificationDate: new Date().toISOString()
              });
            }
            project.hasManualReviewEdits = true;
            project.reviewDirty = true;
            if (!project.briefSummaryEdited) project.briefSummary = dm.buildDefaultSummary(project);
          }

          var saved = saveProject(project);
          if (result.potentialNewScopeItems && result.potentialNewScopeItems.length && saved.approvedBaseline && saved.approvedBaseline.established && typeof dm.analyzeNewClientMessage === 'function') {
            var alreadyTrackedScopeMsg = Array.isArray(saved.followUpMessages) && saved.followUpMessages.some(function (m) {
              return m && String(m.text || '').trim() === responseText;
            });
            if (!alreadyTrackedScopeMsg) {
              try { saved = dm.analyzeNewClientMessage(responseText); currentProject = saved; } catch (scopeError) { /* Keep the reply history even if scope analysis is unavailable. */ }
            }
          }
          var message = result.resolved
            ? 'Response verified. The requirement is now Confirmed and linked to the client’s exact quote.'
            : (result.provisional
              ? 'Provisional response saved, but it remains ' + result.updatedStatus + ' until confirmed definitively.'
              : 'Response saved, but it does not resolve the requirement. Its ' + result.updatedStatus + ' status has been retained.');
          if (result.potentialNewScopeItems && result.potentialNewScopeItems.length) {
            message += ' A possible scope addition was also detected; review it separately before approval.';
          }
          showStatus(message, result.resolved ? 'success' : 'info');
          render();
        } finally {
          analyzeBtn.disabled = false;
        }
      });
    });
  }

  function renderCombinedMessage(project) {
    var unresolved = replyApi.getUnresolvedRequirements(project);
    var questions = unresolved.map(function (req) {
      var thread = findThread(project, req) || {};
      var generated = replyApi.generateQuestionForRequirement(req, project);
      return { text: thread.question || generated.text, priority: req.priority, replyStatus: 'open' };
    });
    messageEl.value = replyApi.generateCombinedMessage(questions, document.getElementById('message-format').value, project);
  }

  function renderHistory(project) {
    var threads = getThreads(project);
    var history = document.getElementById('reply-history');
    var entries = [];
    threads.forEach(function (thread) {
      (thread.responses || []).forEach(function (response) {
        entries.push({ thread: thread, response: response });
      });
    });
    entries.sort(function (a, b) { return String(b.response.analyzedAt || '').localeCompare(String(a.response.analyzedAt || '')); });
    if (!entries.length) {
      history.innerHTML = '<p class="text-body-sm text-on-surface-muted">No client replies recorded yet.</p>';
      return;
    }
    history.innerHTML = entries.map(function (entry) {
      var r = entry.response;
      var result = r.result || {};
      var statusPillText = result.resolved
        ? 'Confirmed'
        : ((result.provisional ? 'Provisional · ' : '') + escapeHtml(result.updatedStatus || 'Unresolved'));
      return '<article class="rounded-md border border-outline-variant p-md flex flex-col gap-xs"><div class="flex flex-wrap justify-between gap-sm"><h3 class="font-label text-label-lg text-on-surface">' + escapeHtml(entry.thread.requirementLabel || 'Requirement') + '</h3><span class="rounded-full px-3 py-1 text-label-sm ' + (result.resolved ? 'bg-confirmed-container text-on-confirmed-container' : 'bg-unclear-container text-on-unclear-container') + '">' + statusPillText + '</span></div><p class="text-label-sm text-on-surface-muted">Question: ' + escapeHtml(entry.thread.question || '') + '</p><p class="text-body-sm text-on-surface">' + escapeHtml(r.text) + '</p>' + (result.supportingQuote ? '<blockquote class="border-l-4 border-confirmed pl-md py-xs text-body-sm text-on-surface">Verified quote: “' + escapeHtml(result.supportingQuote) + '”</blockquote>' : '') + '<p class="text-body-sm text-on-surface-muted">' + escapeHtml(result.reason || '') + '</p><p class="text-label-sm text-on-surface-muted">' + escapeHtml(r.analyzedAt ? new Date(r.analyzedAt).toLocaleString() : '') + ' · ' + escapeHtml(r.analyzedBy || result.analyzedBy || 'Rules + Quote Verification') + '</p>' + ((result.potentialNewScopeItems || []).length ? '<p class="rounded-md bg-unclear-container text-on-unclear-container px-md py-sm text-body-sm">Potential additional scope detected. Review separately in Scope Change Detection before approving.</p>' : '') + '</article>';
    }).join('');
  }

  function render() {
    hideStatus();
    if (!currentProject || !currentProject.hasUserDraft) {
      renderCounts({ confirmed: [], unclear: [], missing: [] });
      listEl.innerHTML = '<div class="rounded-md border border-outline-variant p-lg"><p class="font-label text-label-lg text-on-surface">No analyzed project selected</p><p class="text-body-sm text-on-surface-muted mt-xs">Create or analyze a project first, then return here to clarify its unresolved requirements.</p><a href="../index.html" class="inline-flex mt-md px-md py-2 rounded-md bg-primary text-on-primary font-label text-label-md">Create a project</a></div>';
      messageEl.value = '';
      document.getElementById('reply-history').innerHTML = '<p class="text-body-sm text-on-surface-muted">No client replies recorded yet.</p>';
      document.getElementById('open-count').textContent = '0 open items';
      return;
    }
    renderCounts(currentProject);
    renderRequirements(currentProject);
    renderCombinedMessage(currentProject);
    renderHistory(currentProject);
  }

  document.getElementById('project-select').addEventListener('change', function (event) {
    var id = event.target.value;
    if (id === '__current__') {
      currentProject = dm.getProject();
      selectedProjectId = null;
      render();
    } else if (id) {
      loadProject(id);
    }
  });
  document.getElementById('message-format').addEventListener('change', function () { if (currentProject) renderCombinedMessage(dm.getProject()); });
  document.getElementById('refresh-message').addEventListener('click', function () { renderCombinedMessage(dm.getProject()); showStatus('Combined message refreshed from the current open questions.', 'success'); });
  document.getElementById('copy-message').addEventListener('click', async function () {
    var text = messageEl.value;
    if (!text.trim()) { showStatus('There is no message to copy yet.', 'error'); return; }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else { messageEl.select(); document.execCommand('copy'); }
      showStatus('Client clarification message copied.', 'success');
    } catch (e) { messageEl.select(); document.execCommand('copy'); showStatus('Message selected. Use Copy if your browser blocked clipboard access.', 'info'); }
  });

  if (dm && replyApi) populateProjects();
  else showStatus('Required ScopeShiel scripts could not be loaded. Check the script paths.', 'error');
})();
