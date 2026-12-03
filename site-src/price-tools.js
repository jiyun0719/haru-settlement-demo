/* ════════════════════════════════════════════════════════════════
   하루정산 PRO · 단가 도구
   1) 구매가 + 규격 → 1g/1ml/1개당 단가 자동 계산 (품목 등록·수정)
   2) 식자재 단가 CSV 일괄 등록 (미리보기 · 신규 추가 · 되돌리기)
   - 정식 사이트(site/)와 기본 데모(/) 양쪽에서 같은 코드를 쓴다.
   - 의존: 이 앱의 전역 state · persist · renderAll · openModal · snapshot 등
   ════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  if (window.HaruPriceLoaded) return;
  window.HaruPriceLoaded = true;

  var qs = function(sel, root){ return (root || document).querySelector(sel); };
  var qsa = function(sel, root){ return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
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
  function fmtUnit(n){
    n = Number(n) || 0;
    return n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  }
  window.fmtUnit = fmtUnit;
  function parseNum(v){
    var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function normName(s){ return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function toast(msg, opts){ if (window.showToast) window.showToast(msg, opts); }

  /* ── 스타일 (이 파일이 직접 주입 · 기본 데모에서도 동일하게 보이도록) ── */
  (function injectCss(){
    if (document.getElementById('haruPriceCss')) return;
    var css = [
      '.cost-mode{display:flex;gap:4px;padding:3px;background:var(--surface-2);border:1px solid var(--line);border-radius:9px;width:100%}',
      '.cost-mode button{flex:1;height:29px;border-radius:7px;font-size:11px;font-weight:700;color:var(--ink-3)}',
      '.cost-mode button[aria-pressed="true"]{background:var(--surface);color:var(--ink);box-shadow:var(--shadow-xs)}',
      '.spec-row{display:flex;gap:6px}',
      '.spec-row .input{flex:1;min-width:0}',
      '.spec-row .select{width:78px;flex:none}',
      '.calc-readout{display:flex;align-items:center;gap:8px;padding:9px 11px;border-radius:10px;background:var(--brand-soft);border:1px solid color-mix(in srgb,var(--brand) 18%,transparent);font-size:11px;color:var(--brand-ink);line-height:1.45}',
      '.calc-readout svg{width:14px;height:14px;flex:none}',
      '.calc-readout b{font-size:12.5px;font-weight:800;font-variant-numeric:tabular-nums}',
      '.calc-readout .u{color:var(--ink-3)}',
      '.i-cost-note{font-size:10px;color:var(--ink-3);margin-top:3px}',
      '.csv-drop{border:1.5px dashed var(--line-2);border-radius:12px;background:var(--surface-2);padding:18px;text-align:center;cursor:pointer;transition:border-color .15s,background .15s}',
      '.csv-drop:hover,.csv-drop.over{border-color:var(--brand-2);background:var(--brand-soft)}',
      '.csv-drop .big{font-size:12px;font-weight:750;color:var(--ink)}',
      '.csv-drop .small{font-size:10.5px;color:var(--ink-3);margin-top:3px}',
      '.csv-drop svg{width:22px;height:22px;color:var(--ink-3);margin:0 auto 7px}',
      '.csv-summary{display:flex;gap:8px;flex-wrap:wrap;font-size:10.5px;color:var(--ink-2);margin-top:10px}',
      '.csv-summary b{color:var(--ink)}',
      '.csv-preview{max-height:300px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin-top:10px}',
      '.csv-preview table{width:100%;border-collapse:collapse;font-size:11px}',
      '.csv-preview th{position:sticky;top:0;background:var(--surface-3);font-size:9.5px;color:var(--ink-3);text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);white-space:nowrap;z-index:1}',
      '.csv-preview td{padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:middle}',
      '.csv-preview tr:last-child td{border-bottom:0}',
      '.csv-preview .c{width:26px}',
      '.csv-preview .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.csv-preview .nm{font-weight:700;color:var(--ink)}',
      '.csv-preview .nm small{display:block;font-weight:500;color:var(--ink-3);font-size:9px;margin-top:1px}',
      '.csv-preview .old{color:var(--ink-3)}',
      '.csv-preview .new{font-weight:750;color:var(--ink)}',
      '.csv-preview .up{color:var(--bad)}',
      '.csv-preview .down{color:var(--good)}',
      '.csv-preview .same{color:var(--ink-4)}',
      '.csv-preview input[type="checkbox"]{width:14px;height:14px;accent-color:var(--brand)}',
      '.csv-preview tr.off{opacity:.45}',
      '.csv-badge{display:inline-block;font-size:8.5px;font-weight:800;padding:1.5px 5px;border-radius:99px}',
      '.csv-badge.new{background:var(--good-soft);color:var(--good)}',
      '.csv-badge.upd{background:var(--brand-soft);color:var(--brand-ink)}',
      '.csv-badge.same{background:var(--surface-3);color:var(--ink-3)}',
      '.csv-badge.skip{background:var(--bad-soft);color:var(--bad)}',
      '.csv-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}',
      '.csv-empty{padding:22px;text-align:center;font-size:11px;color:var(--ink-3);line-height:1.7}',
      '.modal-card.csv-wide{width:940px}',
      '@media (max-width:980px){.modal-card.csv-wide{width:100%}}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'haruPriceCss';
    style.textContent = css;
    document.head.appendChild(style);
  })();

  /* ── 1. 구매가 → 단위단가 자동 계산 ───────────────────────── */
  var MASS = { g: 1, kg: 1000 };
  var VOL = { ml: 1, l: 1000, 'ℓ': 1000 };
  function unitFamily(u){
    var k = String(u || '').toLowerCase();
    if (MASS[k] !== undefined) return 'mass';
    if (VOL[k] !== undefined) return 'vol';
    return 'count';
  }
  function toItemQty(qty, specUnit, itemUnit){
    var fs = unitFamily(specUnit), fi = unitFamily(itemUnit);
    if (fs === 'mass' && fi === 'mass') return qty * MASS[specUnit.toLowerCase()] / MASS[itemUnit.toLowerCase()];
    if (fs === 'vol' && fi === 'vol') return qty * VOL[specUnit.toLowerCase()] / VOL[itemUnit.toLowerCase()];
    if (specUnit === itemUnit) return qty;
    if (fs === 'count' && fi === 'count') return qty;
    return NaN;
  }

  function enhanceItemModal(item){
    var body = document.getElementById('modalBody');
    var cost = document.getElementById('iCost');
    var unitSel = document.getElementById('iUnit');
    if (!body || !cost || !unitSel) return;
    if (document.getElementById('iCostMode')) return;

    var unitField = unitSel.closest('.field');
    if (!unitField) return;

    var block =
      '<div class="field full">' +
        '<label>단가 입력 방식</label>' +
        '<div class="cost-mode" id="iCostMode" role="group" aria-label="단가 입력 방식">' +
          '<button type="button" data-cmode="calc" aria-pressed="true">구매가로 계산</button>' +
          '<button type="button" data-cmode="direct" aria-pressed="false">직접 입력</button>' +
        '</div>' +
        '<div class="i-cost-note">구매 총액과 규격만 넣으면 1g·1ml·1개당 단가를 자동으로 계산합니다.</div>' +
      '</div>' +
      '<div class="field full" id="iPurchaseWrap">' +
        '<label>구매 총액</label>' +
        '<div class="money-wrap"><input class="input money" id="iTotal" inputmode="numeric" placeholder="예: 45,000"><span class="won">원</span></div>' +
      '</div>' +
      '<div class="field full" id="iSpecWrap">' +
        '<label>규격 · 용량</label>' +
        '<div class="spec-row">' +
          '<input class="input num" id="iSpecQty" inputmode="decimal" placeholder="예: 1000">' +
          '<select class="select" id="iSpecUnit" aria-label="규격 단위"><option>g</option><option>ml</option><option>개</option><option>kg</option><option>L</option><option>팩</option></select>' +
        '</div>' +
        '<div class="calc-readout" id="iCalcOut" style="margin-top:6px"><svg><use href="#i-percent"/></svg><span>구매가와 규격을 입력하면 단가가 자동 계산됩니다.</span></div>' +
      '</div>';
    unitField.insertAdjacentHTML('afterend', block);

    var totalEl = document.getElementById('iTotal');
    var qtyEl = document.getElementById('iSpecQty');
    var specSel = document.getElementById('iSpecUnit');
    var out = document.getElementById('iCalcOut');
    var mode = item && Number(item.unitCost) > 0 ? 'direct' : 'calc';

    if (window.moneyInput) window.moneyInput(totalEl);

    function update(){
      if (mode !== 'calc'){
        cost.readOnly = false;
        cost.style.background = '';
        return;
      }
      cost.readOnly = true;
      cost.style.background = 'var(--surface-2)';
      var total = parseNum(totalEl.value);
      var qty = parseNum(qtyEl.value);
      var iu = unitSel.value;
      if (!total || !qty){
        cost.value = '';
        out.innerHTML = '<svg><use href="#i-percent"/></svg><span>구매가와 규격을 입력하면 단가가 자동 계산됩니다.</span>';
        return;
      }
      var per = toItemQty(qty, specSel.value, iu);
      if (!isFinite(per) || per <= 0){
        cost.value = '';
        out.innerHTML = '<svg><use href="#i-alert"/></svg><span>규격 단위와 품목 단위가 맞지 않아요. 단위를 맞춰 주세요.</span>';
        return;
      }
      var unitCost = total / per;
      cost.value = String(round2(unitCost));
      out.innerHTML = '<svg><use href="#i-check-circle"/></svg><span>1' + escapeHtml(iu) + '당 <b>' + fmtCost(unitCost) + '원</b> <span class="u">· ' +
        fmtCost(total) + '원 ÷ ' + fmtCost(qty) + escapeHtml(specSel.value) + '</span></span>';
    }
    function setMode(next){
      mode = next;
      qsa('#iCostMode button', body).forEach(function(b){ b.setAttribute('aria-pressed', String(b.dataset.cmode === mode)); });
      var calc = mode === 'calc';
      var pw = document.getElementById('iPurchaseWrap');
      var sw = document.getElementById('iSpecWrap');
      if (pw) pw.hidden = !calc;
      if (sw) sw.hidden = !calc;
      if (calc && !qtyEl.value) qtyEl.value = '1000';
      update();
    }

    qsa('#iCostMode button', body).forEach(function(b){
      b.addEventListener('click', function(){ setMode(b.dataset.cmode); });
    });
    [totalEl, qtyEl].forEach(function(el){
      el.addEventListener('input', update);
      el.addEventListener('change', update);
    });
    specSel.addEventListener('change', update);
    unitSel.addEventListener('change', function(){
      if (['g','ml','개','kg','L','팩'].indexOf(unitSel.value) >= 0 && mode === 'calc') specSel.value = unitSel.value;
      var field = cost.closest('.field');
      var lab = field && field.querySelector('label');
      if (lab) lab.textContent = '단가 (원/' + unitSel.value + ')';
      update();
    });

    specSel.value = ['g','ml','개','kg','L','팩'].indexOf(unitSel.value) >= 0 ? unitSel.value : 'g';
    setMode(mode);
  }

  var _openItemModal = window.openItemModal;
  if (typeof _openItemModal === 'function'){
    window.openItemModal = function(item){
      var r = _openItemModal.apply(this, arguments);
      try{ enhanceItemModal(item || null); }catch(e){ if (window.console) console.warn('[단가 계산]', e); }
      return r;
    };
  }

  /* ── 2. 식자재 단가 CSV 일괄 등록 ─────────────────────────── */
  var SAMPLE_CSV = [
    '품명,규격수량,단위,구매가,거래처',
    '우유,1000,ml,2600,상하목장 우유',
    '원두(하우스 블렌드),1,kg,48000,커피빈 로스터리',
    '생크림,500,ml,3300,상하목장 우유',
    '테이크아웃 컵 12oz,1000,개,98000,팩커피',
    '오트밀크,1000,ml,4200,상하목장 우유'
  ].join('\n');

  var CSV = { rows: [], fileName: '' };

  function splitCsvLine(line, delim){
    var out = [], cur = '', quoted = false;
    for (var i = 0; i < line.length; i++){
      var c = line.charAt(i);
      if (quoted){
        if (c === '"'){
          if (line.charAt(i + 1) === '"'){ cur += '"'; i++; }
          else quoted = false;
        } else cur += c;
      } else {
        if (c === '"') quoted = true;
        else if (c === delim){ out.push(cur); cur = ''; }
        else cur += c;
      }
    }
    out.push(cur);
    return out.map(function(s){ return s.trim(); });
  }

  function normalizeUnit(raw){
    var u = String(raw || '').replace(/\s+/g, '');
    var low = u.toLowerCase();
    if (low === 'kg' || low === '㎏') return 'kg';
    if (low === 'g' || low === 'gr' || low === '그램') return 'g';
    if (low === 'ml' || low === '㎖' || low === '밀리리터') return 'ml';
    if (low === 'l' || low === 'ℓ' || low === '리터') return 'L';
    if (low === '개' || low === 'ea' || low === 'pcs') return '개';
    if (low === '팩' || low === 'pack') return '팩';
    if (['봉','병','박스','box'].indexOf(low) >= 0) return low;
    return u;
  }

  function parsePriceCsv(text){
    text = String(text || '').replace(/^\uFEFF/, '');
    var lines = text.split(/\r?\n/).filter(function(l){ return l.trim() !== ''; });
    if (!lines.length) return { rows: [] };
    var delim = lines[0].split('\t').length > lines[0].split(',').length ? '\t' : ',';
    var table = lines.map(function(l){ return splitCsvLine(l, delim); });

    var ALIAS = {
      name: ['품명','품목명','품목','상품명','재료명','name','item','product'],
      qty: ['규격수량','규격','수량','용량','qty','quantity','spec','size'],
      unit: ['단위','unit'],
      price: ['구매가','금액','단가','결제금액','총액','price','amount','total'],
      vendor: ['거래처','vendor','supplier']
    };
    function findIdx(row, keys){
      for (var i = 0; i < row.length; i++){
        var cell = String(row[i]).trim().toLowerCase().replace(/\s+/g, '');
        if (keys.indexOf(cell) >= 0) return i;
      }
      return -1;
    }
    var header = table[0];
    var idx = {
      name: findIdx(header, ALIAS.name),
      qty: findIdx(header, ALIAS.qty),
      unit: findIdx(header, ALIAS.unit),
      price: findIdx(header, ALIAS.price),
      vendor: findIdx(header, ALIAS.vendor)
    };
    var hasHeader = idx.name >= 0 && idx.price >= 0;
    if (!hasHeader) idx = { name: 0, qty: 1, unit: 2, price: 3, vendor: 4 };
    var start = hasHeader ? 1 : 0;
    var rows = [];

    for (var r = start; r < table.length; r++){
      var row = table[r];
      if (!row || !row.length) continue;
      var name = (row[idx.name] || '').trim();
      if (!name) continue;
      var qtyRaw = String(idx.qty >= 0 ? (row[idx.qty] || '') : '');
      var unitRaw = String(idx.unit >= 0 ? (row[idx.unit] || '') : '');
      var priceRaw = String(idx.price >= 0 ? (row[idx.price] || '') : '');
      if (!unitRaw){
        var m = /([\d.,]+)\s*([a-zA-Z㎏㎖ℓ개팩봉병]+)/.exec(qtyRaw);
        if (m){ qtyRaw = m[1]; unitRaw = m[2]; }
      }
      var qty = parseNum(qtyRaw);
      var price = parseNum(priceRaw);
      var unit = normalizeUnit(unitRaw) || '';
      if (!qty || !price || !unit){
        rows.push({ name:name, qty:qty, unit:unit, price:price, status:'skip', reason:'규격·구매가를 읽지 못했어요', selected:false });
        continue;
      }
      var item = state.inventory.filter(function(it){ return normName(it.name) === normName(name); })[0] || null;
      var oldCost = item ? Number(item.unitCost) || 0 : null;
      var newCost = 0, qtyInItem = null;
      if (item){
        qtyInItem = toItemQty(qty, unit, item.unit);
        if (!isFinite(qtyInItem) || qtyInItem <= 0){
          rows.push({ name:name, qty:qty, unit:unit, price:price, item:item, status:'skip', reason:'단위 불일치 (' + unit + ' ↔ ' + item.unit + ')', selected:false });
          continue;
        }
        newCost = round2(price / qtyInItem);
        rows.push({
          name:name, qty:qty, unit:unit, price:price, vendor:(idx.vendor >= 0 ? (row[idx.vendor] || '') : ''),
          item:item, qtyInItem:qtyInItem, oldCost:oldCost, newCost:newCost,
          status: Math.abs(newCost - oldCost) < 0.005 ? 'same' : 'upd',
          selected: Math.abs(newCost - oldCost) >= 0.005
        });
      } else {
        newCost = round2(price / qty);
        rows.push({
          name:name, qty:qty, unit:unit, price:price, vendor:(idx.vendor >= 0 ? (row[idx.vendor] || '') : ''),
          item:null, qtyInItem:qty, oldCost:null, newCost:newCost, status:'new', selected:true
        });
      }
    }
    return { rows: rows };
  }

  function csvStatusBadge(status){
    if (status === 'new') return '<span class="csv-badge new">신규</span>';
    if (status === 'upd') return '<span class="csv-badge upd">갱신</span>';
    if (status === 'same') return '<span class="csv-badge same">동일</span>';
    return '<span class="csv-badge skip">제외</span>';
  }

  function setCsvApply(on){
    var btn = document.getElementById('csvApply');
    if (btn) btn.disabled = !on;
  }

  function renderCsvPreview(){
    var host = document.getElementById('csvResult');
    if (!host) return;
    var rows = CSV.rows;
    if (!rows.length){
      host.innerHTML = '<div class="csv-empty">아직 올린 파일이 없어요.<br>샘플로 먼저 확인해 볼 수 있습니다.</div>';
      setCsvApply(false);
      return;
    }
    var counts = { upd:0, new:0, same:0, skip:0 };
    rows.forEach(function(r){ counts[r.status] = (counts[r.status] || 0) + 1; });
    var body = rows.map(function(r, i){
      var unitLabel = r.item ? r.item.unit : (unitFamily(r.unit) === 'mass' ? 'g' : unitFamily(r.unit) === 'vol' ? 'ml' : r.unit);
      var diff;
      if (r.status === 'upd' && r.oldCost > 0){
        var pct = (r.newCost / r.oldCost - 1) * 100;
        diff = '<span class="' + (pct > 0 ? 'up' : 'down') + '">' + (pct > 0 ? '+' : '') + pct.toFixed(1) + '%</span>';
      } else if (r.reason) diff = '<span class="same">' + escapeHtml(r.reason) + '</span>';
      else diff = '<span class="same">—</span>';
      var oldTxt = r.item ? (fmtCost(r.oldCost) + '원/' + escapeHtml(r.item.unit)) : '—';
      var newTxt = r.status === 'skip' ? '—' : (fmtCost(r.newCost) + '원/' + escapeHtml(unitLabel));
      return '<tr data-row="' + i + '" class="' + (r.selected ? '' : 'off') + '">' +
        '<td class="c"><input type="checkbox" data-pick="' + i + '"' + (r.selected ? ' checked' : '') + (r.status === 'skip' ? ' disabled' : '') + '></td>' +
        '<td><span class="nm">' + escapeHtml(r.name) + '<small>' + (r.item ? '기존 품목' : '새 품목으로 추가') + '</small></span></td>' +
        '<td class="r">' + fmtCost(r.qty) + escapeHtml(r.unit) + '</td>' +
        '<td class="r">' + fmtCost(r.price) + '원</td>' +
        '<td class="r old">' + oldTxt + '</td>' +
        '<td class="r new">' + newTxt + '</td>' +
        '<td class="r">' + diff + '</td>' +
        '<td>' + csvStatusBadge(r.status) + '</td>' +
      '</tr>';
    }).join('');

    host.innerHTML =
      '<div class="csv-summary"><span>' + (CSV.fileName ? '<b>' + escapeHtml(CSV.fileName) + '</b> · ' : '') +
        '전체 <b>' + rows.length + '</b>건</span><span>갱신 <b>' + counts.upd + '</b></span><span>신규 <b>' + counts.new + '</b></span>' +
        '<span>동일 <b>' + counts.same + '</b></span><span>제외 <b>' + counts.skip + '</b></span></div>' +
      '<div class="csv-preview"><table><thead><tr><th class="c"></th><th>품명</th><th class="r">규격</th><th class="r">구매가</th><th class="r">기존 단가</th><th class="r">새 단가</th><th class="r">변동</th><th>상태</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:8px;font-size:10px">신규 품목은 재고 0으로 추가됩니다. 적용 후 12초 안에 <b>되돌리기</b>할 수 있어요.</p>';

    qsa('#csvResult input[data-pick]').forEach(function(cb){
      cb.addEventListener('change', function(){
        var row = CSV.rows[Number(cb.dataset.pick)];
        if (!row) return;
        row.selected = cb.checked;
        var tr = cb.closest('tr');
        if (tr) tr.classList.toggle('off', !cb.checked);
        setCsvApply(CSV.rows.some(function(x){ return x.selected && x.status !== 'skip'; }));
      });
    });
    setCsvApply(rows.some(function(x){ return x.selected && x.status !== 'skip'; }));
  }

  function loadCsvText(text, fileName){
    var parsed;
    try{ parsed = parsePriceCsv(text); }
    catch(e){ toast('CSV를 읽지 못했어요. 형식을 확인해 주세요.', { icon:'!' }); return; }
    if (!parsed.rows.length){ toast('읽을 수 있는 행이 없어요. 헤더를 확인해 주세요.', { icon:'!' }); return; }
    CSV.rows = parsed.rows;
    CSV.fileName = fileName || '';
    renderCsvPreview();
  }

  function downloadSampleCsv(){
    var blob = new Blob(['\uFEFF' + SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = '식자재_단가_샘플.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 3000);
  }

  function applyCsvRows(){
    var picked = CSV.rows.filter(function(r){ return r.selected && r.status !== 'skip'; });
    if (!picked.length){ toast('적용할 행이 없어요.', { icon:'!' }); return; }
    var snap = snapshot();
    var added = 0, updated = 0;
    picked.forEach(function(r){
      if (r.item){
        r.item.unitCost = round2(r.newCost);
        updated++;
      } else {
        var unit = r.unit;
        if (unit === 'kg') unit = 'g';
        if (unit === 'L' || unit === 'l') unit = 'ml';
        state.inventory.push({
          id: uid('iv'), name: r.name, category: '원재료', unit: unit, unitCost: round2(r.newCost),
          stock: 0, safety: 0, vendor: r.vendor || '', pack: false
        });
        added++;
      }
    });
    persist();
    renderAll();
    closeModal();
    showToast('단가 ' + picked.length + '건 반영 (갱신 ' + updated + ' · 신규 ' + added + ')', {
      action: function(){ restore(snap); },
      actionLabel: '되돌리기',
      duration: 12000
    });
  }

  function readCsvFile(file){
    if (file.size > 2 * 1024 * 1024){ toast('파일이 너무 커요 (2MB 초과).', { icon:'!' }); return; }
    var reader = new FileReader();
    reader.onload = function(){ loadCsvText(String(reader.result || ''), file.name); };
    reader.onerror = function(){ toast('파일을 읽지 못했어요.', { icon:'!' }); };
    reader.readAsText(file, 'utf-8');
  }

  /* CSV 모달은 넓게, 다른 모달은 원래 크기로 */
  var _openModal = window.openModal;
  if (typeof _openModal === 'function'){
    window.openModal = function(opts){
      var card = qs('#modal .modal-card');
      if (card) card.classList.remove('csv-wide');
      return _openModal.call(this, opts);
    };
  }

  function openPriceCsvModal(){
    CSV.rows = [];
    CSV.fileName = '';
    openModal({
      title: '식자재 단가 CSV 일괄 등록',
      sub: '거래명세서·식자재몰 주문내역을 그대로 올리면 단가가 자동 계산됩니다.',
      wide: true,
      html:
        '<div class="notice" style="margin-bottom:10px"><svg><use href="#i-info"/></svg><span>필요한 열: <b>품명 · 규격수량 · 단위 · 구매가</b>. 규격은 <b>1000g</b>처럼 한 칸에 써도 됩니다. 기존 품명은 단가가 갱신되고, 새 품명은 재료로 추가됩니다.</span></div>' +
        '<div class="csv-actions">' +
          '<button type="button" class="btn sm" id="csvSampleBtn"><svg><use href="#i-download"/></svg>샘플 CSV 내려받기</button>' +
          '<button type="button" class="btn sm soft" id="csvDemoBtn"><svg><use href="#i-spark"/></svg>샘플로 바로 체험</button>' +
        '</div>' +
        '<div class="csv-drop" id="csvDrop" role="button" tabindex="0" aria-label="CSV 파일 선택 또는 끌어다 놓기">' +
          '<svg><use href="#i-upload"/></svg>' +
          '<div class="big">CSV 파일을 끌어다 놓거나 눌러서 선택</div>' +
          '<div class="small">쉼표·탭 구분 · 2MB 이하</div>' +
          '<input type="file" id="priceCsvFile" accept=".csv,text/csv" hidden>' +
        '</div>' +
        '<div id="csvResult"><div class="csv-empty">아직 올린 파일이 없어요.<br>샘플로 먼저 확인해 볼 수 있습니다.</div></div>',
      actions: [
        { label: '닫기', cls: 'ghost', act: function(){ closeModal(false); } },
        { label: '적용하기', cls: 'primary', id: 'csvApply', act: applyCsvRows }
      ],
      onMount: function(body){
        var card = qs('#modal .modal-card');
        if (card) card.classList.add('csv-wide');
        var apply = document.getElementById('csvApply');
        if (apply) apply.disabled = true;

        var sample = body.querySelector('#csvSampleBtn');
        if (sample) sample.addEventListener('click', downloadSampleCsv);
        var demo = body.querySelector('#csvDemoBtn');
        if (demo) demo.addEventListener('click', function(){ loadCsvText(SAMPLE_CSV, '샘플_식자재_단가.csv'); });

        var drop = body.querySelector('#csvDrop');
        var input = body.querySelector('#priceCsvFile');
        if (drop && input){
          drop.addEventListener('click', function(){ input.click(); });
          drop.addEventListener('keydown', function(e){ if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); input.click(); } });
          ['dragenter','dragover'].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add('over'); }); });
          ['dragleave','dragend'].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove('over'); }); });
          drop.addEventListener('drop', function(e){
            e.preventDefault(); drop.classList.remove('over');
            var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (f) readCsvFile(f);
          });
          input.addEventListener('change', function(){
            var f = input.files && input.files[0]; input.value = '';
            if (f) readCsvFile(f);
          });
        }
      }
    });
  }

  /* 재고 화면 헤더에 '단가 CSV' 버튼 */
  function ensurePriceCsvButton(){
    var head = qs('#view-inventory .card-head .hstack');
    if (!head || head.querySelector('[data-act="price-csv"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    btn.dataset.act = 'price-csv';
    btn.innerHTML = '<svg><use href="#i-upload"/></svg>단가 CSV';
    var after = head.querySelector('[data-act="add-item"]');
    if (after && after.nextSibling) head.insertBefore(btn, after.nextSibling);
    else head.appendChild(btn);
    btn.addEventListener('click', function(e){ e.stopPropagation(); openPriceCsvModal(); });
  }

  var _openIngredientModal = window.openIngredientModal;
  if (typeof _openIngredientModal === 'function'){
    window.openIngredientModal = function(){
      var r = _openIngredientModal.apply(this, arguments);
      var body = document.getElementById('modalBody');
      if (!body) return r;
      var bar = document.createElement('div');
      bar.className = 'csv-actions';
      bar.style.justifyContent = 'flex-end';
      bar.style.marginBottom = '8px';
      bar.innerHTML = '<button type="button" class="btn sm soft" data-act="price-csv"><svg><use href="#i-upload"/></svg>CSV 일괄 등록</button>';
      body.insertBefore(bar, body.firstChild);
      var btn = bar.querySelector('[data-act="price-csv"]');
      if (btn) btn.addEventListener('click', function(e){ e.stopPropagation(); openPriceCsvModal(); });
      return r;
    };
  }

  /* 화면이 다시 그려질 때마다 버튼 보장 (다른 스크립트가 renderView를 감싸도 함께 동작) */
  var _renderView = window.renderView;
  if (typeof _renderView === 'function'){
    window.renderView = function(name){
      var r = _renderView.apply(this, arguments);
      try{ ensurePriceCsvButton(); }catch(e){}
      return r;
    };
  }
  ensurePriceCsvButton();
  document.addEventListener('DOMContentLoaded', ensurePriceCsvButton);

  window.HaruPrice = {
    openCsv: openPriceCsvModal,
    parse: parsePriceCsv,
    sampleCsv: SAMPLE_CSV,
    ensureButton: ensurePriceCsvButton
  };
})();
