/* Standin replay viewer. Plain JavaScript, no framework, no network. */
(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('standin-data').textContent);
  var report = data.report;
  var runs = data.runs;
  var runById = {};
  runs.forEach(function (r) {
    runById[r.runId] = r;
  });
  var PERSONA_SIGNALS = ['expectation_mismatch', 'unknown_term', 'gave_up'];
  var SEVERITIES = ['blocker', 'major', 'minor'];
  var state = { view: 'findings', runId: runs[0] ? runs[0].runId : null, step: 1 };

  // ---------- tiny DOM helpers (text only, never innerHTML with data) ----------
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') e.textContent = attrs[k];
        else if (k === 'class') e.className = attrs[k];
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
        else e.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function pct(x) {
    return Math.round(x * 100) + '%';
  }
  function shotSrc(run, rel) {
    var key = run.dir + '/' + rel;
    return (data.shots && data.shots[key]) || key;
  }

  // ---------- routing: #run=<id>&step=<n> or #findings ----------
  function readHash() {
    var h = location.hash.slice(1);
    if (!h || h === 'findings') {
      state.view = 'findings';
      return;
    }
    var p = new URLSearchParams(h);
    if (p.get('run') && runById[p.get('run')]) {
      state.view = 'replay';
      state.runId = p.get('run');
      state.step = parseInt(p.get('step') || '1', 10) || 1;
    }
  }
  function go(view, runId, step) {
    var h =
      view === 'findings' ? '#findings' : '#run=' + encodeURIComponent(runId) + '&step=' + step;
    if (location.hash !== h) location.hash = h;
    else render();
  }

  // ---------- findings ----------
  function renderFindings(root) {
    var comp = el('div', { class: 'completion' });
    Object.keys(report.completion).forEach(function (p) {
      var c = report.completion[p];
      comp.appendChild(
        el('div', {}, [
          el('strong', { text: p }),
          ' ' + c.done + '/' + c.total + ' completed the task',
        ]),
      );
    });
    root.appendChild(comp);
    if (!report.findings.length) {
      root.appendChild(
        el('p', {
          class: 'muted',
          text: 'No findings in these simulated runs. That is not proof the app is easy to use.',
        }),
      );
    }
    SEVERITIES.forEach(function (sev) {
      var fs = report.findings.filter(function (f) {
        return f.severity === sev;
      });
      if (!fs.length) return;
      root.appendChild(
        el('h2', { text: sev[0].toUpperCase() + sev.slice(1) + ' (' + fs.length + ')' }),
      );
      fs.forEach(function (f) {
        root.appendChild(renderFinding(f));
      });
    });
  }

  function renderFinding(f) {
    var w = f.writeUp;
    var occ = el('div', { class: 'occ' });
    f.occurrences.forEach(function (o) {
      occ.appendChild(
        el('a', {
          href: '#run=' + encodeURIComponent(o.runId) + '&step=' + o.step,
          title: o.quote || '',
          text: o.persona + ' · ' + shortRun(o.runId) + ' · step ' + o.step,
        }),
      );
    });
    return el('article', { class: 'finding', id: f.id }, [
      el('span', { class: 'pill sev-' + f.severity, text: f.severity }),
      el('h3', { text: w ? w.title : f.summary }),
      w ? el('p', { text: w.description }) : null,
      w ? el('p', {}, [el('strong', { text: 'Suggested fix: ' }), w.suggestedFix]) : null,
      el('div', { class: 'meta' }, [
        el('span', {
          text:
            'Confidence ' +
            f.confidence.runsAffected +
            '/' +
            f.confidence.totalRuns +
            ' runs (' +
            pct(f.confidence.share) +
            ')',
        }),
        el('span', { text: 'Personas: ' + f.personas.join(', ') }),
        el('span', { text: 'Page: ' + f.page }),
        el('span', { text: 'Signals: ' + f.signalTypes.join(', ') }),
        f.agreement ? el('span', { text: 'Harness and persona agree' }) : null,
        f.endedRun ? el('span', { text: 'Ended runs' }) : null,
      ]),
      occ,
    ]);
  }

  function shortRun(id) {
    var m = /^\d{8}-\d{6}-(.+)$/.exec(id);
    return m ? m[1] : id;
  }

  // ---------- replay ----------
  function renderReplay(root) {
    var run = runById[state.runId];
    if (!run) {
      root.appendChild(el('p', { text: 'No runs in this session.' }));
      return;
    }
    var steps = run.steps;
    if (state.step < 1) state.step = 1;
    if (state.step > steps.length) state.step = steps.length;
    var s = steps[state.step - 1];

    var picker = el(
      'select',
      {
        'aria-label': 'Run',
        onchange: function (e) {
          go('replay', e.target.value, 1);
        },
      },
      runs.map(function (r) {
        var o = el('option', {
          value: r.runId,
          text: r.persona + ' · ' + shortRun(r.runId) + ' · ' + r.outcome,
        });
        if (r.runId === run.runId) o.selected = true;
        return o;
      }),
    );

    var list = el('ol', { class: 'timeline', 'aria-label': 'Steps' });
    steps.forEach(function (st) {
      var sigs = run.signals.filter(function (g) {
        return g.step === st.step;
      });
      var dots = sigs.map(function (g) {
        var kind = g.agreement
          ? 'agree'
          : PERSONA_SIGNALS.indexOf(g.type) >= 0
            ? 'persona'
            : 'harness';
        return el('span', { class: 'dot ' + kind, title: g.type });
      });
      var b = el(
        'button',
        {
          onclick: function () {
            go('replay', run.runId, st.step);
          },
        },
        [st.step + '. ' + describeAction(st.output.action)].concat(dots),
      );
      if (st.step === state.step) b.setAttribute('aria-current', 'step');
      list.appendChild(el('li', {}, [b]));
    });

    var left = el('div', { class: 'panel' }, [
      picker,
      el('p', { class: 'muted', text: run.outcome + ': ' + run.reason }),
      list,
    ]);

    var centre = el('div', {}, s ? [renderShot(run, s), renderCloseup(run, s)] : []);
    var right = el('div', { class: 'panel details' }, s ? renderDetails(run, s) : []);
    root.appendChild(el('div', { class: 'replay' }, [left, centre, right]));
    var cur = list.querySelector('[aria-current]');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }

  function renderShot(run, s) {
    var vp = s.measurements.viewport;
    var wrap = el('div', { class: 'shot' }, [
      el('img', { src: shotSrc(run, s.screenshot), alt: 'Screen at step ' + s.step }),
    ]);
    var a = s.output.action;
    var scale = s.screenshotScale || 1;
    if (a.type === 'click') {
      var m = el('div', { class: 'click', title: 'click' });
      m.style.left = pct(a.x / scale / vp.width);
      m.style.top = pct(a.y / scale / vp.height);
      wrap.appendChild(m);
    } else if (a.type === 'read_closely') {
      var r = el('div', { class: 'region' });
      r.style.left = pct(a.region.x / scale / vp.width);
      r.style.top = pct(a.region.y / scale / vp.height);
      r.style.width = pct(a.region.width / scale / vp.width);
      r.style.height = pct(a.region.height / scale / vp.height);
      wrap.appendChild(r);
    }
    return wrap;
  }

  function renderCloseup(run, s) {
    if (!s.closeReadShot) return null;
    return el('div', { class: 'closeup' }, [
      el('div', { class: 'muted', text: 'Close-up the persona read on the next step' }),
      el('img', { src: shotSrc(run, s.closeReadShot), alt: 'Close-up at step ' + s.step }),
    ]);
  }

  function renderDetails(run, s) {
    var o = s.output;
    var m = s.measurements;
    var met = o.expectation_met;
    var budget = run.patienceBudget || 1;
    var left = Math.max(0, s.patienceRemaining);
    var bar = el('div', { class: 'bar' }, [el('span')]);
    bar.firstChild.style.width = pct(Math.min(1, left / budget));
    var sigs = run.signals.filter(function (g) {
      return g.step === s.step;
    });
    var change = m.change ? m.change.kind : '—';
    var elInfo = m.element
      ? m.element.tag +
        ' "' +
        m.element.text +
        '" ' +
        m.element.width +
        '×' +
        m.element.height +
        ' px'
      : '—';
    return [
      el('h3', { text: 'Step ' + s.step + ' of ' + run.steps.length }),
      el('dl', {}, [
        el('dt', { text: 'Sees' }),
        el('dd', { text: o.sees }),
        el('dt', { text: 'Last expectation' }),
        el('dd', {}, [
          el('span', {
            class: met === 'no' ? 'met-no' : met === 'yes' ? 'met-yes' : '',
            text: met === 'first_step' ? 'first step' : met,
          }),
        ]),
        el('dt', { text: 'Thought' }),
        el('dd', { text: o.thought }),
        el('dt', { text: 'Action' }),
        el('dd', { text: describeAction(o.action) }),
        el('dt', { text: 'Expects' }),
        el('dd', { text: o.expectation }),
        o.unknown_terms.length ? el('dt', { text: 'Unknown terms' }) : null,
        o.unknown_terms.length ? el('dd', { text: o.unknown_terms.join(', ') }) : null,
        el('dt', { text: 'Notes' }),
        el('dd', { text: o.notes || '—' }),
        el('dt', { text: 'Patience' }),
        el('dd', {}, [
          s.patienceLevel.replace(/_/g, ' ') +
            ' (' +
            left.toFixed(0) +
            ' s left, step cost ' +
            s.personaSeconds.toFixed(1) +
            ' s)',
          bar,
        ]),
        el('dt', { text: 'Page' }),
        el('dd', { text: m.url }),
        el('dt', { text: 'What changed' }),
        el('dd', {
          text:
            change +
            (m.change ? ' (settled in ' + (m.change.settleMs / 1000).toFixed(1) + ' s)' : ''),
        }),
        el('dt', { text: 'Element' }),
        el('dd', { text: elInfo }),
        m.consoleErrors.length ? el('dt', { text: 'Console' }) : null,
        m.consoleErrors.length ? el('dd', { text: m.consoleErrors.join('\n') }) : null,
        m.failedRequests.length ? el('dt', { text: 'Failed' }) : null,
        m.failedRequests.length
          ? el('dd', {
              text: m.failedRequests
                .map(function (f) {
                  return f.method + ' ' + f.url + ' ' + (f.status || f.error);
                })
                .join('\n'),
            })
          : null,
        el('dt', { text: 'Model' }),
        el('dd', {
          text:
            (s.modelMs / 1000).toFixed(1) +
            ' s, $' +
            s.usage.costUsd.toFixed(4) +
            ' (not charged to patience)',
        }),
      ]),
      sigs.length
        ? el('div', { class: 'signals' }, [
            el('strong', { text: 'Signals at this step' }),
            el(
              'ul',
              {},
              sigs.map(function (g) {
                return el('li', {
                  text: g.type + ': ' + g.evidence + (g.agreement ? ' (agrees)' : ''),
                });
              }),
            ),
          ])
        : null,
      el('p', { class: 'muted' }, [
        el('kbd', { text: '←' }),
        ' ',
        el('kbd', { text: '→' }),
        ' move between steps',
      ]),
    ];
  }

  function describeAction(a) {
    switch (a.type) {
      case 'click':
        return 'click “' + a.target + '”';
      case 'type':
        return 'type “' + a.text + '”' + (a.submit ? ' + Enter' : '');
      case 'scroll':
        return 'scroll ' + a.direction;
      case 'wait':
        return 'wait ' + a.seconds + ' s';
      case 'read_closely':
        return 'read closely';
      case 'give_up':
        return 'give up: ' + a.reason;
      case 'done':
        return 'done: ' + a.summary;
      default:
        return a.type;
    }
  }

  // ---------- shell ----------
  function render() {
    readHash();
    var tabs = document.getElementById('tabs');
    tabs.querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.view === state.view));
    });
    var root = document.getElementById('root');
    clear(root);
    if (state.view === 'findings') renderFindings(root);
    else renderReplay(root);
  }

  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view === 'findings') go('findings');
    else go('replay', state.runId, state.step);
  });
  document.addEventListener('keydown', function (e) {
    if (state.view !== 'replay' || e.target.tagName === 'SELECT') return;
    var run = runById[state.runId];
    if (!run) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      go('replay', run.runId, Math.min(run.steps.length, state.step + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      go('replay', run.runId, Math.max(1, state.step - 1));
    }
  });
  window.addEventListener('hashchange', render);
  render();
})();
