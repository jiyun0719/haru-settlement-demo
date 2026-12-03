/* ════════════════════════════════════════════════════════════════
   하루정산 PRO · 정식 사이트 컨트롤러
   - 랜딩 ↔ 로그인/회원가입 ↔ 앱 라우팅
   - 계정·워크스페이스(매장)와 세션
   - 사장님 / 매니저 권한 분리 (마스킹 · 접근 제한)
   - 구매가 → 단위단가 자동 계산, 식자재 단가 CSV 일괄 등록
   ════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  var NS = 'harupro';
  var K_ACC = NS + '.accounts.v1';
  var K_WS = NS + '.workspaces.v1';
  var K_SESSION = NS + '.session.v1';
  var DEMO_WS = 'demo-dalbit';
  var DEMO_PW = 'demo1234';
  var ROLE_LABEL = { owner:'사장님', manager:'매니저' };
  var VIEW_NAMES = ['dashboard','daily','csv','menu','payroll','inventory','costs','report','settings'];
  var RESTRICTED = { report:'월간 리포트', settings:'설정 · 백업' };

  var session = window.HARU ? window.HARU.session : null;

  /* ── 작은 유틸 ─────────────────────────────────────────────── */
  var qs = function(sel, root){ return (root || document).querySelector(sel); };
  var qsa = function(sel, root){ return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function read(key, fallback){
    try{ var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch(e){ return fallback; }
  }
  function write(key, val){
    try{ localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch(e){ return false; }
  }
  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c];
    });
  }
  function fmtCost(n){
    n = Number(n) || 0;
    return n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  }
  function round2(n){ return Math.round((Number(n) || 0) * 100) / 100; }
  function parseNum(v){
    var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function normName(s){ return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function toast(msg, opts){ if(window.showToast) window.showToast(msg, opts); }

  function accounts(){ return read(K_ACC, []); }
  function workspaces(){ return read(K_WS, []); }
  function workspaceById(id){ return workspaces().filter(function(w){ return w.id === id; })[0] || null; }
  function saveSession(acc){
    session = {
      accountId: acc.id, wsId: acc.wsId, name: acc.name, role: acc.role,
      email: acc.email, storeName: acc.storeName, at: Date.now()
    };
    write(K_SESSION, session);
    return session;
  }

  /* ── 비밀번호 해시 (데모용 · 실제 서비스는 서버에서 검증) ───── */
  function randSalt(){
    var a = new Uint8Array(8);
    try{ (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(a) : null; }catch(e){}
    return Array.prototype.map.call(a, function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function fallbackHash(s){
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'f' + (h >>> 0).toString(16);
  }
  function hashPw(pw, salt){
    var text = String(salt) + ':' + String(pw);
    try{
      if (window.crypto && crypto.subtle && window.TextEncoder){
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function(buf){
          return Array.prototype.map.call(new Uint8Array(buf), function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
        }).catch(function(){ return fallbackHash(text); });
      }
    }catch(e){}
    return Promise.resolve(fallbackHash(text));
  }

  /* ── 매장 데이터 시드 ─────────────────────────────────────── */
  function seedWorkspace(wsId, storeName){
    var key = NS + '.ws.' + wsId + '.data';
    try{ if (localStorage.getItem(key)) return; }catch(e){}
    var holder = document.getElementById('sampleData');
    if (!holder) return;
    var data;
    try{ data = JSON.parse(holder.textContent); }catch(e){ return; }
    data.store = { name: storeName };
    data.meta = Object.assign({}, data.meta, { sample: true });
    try{ localStorage.setItem(key, JSON.stringify(data)); }catch(e){}
  }

  /* ── 데모 계정 ─────────────────────────────────────────────── */
  function demoEmail(role){ return role === 'owner' ? 'owner@haru.demo' : 'manager@haru.demo'; }
  function ensureDemoAccount(role){
    var list = accounts();
    var email = demoEmail(role);
    var acc = list.filter(function(a){ return a.email === email; })[0];
    if (acc) return Promise.resolve(acc);
    var salt = randSalt();
    return hashPw(DEMO_PW, salt).then(function(pw){
      var made = {
        id: 'acc_demo_' + role,
        wsId: DEMO_WS,
        email: email,
        name: role === 'owner' ? '김대표' : '박매니저',
        role: role,
        storeName: '달빛 카페 강남점',
        salt: salt,
        pw: pw,
        demo: true,
        createdAt: new Date().toISOString()
      };
      var now = accounts();
      if (!now.some(function(a){ return a.email === email; })){
        now.push(made);
        write(K_ACC, now);
      }
      return made;
    });
  }
  function demoLogin(role){
    ensureDemoAccount(role).then(function(acc){
      var ws = workspaceById(DEMO_WS);
      if (!ws){
        var list = workspaces();
        list.push({ id: DEMO_WS, name: '달빛 카페 강남점', plan: 'pro', demo: true, createdAt: '2026-11-01' });
        write(K_WS, list);
      }
      seedWorkspace(DEMO_WS, '달빛 카페 강남점');
      saveSession(acc);
      goApp();
    });
  }

  /* ── 라우팅 ───────────────────────────────────────────────── */
  function siteRoot(){ return document.getElementById('siteRoot'); }
  function landingPage(){ return document.getElementById('landingPage'); }
  function authPage(){ return document.getElementById('authPage'); }

  function showLanding(){
    document.body.classList.add('site-locked');
    var root = siteRoot(); if (root){ root.hidden = wasHidden(root); }
    var land = landingPage(); if (land) land.hidden = false;
    var au = authPage(); if (au) au.hidden = true;
    if (root) root.scrollTop = 0;
  }
  function wasHidden(el){ return false; }

  function showAuth(tab){
    document.body.classList.add('site-locked');
    var root = siteRoot(); if (root){ root.hidden = false; root.scrollTop = 0; }
    var land = landingPage(); if (land) land.hidden = true;
    var au = authPage(); if (au) au.hidden = false;
    setAuthTab(tab === 'signup' ? 'signup' : 'login');
    updateAuthNote();
  }

  function enterApp(){
    var root = siteRoot(); if (root) root.hidden = true;
    document.body.classList.remove('site-locked');
    document.documentElement.classList.remove('haru-no-session');
    applyRole();
    if (window.renderAll) window.renderAll();
    var v = viewFromHash();
    if (session && session.role === 'manager' && RESTRICTED[v]) v = 'dashboard';
    if (window.setView) window.setView(v || 'dashboard');
  }

  function viewFromHash(){
    var m = /^#\/app(?:\/([a-z]+))?/.exec(location.hash || '');
    var v = m && m[1];
    return VIEW_NAMES.indexOf(v) >= 0 ? v : '';
  }

  function route(){
    var h = location.hash || '';
    if (h.indexOf('#/app') === 0){
      if (session) enterApp();
      else { location.replace('#/login'); showAuth('login'); }
      return;
    }
    if (h.indexOf('#/login') === 0){ showAuth('login'); return; }
    if (h.indexOf('#/signup') === 0){ showAuth('signup'); return; }
    showLanding();
  }
  function goApp(){
    try{ location.hash = '#/app'; }catch(e){}
    location.reload();
  }

  /* ── 인증 화면 ─────────────────────────────────────────────── */
  function setAuthTab(tab){
    var login = document.getElementById('loginForm');
    var signup = document.getElementById('signupForm');
    if (!login || !signup) return;
    var isLogin = tab !== 'signup';
    login.hidden = !isLogin;
    signup.hidden = isLogin;
    var tl = document.getElementById('tabLogin');
    var ts = document.getElementById('tabSignup');
    if (tl) tl.setAttribute('aria-selected', String(isLogin));
    if (ts) ts.setAttribute('aria-selected', String(!isLogin));
    clearErrors();
    if (!isLogin){
      var st = document.getElementById('signupStore');
      if (st && !st.value) setTimeout(function(){ try{ st.focus({ preventScroll:true }); }catch(e){} }, 60);
    }
  }

  function updateAuthNote(){
    var note = document.getElementById('authSessionNote');
    if (!note) return;
    if (!session){ note.hidden = true; note.innerHTML = ''; return; }
    note.hidden = false;
    note.innerHTML = '지금 <b>' + escapeHtml(session.name) + '</b>(' + ROLE_LABEL[session.role] + ') 계정으로 로그인되어 있어요 · <button class="a-link" type="button" data-go="app">대시보드로</button>';
  }

  function clearErrors(){
    qsa('.a-err').forEach(function(e){ e.textContent = ''; e.classList.remove('show'); });
    qsa('.a-input input').forEach(function(i){ i.removeAttribute('aria-invalid'); });
  }
  function fieldError(id, msg){
    var err = document.getElementById(id + 'Err');
    if (err){ err.textContent = msg; err.classList.add('show'); }
    var input = document.getElementById(id);
    if (input){ input.setAttribute('aria-invalid', 'true'); input.focus({ preventScroll:false }); }
  }
  function formError(id, msg){
    var err = document.getElementById(id);
    if (err){ err.textContent = msg; err.classList.add('show'); }
  }

  function onLogin(e){
    e.preventDefault();
    clearErrors();
    var emailEl = document.getElementById('loginEmail');
    var pwEl = document.getElementById('loginPw');
    var email = (emailEl.value || '').trim().toLowerCase();
    var pw = pwEl.value || '';
    if (!email){ fieldError('loginEmail', '이메일을 입력해 주세요.'); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ fieldError('loginEmail', '이메일 형식이 올바르지 않아요.'); return; }
    if (!pw){ fieldError('loginPw', '비밀번호를 입력해 주세요.'); return; }

    var acc = accounts().filter(function(a){ return a.email === email; })[0];
    if (!acc){ formError('loginErr', '이 이메일로 가입된 계정이 없어요. 회원가입하거나 체험 계정을 써 보세요.'); return; }

    var btn = document.getElementById('loginSubmit');
    btn.disabled = true; btn.textContent = '확인 중…';
    hashPw(pw, acc.salt).then(function(hashed){
      btn.disabled = false; btn.textContent = '로그인';
      if (hashed !== acc.pw){
        formError('loginErr', '비밀번호가 맞지 않아요. 다시 확인해 주세요.');
        pwEl.setAttribute('aria-invalid', 'true');
        pwEl.focus(); pwEl.select();
        return;
      }
      saveSession(acc);
      goApp();
    });
  }

  function onSignup(e){
    e.preventDefault();
    clearErrors();
    var store = (document.getElementById('signupStore').value || '').trim();
    var name = (document.getElementById('signupName').value || '').trim();
    var email = (document.getElementById('signupEmail').value || '').trim().toLowerCase();
    var pw = document.getElementById('signupPw').value || '';
    var role = document.getElementById('signupRole').value === 'manager' ? 'manager' : 'owner';
    var terms = document.getElementById('signupTerms').checked;

    if (store.length < 2){ fieldError('signupStore', '매장명을 2자 이상 입력해 주세요.'); return; }
    if (!name){ fieldError('signupName', '이름을 입력해 주세요.'); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ fieldError('signupEmail', '이메일 형식이 올바르지 않아요.'); return; }
    if (accounts().some(function(a){ return a.email === email; })){ fieldError('signupEmail', '이미 가입된 이메일이에요. 로그인해 주세요.'); return; }
    if (pw.length < 8){ fieldError('signupPw', '비밀번호는 8자 이상이어야 해요.'); return; }
    if (!terms){ formError('signupErr', '이용약관과 개인정보처리방침에 동의해 주세요.'); return; }

    var btn = document.getElementById('signupSubmit');
    btn.disabled = true; btn.textContent = '만드는 중…';
    var salt = randSalt();
    hashPw(pw, salt).then(function(hashed){
      var wsId = 'ws_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var wsList = workspaces();
      wsList.push({ id: wsId, name: store, plan: 'starter', createdAt: new Date().toISOString() });
      write(K_WS, wsList);

      var acc = {
        id: 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        wsId: wsId, email: email, name: name, role: role,
        storeName: store, salt: salt, pw: hashed, createdAt: new Date().toISOString()
      };
      var list = accounts(); list.push(acc); write(K_ACC, list);
      seedWorkspace(wsId, store);
      saveSession(acc);
      goApp();
    });
  }

  /* ── 신원 · 권한 ───────────────────────────────────────────── */
  function storeName(){
    try{ if (typeof state !== 'undefined' && state && state.store && state.store.name) return state.store.name; }catch(e){}
    return session ? session.storeName : '';
  }
  function initialOf(name){ return String(name || '?').trim().slice(0, 1) || '?'; }

  function updateIdentity(){
    if (!session) return;
    var roleLabel = ROLE_LABEL[session.role] || '사용자';
    var store = storeName();
    var ava = document.getElementById('userAva');
    if (ava){ ava.textContent = initialOf(session.name); ava.classList.toggle('mgr', session.role === 'manager'); }
    var nm = document.getElementById('userName'); if (nm) nm.textContent = session.name;
    var rl = document.getElementById('userRole'); if (rl) rl.textContent = roleLabel;
    var pn = document.getElementById('popName'); if (pn) pn.textContent = session.name;
    var pe = document.getElementById('popEmail'); if (pe) pe.textContent = session.email;
    var ps = document.getElementById('popStore'); if (ps) ps.textContent = store;
    var pp = document.getElementById('popPlan'); if (pp){ var ws = workspaceById(session.wsId); pp.textContent = ws && ws.plan === 'pro' ? 'PRO' : (ws && ws.plan === 'starter' ? 'STARTER' : 'PRO'); }
    var sa = document.getElementById('sideAva');
    if (sa){ sa.textContent = initialOf(session.name); sa.classList.toggle('mgr', session.role === 'manager'); }
    var sn = document.getElementById('sideName'); if (sn) sn.textContent = session.name;
    var sr = document.getElementById('sideRole'); if (sr) sr.textContent = roleLabel + ' · ' + store;
    var sb = document.getElementById('sampleBannerName');
    if (sb) sb.textContent = store + ' · 2026년 10–11월';
  }

  function decorateNav(role){
    qsa('.nav [data-nav]').forEach(function(btn){
      var v = btn.dataset.nav;
      var lock = btn.querySelector('.nav-lock');
      if (role === 'manager' && RESTRICTED[v]){
        if (!lock){
          lock = document.createElement('span');
          lock.className = 'nav-lock';
          lock.innerHTML = '<svg><use href="#i-lock"/></svg>' + (v === 'settings' ? '사장님' : '사장님');
          btn.appendChild(lock);
        }
      } else if (lock){ lock.remove(); }
    });
  }

  function ensureRoleBanner(on){
    var content = qs('.content');
    if (!content) return;
    var el = document.getElementById('roleBanner');
    if (!on){ if (el) el.remove(); return; }
    if (el) return;
    el = document.createElement('div');
    el.id = 'roleBanner';
    el.className = 'role-banner';
    el.innerHTML =
      '<span class="ico"><svg><use href="#i-lock"/></svg></span>' +
      '<span>매니저 권한으로 보고 있어요. 급여·고정비·손익 금액은 사장님만 볼 수 있습니다.</span>' +
      '<span class="sp"></span>' +
      (session && session.wsId === DEMO_WS ? '<button type="button" id="roleSwitchBtn">사장님으로 보기</button>' : '');
    content.insertBefore(el, content.firstChild);
    var sw = document.getElementById('roleSwitchBtn');
    if (sw) sw.addEventListener('click', function(){ demoLogin('owner'); });
  }

  function applyRole(){
    if (!session) return;
    var role = session.role === 'manager' ? 'manager' : 'owner';
    document.body.classList.toggle('role-manager', role === 'manager');
    document.body.classList.toggle('role-owner', role === 'owner');
    updateIdentity();
    decorateNav(role);
    ensureRoleBanner(role === 'manager');
    var pdf = qs('.topbar [data-act="print-report"]');
    if (pdf) pdf.style.display = role === 'manager' ? 'none' : '';
    if (role === 'owner') clearManagerLocks();
  }

  function clearManagerLocks(){
    qsa('.role-lockbar').forEach(function(e){ e.remove(); });
    qsa('.card.role-locked').forEach(function(c){
      c.classList.remove('role-locked');
      var lock = c.querySelector('.card-lock'); if (lock) lock.remove();
    });
    var ff = document.getElementById('fixedForm'); if (ff) ff.style.display = '';
  }

  function openPermission(view){
    var label = RESTRICTED[view] || '이 화면';
    openSiteModal({
      title: '사장님만 볼 수 있는 화면이에요',
      sub: label,
      html: '<p style="font-size:12px;color:var(--ink-2);line-height:1.8;margin:0">' +
            '매니저 계정에서는 <b>' + escapeHtml(label) + '</b>에 들어갈 수 없어요. ' +
            '급여·고정비·손익처럼 매장 전체 숫자가 담긴 화면은 사장님 권한으로만 열립니다.</p>' +
            '<div class="notice" style="margin-top:12px"><svg><use href="#i-info"/></svg><span>사장님 계정으로 바꾸면 같은 매장 데이터를 그대로 보면서 이 화면을 쓸 수 있어요.</span></div>',
      actions: [
        { label:'닫기', cls:'ghost', onClick: closeSiteModal },
        session && session.wsId === DEMO_WS
          ? { label:'사장님 계정으로 전환', cls:'primary', onClick: function(){ closeSiteModal(); demoLogin('owner'); } }
          : { label:'확인', cls:'primary', onClick: closeSiteModal }
      ]
    });
  }

  /* 마스킹 ─────────────────────────────────────────────────── */
  function maskMoneyIn(root){
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function(node){
      var t = node.nodeValue;
      if (!t || !/\d/.test(t)) return;
      var v = t.replace(/\d[\d,]{0,}\s*원/g, '•••원');
      if (v !== t) node.nodeValue = v;
    });
  }
  function lockCardByTitle(title, note){
    var cards = qsa('#view-dashboard .card');
    var card = null;
    for (var i = 0; i < cards.length; i++){
      var h = cards[i].querySelector('h2');
      if (h && h.textContent.trim() === title){ card = cards[i]; break; }
    }
    if (!card || card.querySelector('.card-lock')) return;
    card.classList.add('role-locked');
    var box = document.createElement('div');
    box.className = 'card-lock';
    box.innerHTML = '<div class="box"><span class="ico"><svg><use href="#i-lock"/></svg></span>' +
      '<b>' + escapeHtml(title) + ' · 사장님 전용</b><span>' + escapeHtml(note) + '</span></div>';
    card.appendChild(box);
  }
  function ensureLockbar(viewId, text){
    var view = document.getElementById(viewId);
    if (!view) return;
    var id = 'lockbar-' + viewId;
    if (document.getElementById(id)) return;
    var el = document.createElement('div');
    el.id = id;
    el.className = 'role-lockbar';
    el.innerHTML = '<svg><use href="#i-lock"/></svg><span>' + text + '</span>';
    view.insertBefore(el, view.firstChild);
  }

  function maskDashboard(){
    qsa('#kpiGrid .kpi').forEach(function(card){
      var labelEl = card.querySelector('.kpi-label');
      var label = labelEl ? labelEl.textContent : '';
      if (!/순수익|마진/.test(label)) return;
      var isMargin = /마진/.test(label);
      var value = card.querySelector('.kpi-value');
      if (value) value.textContent = isMargin ? '•••%' : '•••원';
      var foot = card.querySelector('.kpi-foot');
      if (foot) foot.innerHTML = '<span class="lock-chip"><svg><use href="#i-lock"/></svg>사장님 전용</span>';
    });
    lockCardByTitle('경영 진단', '원가율·인건비율 진단은 사장님만 볼 수 있어요.');
    lockCardByTitle('부가세 · 실수령', '세금과 실수령액은 사장님만 볼 수 있어요.');
  }

  function maskDaily(){
    var net = document.getElementById('sumNet'); if (net) net.textContent = '•••원';
    var net2 = document.getElementById('sumNet2'); if (net2) net2.textContent = '•••원';
    var labor = document.getElementById('sumLabor'); if (labor) labor.textContent = '−•••원';
    var pill = document.getElementById('sumMarginPill'); if (pill) pill.textContent = '마진율 •••%';
    var vs = document.getElementById('sumVsTarget'); if (vs) vs.textContent = '사장님 전용';
    var prog = document.getElementById('sumProgressText'); if (prog) prog.textContent = '•••%';
  }

  function maskPayroll(){
    ['payrollSummary','staffTable','staffFoot','payrollFoot','payrollTotal'].forEach(function(id){
      maskMoneyIn(document.getElementById(id));
    });
    qsa('#staffTable td.r, #staffFoot td.r').forEach(function(td){
      var t = td.textContent.trim();
      if (/^[\d,.\-−]+$/.test(t)) td.textContent = '•••';
      else if (/[\d,]+\s*원/.test(t)) td.textContent = t.replace(/\d[\d,]*\s*원/g, '•••원');
    });
    qsa('#view-payroll [data-act="add-staff"], #view-payroll [data-act="edit-staff"], #view-payroll [data-act="del-staff"], #view-payroll [data-act="payslip"]').forEach(function(b){ b.style.display = 'none'; });
    ensureLockbar('view-payroll', '<b>읽기 전용</b> — 시급·기본급·공제·실수령 금액은 사장님만 볼 수 있어요. 근무시간과 직원 명단은 그대로 보입니다.');
  }

  function maskCosts(){
    ['fixedList','fixedTotal'].forEach(function(id){ maskMoneyIn(document.getElementById(id)); });
    qsa('#view-costs [data-act="edit-fixed"], #view-costs [data-act="del-fixed"], #view-costs [data-act="copy-fixed"]').forEach(function(b){ b.style.display = 'none'; });
    var form = document.getElementById('fixedForm'); if (form) form.style.display = 'none';
    ensureLockbar('view-costs', '<b>읽기 전용</b> — 고정비 금액은 사장님만 볼 수 있어요. 재료 발주는 그대로 등록할 수 있습니다.');
  }

  function afterRender(view){
    if (!session) return;
    updateIdentity();
    if (session.role !== 'manager') return;
    if (view === 'dashboard') maskDashboard();
    else if (view === 'daily') maskDaily();
    else if (view === 'payroll') maskPayroll();
    else if (view === 'costs') maskCosts();
  }

  /* ── 앱 안에서 권한 없는 메뉴 막기 ─────────────────────────── */
  document.addEventListener('click', function(e){
    if (!session || session.role !== 'manager') return;
    var t = e.target;
    var nav = t.closest && t.closest('[data-nav]');
    if (nav && RESTRICTED[nav.dataset.nav]){
      e.preventDefault(); e.stopPropagation();
      openPermission(nav.dataset.nav);
      return;
    }
    var pdf = t.closest && t.closest('.topbar [data-act="print-report"]');
    if (pdf){
      e.preventDefault(); e.stopPropagation();
      openPermission('report');
    }
  }, true);

  document.addEventListener('click', function(e){
    var t = e.target;
    var nav = t.closest && t.closest('[data-nav]');
    if (nav && session && !RESTRICTED[nav.dataset.nav]){
      var v = nav.dataset.nav;
      if (VIEW_NAMES.indexOf(v) >= 0 && location.hash.indexOf('#/app') === 0){
        try{ history.replaceState(null, '', '#/app/' + v); }catch(err){}
      }
    }
  }, false);

  /* ── 로그아웃 · 사용자 메뉴 ───────────────────────────────── */
  function logout(){
    try{ localStorage.removeItem(K_SESSION); }catch(e){}
    session = null;
    try{ location.hash = '#/'; }catch(e){}
    location.reload();
  }
  function askLogout(){
    openSiteModal({
      title: '로그아웃할까요?',
      sub: session ? session.name + ' · ' + ROLE_LABEL[session.role] : '',
      html: '<p style="font-size:12px;color:var(--ink-2);line-height:1.8;margin:0">이 브라우저에 저장된 매장 데이터는 그대로 남습니다. 다시 로그인하면 이어서 쓸 수 있어요.</p>',
      actions: [
        { label:'취소', cls:'ghost', onClick: closeSiteModal },
        { label:'로그아웃', cls:'danger', onClick: function(){ closeSiteModal(); logout(); } }
      ]
    });
  }

  function toggleUserPop(force){
    var pop = document.getElementById('userPop');
    var btn = document.getElementById('userBtn');
    if (!pop) return;
    var open = typeof force === 'boolean' ? force : pop.hidden;
    pop.hidden = !open;
    if (btn) btn.setAttribute('aria-expanded', String(open));
  }

  /* ── 사이트 모달 ───────────────────────────────────────────── */
  function openSiteModal(opts){
    var modal = document.getElementById('siteModal');
    if (!modal) return;
    var title = document.getElementById('smTitle');
    var sub = document.getElementById('smSub');
    var body = document.getElementById('smBody');
    var actions = document.getElementById('smActions');
    if (title) title.textContent = opts.title || '';
    if (sub){ sub.textContent = opts.sub || ''; sub.hidden = !opts.sub; }
    if (body) body.innerHTML = opts.html || '';
    if (actions){
      actions.innerHTML = '';
      (opts.actions || [{ label:'닫기', cls:'ghost', onClick: closeSiteModal }]).forEach(function(a){
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ' + (a.cls || 'ghost');
        b.textContent = a.label;
        b.addEventListener('click', a.onClick || closeSiteModal);
        actions.appendChild(b);
      });
    }
    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('sm-open');
    if (opts.onMount) opts.onMount(body);
  }
  function closeSiteModal(){
    var modal = document.getElementById('siteModal');
    if (!modal) return;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('sm-open');
  }

  function docModal(kind){
    var isTerms = kind === 'terms';
    var html = isTerms ? TERMS_HTML : PRIVACY_HTML;
    openSiteModal({ title: isTerms ? '이용약관' : '개인정보처리방침', sub: '최종 개정 2026년 12월 1일 (데모용 문서)', html: html,
      actions: [{ label:'확인', cls:'primary', onClick: closeSiteModal }] });
  }

  function contactModal(){
    openSiteModal({
      title: '도입 문의',
      sub: '다점포·권한 관리·데이터 이관 상담',
      html: '<form id="contactForm" class="auth-form" novalidate>' +
              '<div class="form-grid">' +
                '<div class="field"><label>매장명</label><input class="input" name="store" maxlength="30" placeholder="달빛 카페 2호점"></div>' +
                '<div class="field"><label>이름</label><input class="input" name="name" maxlength="20" placeholder="김지윤"></div>' +
                '<div class="field full"><label>연락처</label><input class="input" name="contact" maxlength="40" placeholder="010-0000-0000 또는 이메일"></div>' +
                '<div class="field full"><label>문의 내용 <span class="hint">선택</span></label><textarea class="input" name="memo" rows="3" maxlength="300" placeholder="2개 매장을 한 화면에서 보고 싶어요." style="height:auto;padding:9px 11px;resize:vertical"></textarea></div>' +
              '</div>' +
              '<p class="a-note" style="text-align:left">데모 사이트라 실제로 전송되지는 않습니다. 실제 서비스에서는 help@haru-settlement.kr로 접수됩니다.</p>' +
              '<button class="ld-btn primary w100" type="submit">문의 남기기</button>' +
            '</form>',
      actions: [{ label:'닫기', cls:'ghost', onClick: closeSiteModal }],
      onMount: function(body){
        var form = body.querySelector('#contactForm');
        if (!form) return;
        form.addEventListener('submit', function(e){
          e.preventDefault();
          var name = form.elements.name.value.trim();
          var store = form.elements.store.value.trim();
          var contact = form.elements.contact.value.trim();
          if (!store){ form.elements.store.focus(); return; }
          if (!contact){ form.elements.contact.focus(); return; }
          body.innerHTML = '<div style="text-align:center;padding:18px 6px 6px">' +
            '<div style="width:46px;height:46px;border-radius:50%;background:var(--good-soft);color:var(--good);display:grid;place-items:center;margin:0 auto 12px"><svg style="width:22px;height:22px"><use href="#i-check"/></svg></div>' +
            '<div style="font-size:14px;font-weight:780">문의 내용을 확인했어요</div>' +
            '<p style="font-size:11.5px;color:var(--ink-3);line-height:1.7;margin-top:8px">' + escapeHtml(store) + ' · ' + escapeHtml(name || '담당자') + '님<br>데모 사이트라 실제 전송은 되지 않습니다.</p></div>';
        });
      }
    });
  }

  function forgotModal(){
    openSiteModal({
      title: '비밀번호를 잊으셨나요?',
      html: '<p style="font-size:12px;color:var(--ink-2);line-height:1.8;margin:0">가입한 이메일로 재설정 링크를 보내는 기능은 실제 메일 서버를 연결한 뒤 동작합니다. 이 데모에서는 아래 방법을 써 주세요.</p>' +
            '<ul style="margin:10px 0 0;padding-left:16px;font-size:11.5px;color:var(--ink-2);line-height:1.9">' +
              '<li>체험 계정은 비밀번호 <b>demo1234</b>로 로그인됩니다.</li>' +
              '<li>직접 가입한 계정은 새 이메일로 다시 가입하거나, 체험 계정을 사용해 주세요.</li>' +
            '</ul>',
      actions: [
        { label:'닫기', cls:'ghost', onClick: closeSiteModal },
        { label:'체험 계정으로 열기', cls:'primary', onClick: function(){ closeSiteModal(); demoLogin('owner'); } }
      ]
    });
  }

  /* ── 랜딩 · 인증 화면 이벤트 ───────────────────────────────── */
  function scrollToId(id){
    var el = id && document.querySelector(id);
    if (!el) return;
    var root = siteRoot();
    if (root){ root.scrollTo({ top: el.offsetTop - 66, behavior: 'smooth' }); }
    else el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.addEventListener('click', function(e){
    var t = e.target;
    var go = t.closest && t.closest('[data-go]');
    if (go){
      var dest = go.getAttribute('data-go');
      if (dest === 'landing'){ e.preventDefault(); if (location.hash !== '#/' && location.hash !== '') { location.hash = '#/'; } else { showLanding(); } return; }
      if (dest === 'login'){ e.preventDefault(); location.hash = '#/login'; return; }
      if (dest === 'signup'){ e.preventDefault(); location.hash = '#/signup'; return; }
      if (dest === 'app'){ e.preventDefault(); if (session) location.hash = '#/app'; else location.hash = '#/login'; return; }
    }
    var sc = t.closest && t.closest('[data-scroll]');
    if (sc){
      e.preventDefault();
      var mob = document.getElementById('ldMobile');
      if (mob) mob.classList.remove('open');
      scrollToId(sc.getAttribute('data-scroll'));
      return;
    }
    var contact = t.closest && t.closest('[data-contact]');
    if (contact){ e.preventDefault(); contactModal(); return; }
    var doc = t.closest && t.closest('[data-doc]');
    if (doc){ e.preventDefault(); docModal(doc.getAttribute('data-doc')); return; }
    var forgot = t.closest && t.closest('[data-forgot]');
    if (forgot){ e.preventDefault(); forgotModal(); return; }
    var tab = t.closest && t.closest('[data-auth-tab]');
    if (tab){
      e.preventDefault();
      var name = tab.getAttribute('data-auth-tab');
      if (location.hash !== '#/' + name) location.hash = '#/' + name;
      else setAuthTab(name);
      return;
    }
    var eye = t.closest && t.closest('[data-eye]');
    if (eye){
      e.preventDefault();
      var input = document.getElementById(eye.getAttribute('data-eye'));
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
      var use = eye.querySelector('use');
      if (use) use.setAttribute('href', show ? '#i-eye-off' : '#i-eye');
      return;
    }
    if (t.closest && t.closest('[data-sm-close]')){ closeSiteModal(); return; }
    var popItem = t.closest && t.closest('[data-act="site-logout"]');
    if (popItem){ toggleUserPop(false); askLogout(); return; }
    var switchBtn = t.closest && t.closest('[data-act="switch-account"]');
    if (switchBtn){ toggleUserPop(false); location.hash = '#/login'; return; }
    if (t.closest && t.closest('#userBtn')){
      toggleUserPop();
      return;
    }
    if (!t.closest || !t.closest('.user-menu')) toggleUserPop(false);
  });

  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape'){ closeSiteModal(); toggleUserPop(false); }
  });

  (function bindForms(){
    var lf = document.getElementById('loginForm');
    var sf = document.getElementById('signupForm');
    if (lf) lf.addEventListener('submit', onLogin);
    if (sf) sf.addEventListener('submit', onSignup);
    var owner = document.getElementById('demoOwnerBtn');
    var manager = document.getElementById('demoManagerBtn');
    if (owner) owner.addEventListener('click', function(){ demoLogin('owner'); });
    if (manager) manager.addEventListener('click', function(){ demoLogin('manager'); });

    var menuBtn = document.getElementById('ldMenuBtn');
    var mobile = document.getElementById('ldMobile');
    if (menuBtn && mobile){
      menuBtn.addEventListener('click', function(){
        var open = mobile.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', String(open));
      });
    }
    ['loginEmail','loginPw','signupStore','signupName','signupEmail','signupPw'].forEach(function(id){
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function(){
        var err = document.getElementById(id + 'Err');
        if (err){ err.textContent = ''; err.classList.remove('show'); }
        el.removeAttribute('aria-invalid');
      });
    });
  })();

  window.addEventListener('hashchange', route);

  /* 앱 쪽에서 렌더가 끝날 때마다 호출 */
  window.HaruSite = window.HaruSite || {};
  window.HaruSite.afterRender = afterRender;
  window.HaruSite.logout = logout;
  window.HaruSite.demoLogin = demoLogin;
  window.HaruSite.role = session ? session.role : null;
  window.HaruSite.storeName = storeName;

  /* 체험 계정은 미리 만들어 두어 owner@haru.demo / demo1234 로도 바로 로그인되게 */
  try{ ensureDemoAccount('owner'); ensureDemoAccount('manager'); }catch(e){}

  /* 시작 */
  try{ route(); }catch(e){ if (window.console) console.warn('[site]', e); }

  /* ── 문서 본문 ─────────────────────────────────────────────── */
  var TERMS_HTML =
    '<div style="font-size:11.5px;color:var(--ink-2);line-height:1.85">' +
    '<p><b>제1조 (목적)</b> 이 약관은 하루웍스(이하 “회사”)가 제공하는 카페 정산 서비스 하루정산 PRO(이하 “서비스”)의 이용 조건과 절차를 정합니다.</p>' +
    '<p style="margin-top:10px"><b>제2조 (계정)</b> 이용자는 정확한 정보로 계정을 만들어야 하며, 계정과 비밀번호 관리 책임은 이용자에게 있습니다. 매장 관리자는 직원에게 매니저 권한을 부여할 수 있습니다.</p>' +
    '<p style="margin-top:10px"><b>제3조 (요금과 결제)</b> 유료 요금제는 신청한 날부터 14일간 무료로 제공되며, 이후 월 단위로 청구됩니다. 이용자는 언제든 해지할 수 있고, 해지 시 다음 결제일부터 청구되지 않습니다.</p>' +
    '<p style="margin-top:10px"><b>제4조 (데이터)</b> 이용자가 입력한 매장 데이터의 권리는 이용자에게 있습니다. 회사는 서비스 제공 목적 범위에서만 이를 처리하며, 이용자가 요청하면 백업 파일로 내려받을 수 있습니다.</p>' +
    '<p style="margin-top:10px"><b>제5조 (서비스 변경·중단)</b> 회사는 기능 개선을 위해 서비스를 변경할 수 있으며, 중대한 변경은 사전에 알립니다. 천재지변·통신 장애 등 회사가 통제할 수 없는 사유로 서비스가 중단될 수 있습니다.</p>' +
    '<p style="margin-top:10px"><b>제6조 (책임의 한계)</b> 서비스가 제공하는 세금·급여 계산은 참고용이며, 법적 신고나 지급의 효력을 보장하지 않습니다.</p>' +
    '<p style="margin-top:14px;color:var(--ink-3)">※ 이 문서는 데모 사이트용으로 작성된 예시이며 법적 효력이 없습니다.</p>' +
    '</div>';

  var PRIVACY_HTML =
    '<div style="font-size:11.5px;color:var(--ink-2);line-height:1.85">' +
    '<p><b>1. 수집하는 정보</b> 회원가입 시 매장명, 이름, 이메일, 비밀번호(암호화 저장)를 수집합니다. 서비스 이용 과정에서 매출·재료·직원 근무 기록이 저장됩니다.</p>' +
    '<p style="margin-top:10px"><b>2. 이용 목적</b> 정산·원가·급여 계산 기능 제공, 계정 인증, 고객 지원, 요금 청구를 위해 사용합니다.</p>' +
    '<p style="margin-top:10px"><b>3. 보관 기간</b> 회원 탈퇴 시까지 보관하며, 탈퇴 후에는 관련 법령이 정한 기간을 제외하고 지체 없이 파기합니다.</p>' +
    '<p style="margin-top:10px"><b>4. 제3자 제공</b> 이용자의 동의 없이 개인정보를 제3자에게 제공하지 않습니다. 결제 처리 등 필요한 경우 결제 대행사에 최소 정보만 전달합니다.</p>' +
    '<p style="margin-top:10px"><b>5. 이용자의 권리</b> 언제든 자신의 정보를 조회·수정·삭제할 수 있으며, 설정 화면에서 데이터를 백업받을 수 있습니다.</p>' +
    '<p style="margin-top:10px"><b>6. 이 데모 사이트</b> 계정과 매장 데이터는 서버로 전송되지 않고 이용자의 브라우저 저장소에만 보관됩니다. 브라우저 데이터를 지우면 함께 삭제됩니다.</p>' +
    '<p style="margin-top:14px;color:var(--ink-3)">※ 이 문서는 데모 사이트용으로 작성된 예시이며 법적 효력이 없습니다.</p>' +
    '</div>';
})();

/* ══════════════════════════════════════════════════════════════
   랜딩 인터랙션 — 권한 시점 토글 · 마진 시뮬레이터
   (로그인 전에도 제품 완성도를 그대로 체감할 수 있게)
   ══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  /* ── 1. 사장님 ↔ 매니저 시점 ─────────────────────────────── */
  var panel = document.getElementById('stagePanel');
  var segBtns = Array.prototype.slice.call(document.querySelectorAll('[data-stage-role]'));

  function money(n){
    var v = Number(n) || 0;
    return v.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  }

  function paintRole(role){
    if (!panel) return;
    var isManager = role === 'manager';
    panel.setAttribute('data-role', isManager ? 'manager' : 'owner');

    segBtns.forEach(function(b){
      b.setAttribute('aria-pressed', String(b.getAttribute('data-stage-role') === role));
    });

    Array.prototype.slice.call(panel.querySelectorAll('[data-owner]')).forEach(function(el){
      var raw = el.getAttribute(isManager ? 'data-manager' : 'data-owner');
      var unit = el.getAttribute('data-unit');
      if (unit){
        el.innerHTML = raw + '<span class="u">' + unit + '</span>';
      } else {
        el.textContent = raw;
      }
      el.classList.toggle('masked', isManager);
    });

    Array.prototype.slice.call(panel.querySelectorAll('.lock-tag')).forEach(function(tag){
      tag.hidden = !isManager;
    });

    var ava = document.getElementById('stageAva');
    if (ava){
      ava.textContent = isManager ? '박' : '김';
      ava.classList.toggle('mgr', isManager);
    }
    var nm = document.getElementById('stageName');
    if (nm) nm.textContent = isManager ? '박매니저' : '김대표';
    var rl = document.getElementById('stageRole');
    if (rl) rl.textContent = (isManager ? '매니저' : '사장님') + ' · 달빛 카페 강남점';
    var note = document.getElementById('stageNote');
    if (note) note.textContent = isManager
      ? '매니저 시점에서는 급여·고정비·손익 금액이 가려집니다.'
      : '사장님 계정은 급여·고정비·손익까지 모두 보입니다.';
  }

  segBtns.forEach(function(b){
    b.addEventListener('click', function(){
      paintRole(b.getAttribute('data-stage-role'));
    });
  });
  paintRole('owner');

  /* ── 2. 마진 시뮬레이터 ──────────────────────────────────── */
  var priceEl = document.getElementById('simPrice');
  var costEl = document.getElementById('simCost');
  var qtyEl = document.getElementById('simQty');
  var marginEl = document.getElementById('simMargin');
  var rateEl = document.getElementById('simRate');
  var monthEl = document.getElementById('simMonth');
  var barEl = document.getElementById('simBar');
  var noteEl = document.getElementById('simNote');

  function num(el, fallback){
    var n = parseFloat(String(el && el.value != null ? el.value : '').replace(/[^\d.]/g, ''));
    return isFinite(n) && n >= 0 ? n : fallback;
  }

  function paintSim(){
    if (!priceEl || !costEl) return;
    var price = num(priceEl, 0);
    var cost = num(costEl, 0);
    var qty = num(qtyEl, 0);

    var margin = price - cost;
    var rate = price > 0 ? (cost / price) * 100 : 0;
    var ratio = price > 0 ? Math.max(0, (margin / price) * 100) : 0;

    if (marginEl) marginEl.textContent = money(margin) + '원';
    if (rateEl) rateEl.textContent = rate.toFixed(1) + '%';
    if (monthEl) monthEl.textContent = money(Math.max(0, margin) * qty) + '원';
    if (barEl){
      barEl.style.width = ratio.toFixed(1) + '%';
      barEl.className = rate > 45 ? 'bad' : (rate > 35 ? 'warn' : '');
    }
    if (noteEl){
      noteEl.className = 'sim-note' + (rate > 45 ? ' bad' : (rate > 35 ? ' warn' : ''));
      noteEl.textContent = rate > 45
        ? '원가율 45% 초과 · 판매가 조정 필요'
        : (rate > 35 ? '원가율 35% 초과 · 목표보다 높습니다' : '원가율 목표 35% 이하 · 안정');
    }
  }

  [priceEl, costEl, qtyEl].forEach(function(el){
    if (el) el.addEventListener('input', paintSim);
  });
  paintSim();
})();
