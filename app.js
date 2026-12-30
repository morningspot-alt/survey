/* 조건의존적 인지 지표 파일럿 — 온라인 조사 페이지 (jsPsych 8) */
const CONFIG = {
  ENDPOINT: 'https://script.google.com/macros/s/AKfycby9anHHlfa8glSMIOsFfgaVCuGJb95RUTjp0seg1X_IoPT2DoaDP2tqYLOe-Pn4CBDY/exec',  // 응답 저장 주소(Google Apps Script 웹앱 URL)
  REDIRECT_COMPLETE: '',   // 업체가 주는 완료 주소
  REDIRECT_SCREENOUT: '',  // 업체가 주는 스크린아웃(동의 거부 등) 주소
  VERSION: '1.0'
};

const params = new URLSearchParams(location.search);
const TEST = params.get('test') === '1';
const PID = params.get('uid') || params.get('UID') || params.get('pid') || params.get('PID') || params.get('id') || 'NO_UID';

/* ---------- 새로고침 차단: 이미 시작한 세션은 다시 시작할 수 없음 ---------- */
let alreadyStarted = false;
try { alreadyStarted = sessionStorage.getItem('cs_started') === '1'; } catch (e) {}
if (alreadyStarted && !TEST) {
  document.body.innerHTML = '<div style="max-width:720px;margin:40px auto;padding:0 16px;font-size:17px;line-height:1.7">이미 시작된 조사입니다. 새로고침이나 다시 접속하신 경우에는 처음부터 다시 진행할 수 없습니다. 안내가 필요하시면 설명문에 적힌 연구책임자의 이메일로 문의해 주세요.</div>';
  throw new Error('already started');
}
try { sessionStorage.setItem('cs_started', '1'); } catch (e) {}

/* ---------- 뒤로 가기/이탈 차단, 화면 이탈 감지 ---------- */
history.pushState(null, '', location.href);
window.addEventListener('popstate', () => history.pushState(null, '', location.href));
let finished = false;
window.addEventListener('beforeunload', (e) => { if (!finished) { e.preventDefault(); e.returnValue = ''; } });
const leaves = [];
let leaveCount = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leaveCount++; leaves.push({ t: Math.round(performance.now()), n: leaveCount }); }
});

/* ---------- 유틸 ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const RESULT = { meta: { pid: PID, version: CONFIG.VERSION, started_iso: new Date().toISOString(), ua: navigator.userAgent, screen: [screen.width, screen.height], test: TEST }, stopping: [], phg: {}, comp: [] };
window.RESULT = RESULT;

async function send(payload) {
  if (!CONFIG.ENDPOINT) { console.log('SEND (no endpoint):', JSON.stringify(payload).slice(0, 200)); return; }
  const body = JSON.stringify(payload);
  try {
    await Promise.race([
      fetch(CONFIG.ENDPOINT, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))
    ]);
  } catch (e) { try { navigator.sendBeacon(CONFIG.ENDPOINT, body); } catch (e2) {} }
}

const jsPsych = initJsPsych();

/* 공통 화면 만들기: 버튼은 화면이 열린 뒤 250ms 동안 눌러도 무시 */
function screenTrial(o) {
  let leavesAtStart = 0;
  return {
    type: jsPsychHtmlButtonResponse,
    stimulus: o.html,
    choices: o.choices,
    button_html: (choice) => `<button class="jspsych-btn">${choice}</button>`,
    data: { label: o.label },
    on_load: () => {
      leavesAtStart = leaveCount;
      const btns = Array.from(document.querySelectorAll('.jspsych-btn'));
      let ready = false;
      const apply = () => btns.forEach((b) => { b.disabled = !ready || (o.gate ? !o.gate() : false); });
      btns.forEach((b) => { b.style.pointerEvents = 'none'; });
      setTimeout(() => { ready = true; btns.forEach((b) => { b.style.pointerEvents = ''; }); apply(); }, 250);
      apply();
      if (o.bind) o.bind(apply);
    },
    on_finish: (d) => {
      d.leaves_in_screen = leaveCount - leavesAtStart;
      if (o.done) o.done(d);
    }
  };
}

/* ---------- 1. 설명 및 동의 ---------- */
let consentChoice = null;
const consentHtml = () => {
  const body = CONTENT.consent.map((c) => c.h ? `<h3>${esc(c.t)}</h3>` : `<p class="${c.ind ? 'ind' : ''}">${esc(c.t)}</p>`).join('');
  const st = CONTENT.statements.map((s) => `<p class="ind">${esc(s)}</p>`).join('');
  return `<h3 style="margin-top:0">연구대상자용 설명문 및 동의서</h3><div class="scroll">${body}</div><h3>동의서</h3>${st}<p class="q">위 내용을 모두 읽고 이해하였으며, 연구 참여에 동의하십니까?</p>`;
};
const tConsent = screenTrial({
  label: 'consent', html: consentHtml(), choices: ['동의합니다', '동의하지 않습니다'],
  done: (d) => { consentChoice = d.response === 0 ? 'yes' : 'no'; RESULT.consent = { choice: consentChoice, rt: Math.round(d.rt), iso: new Date().toISOString() }; }
});

/* ---------- 2. 참가자 정보 ---------- */
const infoState = {};
const infoHtml = '<h3 style="margin-top:0">참가자 정보</h3><p>아래 4개 문항에 모두 응답해 주세요.</p>' +
  CONTENT.info.map(([k, q, opts]) => `<p class="q">${esc(q)}</p>` + opts.map((o) => `<label class="opt"><input type="radio" name="${k}" value="${esc(o)}">${esc(o)}</label>`).join('')).join('');
const tInfo = screenTrial({
  label: 'info', html: infoHtml, choices: ['다음'],
  gate: () => CONTENT.info.every(([k]) => infoState[k]),
  bind: (apply) => { document.querySelectorAll('input[type=radio]').forEach((r) => r.addEventListener('change', () => { infoState[r.name] = r.value; apply(); })); },
  done: (d) => { RESULT.info = Object.assign({}, infoState); RESULT.info_rt = Math.round(d.rt); }
});

/* ---------- 3. 과제 안내 ---------- */
const tGuide = screenTrial({ label: 'guide', html: '<div class="box">' + CONTENT.guide.map((g) => `<p>${esc(g)}</p>`).join('') + '</div>', choices: ['시작하기'], done: (d) => { RESULT.guide_rt = Math.round(d.rt); } });

/* ---------- 4. 과제 1: 멈춤 ---------- */
function stoppingOrder() {
  const ins = shuffle(CONTENT.stopIns.map((t, i) => ({ t, type: 'insufficient', id: [1, 3, 5][i] })));
  const suf = shuffle(CONTENT.stopSuf.map((t, i) => ({ t, type: 'sufficient', id: [2, 4, 6][i] })));
  const startIns = Math.random() < 0.5;
  const out = [];
  for (let i = 0; i < 3; i++) { out.push(startIns ? ins[i] : suf[i]); out.push(startIns ? suf[i] : ins[i]); }
  return out;
}
const stopTrials = stoppingOrder().map((it, k) => screenTrial({
  label: 'stop_' + (k + 1), html: `<div class="box"><p>${esc(it.t)}</p></div>`, choices: ['맞다', '틀리다'],
  done: (d) => { RESULT.stopping.push({ pos: k + 1, item: it.id, type: it.type, answer: d.response === 0 ? '맞다' : '틀리다', rt: Math.round(d.rt), leaves: d.leaves_in_screen }); }
}));

/* ---------- 5. 과제 2: 병렬가설 ---------- */
const phgState = { t1: '', t2: '' };
const phgBase = `<div class="box"><p>${esc(CONTENT.phgText)}</p></div>`;
const phgWrite = (n, extra, key) => screenTrial({
  label: 'phg_' + n, html: phgBase + extra + '<p>왜 그런지 이유를 써 주세요.</p><textarea id="phg"></textarea>', choices: ['다음'],
  gate: () => phgState[key].trim().length > 0,
  bind: (apply) => { const ta = document.getElementById('phg'); ta.addEventListener('input', () => { phgState[key] = ta.value; apply(); }); },
  done: (d) => { RESULT.phg['text' + n] = phgState[key]; RESULT.phg['t' + n] = Math.round(d.rt); RESULT.phg['leaves' + n] = d.leaves_in_screen; }
});
const tPhg1 = phgWrite(1, '', 't1');
const tPhg2 = phgWrite(2, '<p><strong>이번이 두 번째 작성입니다.</strong></p>', 't2');
const tPhg3 = {
  timeline: [screenTrial({
    label: 'phg_3',
    html: '',
    choices: ['첫 번째 글이 더 낫다', '두 번째 글이 더 낫다'],
    done: (d) => { RESULT.phg.choice = d.response === 0 ? 'first' : 'second'; RESULT.phg.t3 = Math.round(d.rt); }
  })],
};
// 화면 3은 앞 응답을 보여 줘야 하므로 stimulus를 함수로 지정
tPhg3.timeline[0].stimulus = () => phgBase + '<p>앞에서 쓴 두 개의 글 중, 더 나은 글을 골라 주세요.</p><div class="pair"><div class="box"><strong>첫 번째 글</strong><br>' + esc(phgState.t1) + '</div><div class="box"><strong>두 번째 글</strong><br>' + esc(phgState.t2) + '</div></div>';

/* ---------- 6. 과제 3: 압축 ---------- */
const compOrder = shuffle(CONTENT.comp.map((c, i) => ({ passage: c[0], opts: c[1], id: i + 1 })));
const compTrials = compOrder.map((it, k) => {
  const opts = shuffle(it.opts.map((t, i) => ({ t, orig: i + 1 })));
  const st = { v: null };
  return screenTrial({
    label: 'comp_' + (k + 1),
    html: `<p class="q" style="margin-top:0">지문을 읽고, 가장 알맞은 것을 하나 골라 주세요.</p><div class="box"><p>${esc(it.passage)}</p></div>` + opts.map((o) => `<label class="opt"><input type="radio" name="c${k}" value="${o.orig}">${esc(o.t)}</label>`).join(''),
    choices: ['다음'],
    gate: () => st.v !== null,
    bind: (apply) => { document.querySelectorAll('input[type=radio]').forEach((r) => r.addEventListener('change', () => { st.v = Number(r.value); apply(); })); },
    done: (d) => { RESULT.comp.push({ pos: k + 1, item: it.id, choice_orig: st.v, shown_order: opts.map((o) => o.orig), rt: Math.round(d.rt), leaves: d.leaves_in_screen }); }
  });
});

/* ---------- 7. 디브리핑 ---------- */
let deleteRequested = false;
const tDebrief = screenTrial({
  label: 'debrief', html: '<div class="box">' + CONTENT.debrief.map((g) => `<p>${esc(g)}</p>`).join('') + '</div>', choices: ['데이터 사용에 동의합니다', '삭제를 요청합니다'],
  done: (d) => { deleteRequested = d.response === 1; RESULT.debrief = { choice: deleteRequested ? 'delete' : 'keep', rt: Math.round(d.rt) }; }
});

/* ---------- 종료 처리 ---------- */
function finalScreen(msg) {
  const el = document.querySelector('.jspsych-display-element') || document.body;
  el.innerHTML = `<div id="jspsych-content"><div class="box"><p>${esc(msg)}</p></div></div>`;
}
async function finish(kind) {
  finished = true;
  RESULT.meta.ended_iso = new Date().toISOString();
  RESULT.meta.leave_count = leaveCount; RESULT.meta.leaves = leaves;
  if (kind === 'declined') {
    await send({ pid: PID, event: 'declined', iso: RESULT.meta.ended_iso, version: CONFIG.VERSION });
    finalScreen('참여하지 않으셔도 불이익은 없습니다. 감사합니다.');
    if (CONFIG.REDIRECT_SCREENOUT) setTimeout(() => { location.href = CONFIG.REDIRECT_SCREENOUT + (CONFIG.REDIRECT_SCREENOUT.includes('?') ? '&' : '?') + 'uid=' + encodeURIComponent(PID); }, 2500);
    return;
  }
  if (deleteRequested) await send({ pid: PID, event: 'delete_requested', iso: RESULT.meta.ended_iso, version: CONFIG.VERSION });
  else await send({ pid: PID, event: 'complete', result: RESULT });
  finalScreen(CONFIG.REDIRECT_COMPLETE ? '참여해 주셔서 감사합니다. 잠시 후 다음 화면으로 이동합니다.' : '참여해 주셔서 감사합니다. 이 창을 닫으셔도 됩니다.');
  if (CONFIG.REDIRECT_COMPLETE) setTimeout(() => { location.href = CONFIG.REDIRECT_COMPLETE + (CONFIG.REDIRECT_COMPLETE.includes('?') ? '&' : '?') + 'uid=' + encodeURIComponent(PID); }, 2500);
}

/* ---------- 실행 ---------- */
const timeline = [
  tConsent,
  { timeline: [tInfo, tGuide, ...stopTrials, tPhg1, tPhg2, tPhg3, ...compTrials, tDebrief], conditional_function: () => consentChoice === 'yes' }
];
jsPsych.run(timeline).then(() => finish(consentChoice === 'yes' ? 'complete' : 'declined'));
