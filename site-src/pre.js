<script>
/* ══════════════════════════════════════════════════════════════
   정식 사이트 · 부트스트랩 (앱 스크립트보다 먼저 실행)
   - 로그인 세션을 읽어 워크스페이스(매장) 저장 키를 정한다
   - 앱의 데이터 접근을 HaruStore 어댑터로 모은다
   ══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  var NS = 'harupro';
  function read(key, fallback){
    try{ var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch(e){ return fallback; }
  }
  function write(key, val){
    try{ localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch(e){ return false; }
  }

  var session = read(NS + '.session.v1', null);
  if (session && !session.wsId) session = null;

  var workspaces = read(NS + '.workspaces.v1', null);
  if (!Array.isArray(workspaces) || !workspaces.length){
    workspaces = [{ id:'demo-dalbit', name:'달빛 카페 강남점', plan:'pro', demo:true, createdAt:'2026-11-01' }];
    write(NS + '.workspaces.v1', workspaces);
  }
  if (session && !workspaces.some(function(w){ return w.id === session.wsId; })){
    try{ localStorage.removeItem(NS + '.session.v1'); }catch(e){}
    session = null;
  }

  window.__HARU_WS_ID__ = session ? session.wsId : '';

  /* ── 데이터 어댑터 ──────────────────────────────────────────
     지금은 이 브라우저(localStorage)에 매장별로 따로 저장한다.
     서버 DB로 옮길 때는 이 객체의 load/save만 Supabase·Firebase로
     바꾸면 된다. (예: 부팅 시 1회 원격에서 읽어 캐시 → load는 캐시 반환,
     save는 로컬 저장 후 원격 upsert를 비동기로 호출)
     앱은 이 어댑터를 통해서만 매장 데이터를 읽고 쓴다.
  ───────────────────────────────────────────────────────────── */
  window.HaruStore = {
    mode: 'local',
    ns: NS,
    wsId: window.__HARU_WS_ID__,
    key: NS + '.ws.' + (window.__HARU_WS_ID__ || 'guest') + '.data',
    load: function(){
      try{ return localStorage.getItem(this.key); }catch(e){ return null; }
    },
    save: function(json){
      try{ localStorage.setItem(this.key, json); return true; }catch(e){ return false; }
    },
    remove: function(){
      try{ localStorage.removeItem(this.key); return true; }catch(e){ return false; }
    }
  };

  window.HARU = { NS: NS, read: read, write: write, session: session };
  if (!session) document.documentElement.classList.add('haru-no-session');
})();
</script>
