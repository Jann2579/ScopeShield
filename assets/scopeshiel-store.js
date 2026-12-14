(function (global) {
  'use strict';

  var STATE_KEY = 'scopeShielProject';
  var LEGACY_KEY = 'scopeshiel_project_state_v1';
  var PROJECTS_KEY = 'scopeshiel_projects_v1';

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function readProjects() {
    var list = [];
    try {
      list = safeParse(localStorage.getItem(PROJECTS_KEY), []);
      if (!Array.isArray(list)) list = [];
    } catch (e) {
      list = [];
    }
    list.sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return list;
  }

  function writeProjects(list) {
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function readCurrentState() {
    try {
      if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.getProject === 'function') {
        var dmProj = global.ScopeShielDataManager.getProject();
        return dmProj && dmProj.hasUserDraft ? dmProj : null;
      }
      return safeParse(localStorage.getItem(STATE_KEY), null);
    } catch (e) {
      return null;
    }
  }

  function writeCurrentState(state) {
    try {
      if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.saveProject === 'function') {
        global.ScopeShielDataManager.saveProject(state, { force: true, skipStoreSync: true });
        return;
      }
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function deriveProjectName(state) {
    if (state.projectName && String(state.projectName).trim()) {
      return String(state.projectName).trim();
    }
    var first = (state.confirmed && state.confirmed[0] && state.confirmed[0].text)
      ? String(state.confirmed[0].text).trim()
      : '';
    if (first) {
      return first.length > 58 ? first.slice(0, 55) + '...' : first;
    }
    return state.projectType || 'Untitled project';
  }

  function extractRisks(state) {
    if (state && (state.riskRadarInitialized || (Array.isArray(state.riskRadar) && state.riskRadar.length > 0))) {
      return clone(state.riskRadar || []);
    }
    if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.computeRiskRadar === 'function') {
      return global.ScopeShielDataManager.computeRiskRadar(state);
    }
    var risks = [];
    (state.missing || []).forEach(function (m) {
      var level = m.priority === 'Blocker' ? 'High' : (m.priority === 'Nice-to-have' ? 'Low' : 'Medium');
      risks.push({
        id: 'risk_m_' + (m.id || m.topic),
        key: 'missing:' + (m.id || m.topic),
        level: level,
        status: 'Open',
        category: 'Missing requirement',
        title: m.topic || 'Missing requirement',
        reason: m.why || 'This information has not been provided.',
        sourceEvidence: 'Not specified in original request (' + (m.topic || 'Missing detail') + ')',
        mitigation: 'Confirm this detail with the client before finalizing the brief.',
        sourceType: 'missing'
      });
    });
    (state.unclear || []).forEach(function (u) {
      risks.push({
        id: 'risk_u_' + (u.id || u.quote),
        key: 'unclear:' + (u.id || u.quote),
        level: u.priority === 'Blocker' ? 'High' : (u.priority === 'Nice-to-have' ? 'Low' : 'Medium'),
        status: 'Open',
        category: 'Unclear requirement',
        title: u.quote || 'Unclear requirement',
        reason: u.explanation || 'This requirement needs clarification.',
        sourceEvidence: u.quote || '',
        mitigation: 'Send a clarification question and document the agreed scope.',
        sourceType: 'unclear'
      });
    });
    (state.conflicting || []).forEach(function (cf) {
      risks.push({
        id: 'risk_cf_' + (cf.id || cf.items),
        key: 'conflicting:' + (cf.id || cf.items),
        level: 'High',
        status: 'Open',
        category: 'Conflicting requirements',
        title: cf.items || cf.title || 'Conflicting requirement',
        reason: cf.explanation || 'Conflicting requirements detected in client request.',
        sourceEvidence: cf.quote || cf.items || '',
        mitigation: 'Clarify both expectations with the client and agree on a single scope baseline.',
        sourceType: 'conflicting'
      });
    });
    return risks;
  }

  function detectScopeChanges(existing, nextState, source) {
    var alerts = existing && Array.isArray(existing.scopeChanges)
      ? clone(existing.scopeChanges)
      : [];

    if (!existing) {
      return [];
    }

    var now = Date.now();
    var baseConfirmed = (nextState.approvedBaseline && nextState.approvedBaseline.established && Array.isArray(nextState.approvedBaseline.confirmed))
      ? nextState.approvedBaseline.confirmed
      : (Array.isArray(existing.baselineConfirmed) ? existing.baselineConfirmed : []);
    var currConfirmed = Array.isArray(nextState.confirmed) ? nextState.confirmed : [];
    var baseIds = baseConfirmed.map(function (c) { return String(c.id || ''); });
    var currIds = currConfirmed.map(function (c) { return String(c.id || ''); });

    var addedItems = [];
    var removedItems = [];

    if (source === 'analyze') {
      var baseTexts = baseConfirmed.map(function (c) { return String(c.text || '').trim(); });
      var currTexts = currConfirmed.map(function (c) { return String(c.text || '').trim(); });
      addedItems = currTexts.filter(function (t) { return t && baseTexts.indexOf(t) === -1; });
      removedItems = baseTexts.filter(function (t) { return t && currTexts.indexOf(t) === -1; });
    } else {
      addedItems = currConfirmed.filter(function (c) { return c.id && baseIds.indexOf(String(c.id)) === -1; });
      removedItems = baseConfirmed.filter(function (b) { return b.id && currIds.indexOf(String(b.id)) === -1; });
    }

    function upsertAlert(id, type, message) {
      var found = false;
      alerts = alerts.map(function (a) {
        if (a.id === id) {
          found = true;
          return { id: id, type: type, message: message, detectedAt: now };
        }
        return a;
      });
      if (!found) {
        alerts.unshift({ id: id, type: type, message: message, detectedAt: now });
      }
    }

    function removeAlert(id) {
      alerts = alerts.filter(function (a) { return a.id !== id; });
    }

    if (source === 'analyze' && existing.baselineText && nextState.originalText !== existing.baselineText) {
      upsertAlert(
        'sc_reanalyze',
        'reanalyzed',
        'Client request was updated and re-analyzed after initial intake.'
      );
    }

    if (addedItems.length > 0 || removedItems.length > 0) {
      var parts = [];
      if (addedItems.length > 0) parts.push('+' + addedItems.length + ' added');
      if (removedItems.length > 0) parts.push(removedItems.length + ' removed');
      upsertAlert(
        'sc_scope_diff',
        'modified',
        'Confirmed scope changed from initial analysis (' + parts.join(', ') + ').'
      );
      if (nextState.briefBuilt && nextState.reviewDirty) {
        upsertAlert(
          'sc_review_dirty',
          'review-dirty',
          'Scope items changed after the draft brief was built. Rebuild brief to sync.'
        );
      }
    } else if (source === 'review' || source === 'analyze') {
      removeAlert('sc_scope_diff');
      if (!nextState.reviewDirty) {
        removeAlert('sc_review_dirty');
      }
    }

    if (!nextState.reviewDirty) {
      removeAlert('sc_review_dirty');
    }

    // Intelligent Scope Change Detection alerts from follow-up client messages
    var followUps = Array.isArray(nextState.followUpMessages) ? nextState.followUpMessages : [];
    var pendingChanges = [];
    followUps.forEach(function (msg) {
      (msg.items || []).forEach(function (item) {
        if ((item.decision || 'pending') === 'pending' &&
            (item.classification === 'Outside Scope' || item.classification === 'Modified Scope' || item.classification === 'Unclear')) {
          pendingChanges.push(item);
        }
      });
    });

    if (pendingChanges.length > 0) {
      var outCnt = pendingChanges.filter(function (x) { return x.classification === 'Outside Scope'; }).length;
      var modCnt = pendingChanges.filter(function (x) { return x.classification === 'Modified Scope'; }).length;
      var uncCnt = pendingChanges.filter(function (x) { return x.classification === 'Unclear'; }).length;
      var summaryParts = [];
      if (outCnt) summaryParts.push(outCnt + ' outside scope');
      if (modCnt) summaryParts.push(modCnt + ' modified');
      if (uncCnt) summaryParts.push(uncCnt + ' unclear');
      upsertAlert(
        'sc_followup_pending',
        'scope-change',
        'New client message has ' + pendingChanges.length + ' pending scope ' +
          (pendingChanges.length === 1 ? 'item' : 'items') +
          ' (' + summaryParts.join(', ') + ') awaiting your decision.'
      );
    } else {
      removeAlert('sc_followup_pending');
    }

    return alerts;
  }

  function computePendingDecisions(project) {
    if (!project || project.status === 'completed') return 0;
    var st = project.state || {};
    if (Array.isArray(st.questions) && st.questions.length > 0) {
      return st.questions.length;
    }
    var unclearCount = Array.isArray(st.unclear) ? st.unclear.length : 0;
    var missingCount = Array.isArray(st.missing) ? st.missing.length : 0;
    return unclearCount + missingCount;
  }

  function computeStageLabel(project) {
    if (!project) return 'In review';
    if (project.status === 'completed') return 'Completed';
    var st = project.state || {};
    if (Array.isArray(st.checklist) && st.checklist.length > 0 && st.checklist.every(function (c) { return !!c.done; })) {
      return 'Checklist done';
    }
    if (Array.isArray(st.questions) && st.questions.length > 0) {
      return 'Questions ready';
    }
    if (st.briefBuilt || (Array.isArray(st.dodItems) && st.dodItems.length > 0)) {
      return 'Draft brief';
    }
    return 'In review';
  }

  function upsertFromState(state, options) {
    if (!state || !state.originalText || !String(state.originalText).trim()) {
      return null;
    }
    var opts = options || {};
    var source = opts.source || 'sync';
    var projects = readProjects();
    var now = Date.now();

    var existingIdx = -1;
    if (state.projectId) {
      for (var i = 0; i < projects.length; i++) {
        if (projects[i].id === state.projectId) {
          existingIdx = i;
          break;
        }
      }
    }

    var existing = existingIdx >= 0 ? projects[existingIdx] : null;
    var projectId = state.projectId || ('proj_' + now + '_' + Math.random().toString(36).slice(2, 6));
    state.projectId = projectId;

    var snapshotState = clone(state);
    var risks = extractRisks(snapshotState);
    var scopeChanges = detectScopeChanges(existing, snapshotState, source);

    var record = {
      id: projectId,
      name: deriveProjectName(snapshotState),
      projectType: snapshotState.projectType || 'Freelance project',
      status: snapshotState.status || (existing && existing.status) || 'active',
      createdAt: (existing && existing.createdAt) || snapshotState.createdAt || now,
      updatedAt: now,
      baselineText: (snapshotState.approvedBaseline && snapshotState.approvedBaseline.established && snapshotState.approvedBaseline.originalText)
        ? snapshotState.approvedBaseline.originalText
        : ((existing && existing.baselineText) || snapshotState.originalText),
      baselineConfirmed: (snapshotState.approvedBaseline && snapshotState.approvedBaseline.established && Array.isArray(snapshotState.approvedBaseline.confirmed))
        ? clone(snapshotState.approvedBaseline.confirmed)
        : ((existing && existing.baselineConfirmed) || clone(snapshotState.confirmed || [])),
      baselineEstablished: Boolean(snapshotState.approvedBaseline && snapshotState.approvedBaseline.established),
      scopeChangeHistoryCount: Array.isArray(snapshotState.scopeChangeHistory) ? snapshotState.scopeChangeHistory.length : 0,
      risks: risks,
      scopeChanges: scopeChanges,
      state: snapshotState
    };

    snapshotState.createdAt = record.createdAt;
    snapshotState.status = record.status;
    snapshotState.hasUserDraft = true;
    if (!opts.skipActiveWrite) {
      writeCurrentState(snapshotState);
    }

    if (existingIdx >= 0) {
      projects[existingIdx] = record;
    } else {
      projects.unshift(record);
    }

    projects.sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    writeProjects(projects);
    return record;
  }

  function syncActiveStateIfReal() {
    var current = readCurrentState();
    if (!current || !current.originalText || current.isDefaultFallback || current.hasUserDraft === false) {
      return readProjects();
    }
    upsertFromState(current, { source: 'sync', skipActiveWrite: true });
    return readProjects();
  }

  function startNewProject() {
    try {
      if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.resetProject === 'function') {
        global.ScopeShielDataManager.resetProject();
        return;
      }
      localStorage.removeItem(STATE_KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) {}
  }

  function openProject(projectId) {
    var projects = readProjects();
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === projectId && projects[i].state) {
        var st = clone(projects[i].state);
        st.projectId = projects[i].id;
        st.createdAt = projects[i].createdAt || st.createdAt;
        st.status = projects[i].status || 'active';
        st.hasUserDraft = true;
        writeCurrentState(st);
        return projects[i];
      }
    }
    return null;
  }

  function toggleProjectStatus(projectId) {
    var projects = readProjects();
    var updated = null;
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === projectId) {
        var nextStatus = projects[i].status === 'completed' ? 'active' : 'completed';
        projects[i].status = nextStatus;
        projects[i].updatedAt = Date.now();
        if (projects[i].state) {
          projects[i].state.status = nextStatus;
        }
        updated = projects[i];
        break;
      }
    }
    if (updated) {
      writeProjects(projects);
      var curr = readCurrentState();
      if (curr && curr.projectId === projectId) {
        curr.status = updated.status;
        writeCurrentState(curr);
      }
    }
    return updated;
  }

  function dismissScopeChange(projectId, alertId) {
    var projects = readProjects();
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === projectId) {
        projects[i].scopeChanges = (projects[i].scopeChanges || []).filter(function (a) {
          return a.id !== alertId;
        });
        writeProjects(projects);
        return true;
      }
    }
    return false;
  }

  function deleteProject(projectId) {
    var projects = readProjects().filter(function (p) { return p.id !== projectId; });
    writeProjects(projects);
    var curr = readCurrentState();
    if (curr && curr.projectId === projectId) {
      startNewProject();
    }
    return projects;
  }

  function toggleDodItem(projectId, dodId) {
    var projects = readProjects();
    var updated = null;
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === projectId && projects[i].state && Array.isArray(projects[i].state.dodItems)) {
        projects[i].state.dodItems.forEach(function (item) {
          if (item.id === dodId) {
            item.done = !item.done;
          }
        });
        projects[i].updatedAt = Date.now();
        updated = projects[i];
        break;
      }
    }
    if (updated) {
      writeProjects(projects);
      var curr = readCurrentState();
      if (curr && curr.projectId === projectId) {
        if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.updateDefinitionOfDone === 'function') {
          var targetItem = (updated.state.dodItems || []).filter(function (d) { return d.id === dodId; })[0];
          if (targetItem) {
            global.ScopeShielDataManager.updateDefinitionOfDone(dodId, { done: !!targetItem.done });
          }
        } else {
          curr.dodItems = clone(updated.state.dodItems);
          writeCurrentState(curr);
        }
      }
    }
    return updated;
  }

  function updateRiskItem(projectId, riskId, updates) {
    var projects = readProjects();
    var updated = null;
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === projectId && projects[i].state) {
        var st = projects[i].state;
        if (!Array.isArray(st.riskRadar)) {
          st.riskRadar = extractRisks(st);
          st.riskRadarInitialized = true;
        }
        st.riskRadar.forEach(function (item) {
          if (item.id === riskId) {
            if (typeof updates.status === 'string') item.status = updates.status;
            if (typeof updates.level === 'string') {
              item.level = updates.level;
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
          }
        });
        projects[i].risks = clone(st.riskRadar);
        projects[i].updatedAt = Date.now();
        updated = projects[i];
        break;
      }
    }
    if (updated) {
      writeProjects(projects);
      var curr = readCurrentState();
      if (curr && curr.projectId === projectId) {
        if (global.ScopeShielDataManager && typeof global.ScopeShielDataManager.updateRiskItem === 'function') {
          global.ScopeShielDataManager.updateRiskItem(riskId, updates);
        } else {
          curr.riskRadar = clone(updated.state.riskRadar);
          writeCurrentState(curr);
        }
      }
    }
    return updated;
  }

  function getDashboardMetrics() {
    var projects = syncActiveStateIfReal();
    var totalProjects = projects.length;
    var activeProjects = 0;
    var completedProjects = 0;
    var pendingClientDecisions = 0;

    var confirmedTotal = 0;
    var unclearTotal = 0;
    var missingTotal = 0;

    var riskAlerts = [];
    var scopeChangeAlerts = [];
    var dodTotal = 0;
    var dodCompleted = 0;

    projects.forEach(function (p) {
      var st = p.state || {};
      var isCompleted = p.status === 'completed';
      if (isCompleted) {
        completedProjects++;
      } else {
        activeProjects++;
        pendingClientDecisions += computePendingDecisions(p);
      }

      var cCount = Array.isArray(st.confirmed) ? st.confirmed.length : 0;
      var uCount = Array.isArray(st.unclear) ? st.unclear.length : 0;
      var mCount = Array.isArray(st.missing) ? st.missing.length : 0;
      confirmedTotal += cCount;
      unclearTotal += uCount;
      missingTotal += mCount;

      var dodItems = Array.isArray(st.dodItems) ? st.dodItems : [];
      if (!isCompleted) {
        dodTotal += dodItems.length;
        dodCompleted += dodItems.filter(function (d) { return !!d.done; }).length;
      }

      if (!isCompleted) {
        var risks = extractRisks(st);
        p.risks = risks;
        risks.forEach(function (r) {
          riskAlerts.push({
            id: r.id,
            key: r.key,
            projectId: p.id,
            projectName: p.name,
            level: r.level || 'Medium',
            status: r.status || 'Open',
            category: r.category || 'Scope ambiguity',
            title: r.title,
            reason: r.reason,
            sourceEvidence: r.sourceEvidence || '',
            mitigation: r.mitigation || 'Review and confirm this detail with the client before starting.'
          });
        });

        var scList = Array.isArray(p.scopeChanges) ? p.scopeChanges : [];
        scList.forEach(function (sc) {
          scopeChangeAlerts.push({
            projectId: p.id,
            projectName: p.name,
            id: sc.id,
            type: sc.type,
            message: sc.message,
            detectedAt: sc.detectedAt
          });
        });
      }
    });

    var statusOrder = { Open: 0, Monitoring: 1, Resolved: 2 };
    var riskOrder = { High: 0, Medium: 1, Low: 2 };
    riskAlerts.sort(function (a, b) {
      var sDiff = (statusOrder[a.status] !== undefined ? statusOrder[a.status] : 0) -
                  (statusOrder[b.status] !== undefined ? statusOrder[b.status] : 0);
      if (sDiff !== 0) return sDiff;
      return (riskOrder[a.level] !== undefined ? riskOrder[a.level] : 1) -
             (riskOrder[b.level] !== undefined ? riskOrder[b.level] : 1);
    });

    var reqTotal = confirmedTotal + unclearTotal + missingTotal;
    var clarityPercent = reqTotal > 0 ? Math.round((confirmedTotal / reqTotal) * 100) : 0;

    return {
      totalProjects: totalProjects,
      activeProjects: activeProjects,
      completedProjects: completedProjects,
      pendingClientDecisions: pendingClientDecisions,
      clarity: {
        confirmed: confirmedTotal,
        unclear: unclearTotal,
        missing: missingTotal,
        total: reqTotal,
        percent: clarityPercent
      },
      dodSummary: {
        total: dodTotal,
        completed: dodCompleted
      },
      riskAlerts: riskAlerts,
      scopeChangeAlerts: scopeChangeAlerts,
      recentProjects: projects
    };
  }

  global.ScopeShieldStore = {
    STATE_KEY: STATE_KEY,
    PROJECTS_KEY: PROJECTS_KEY,
    readProjects: readProjects,
    readCurrentState: readCurrentState,
    upsertFromState: upsertFromState,
    startNewProject: startNewProject,
    openProject: openProject,
    toggleProjectStatus: toggleProjectStatus,
    toggleDodItem: toggleDodItem,
    updateRiskItem: updateRiskItem,
    dismissScopeChange: dismissScopeChange,
    deleteProject: deleteProject,
    computePendingDecisions: computePendingDecisions,
    computeStageLabel: computeStageLabel,
    getDashboardMetrics: getDashboardMetrics
  };
})(window);
