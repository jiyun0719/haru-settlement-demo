"""하루정산 PRO · 정식 사이트/기본 데모 통합 검증 (Playwright)

사용:  python3 test_site.py [base_url]
기본 base_url = http://127.0.0.1:8765
"""
import json
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765'
results = []
errors = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + ' · ' + name + ((' · ' + str(detail)) if detail and not cond else ''))


def attach(page):
    page.on('console', lambda m: errors.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))


def overflow(page):
    return page.evaluate("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth")


def shot(page, path, full=False):
    page.screenshot(path=path, full_page=full)


with sync_playwright() as p:
    browser = p.chromium.launch()

    # ───────────────────────── 데스크톱 1440 ─────────────────────────
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    attach(page)

    page.goto(BASE + '/site/', wait_until='networkidle')
    check('랜딩 표시', page.is_visible('#landingPage'))
    check('앱은 인증 전 숨김', page.evaluate("document.body.classList.contains('site-locked')"))
    check('랜딩 가로 넘침 0', overflow(page) <= 0, overflow(page))
    check('히어로 이미지 로드', page.evaluate("(()=>{const i=document.querySelector('.ld-frame img');return !!i && i.complete && i.naturalWidth>0})()"))
    check('요금제 3개', page.eval_on_selector_all('.ld-plan', 'e=>e.length') == 3)
    check('FAQ 6개', page.eval_on_selector_all('.ld-faq details', 'e=>e.length') == 6)
    check('가상 사업자 정보 표기', '데모용 가상 정보' in page.inner_text('.ld-foot .biz'))

    # ── 랜딩 인터랙션: 권한 시점 토글 · 마진 시뮬레이터 ──
    check('실시간 권한 패널', page.is_visible('#stagePanel'))
    page.click('[data-stage-role="manager"]')
    page.wait_for_timeout(250)
    stage = page.inner_text('.stage-kpis') + page.inner_text('.stage-table')
    check('매니저 시점 순수익 마스킹', '•••' in stage and '9,595,678' not in stage)
    check('매니저 시점 안내 문구', '가려집니다' in page.inner_text('#stageNote'))
    page.click('[data-stage-role="owner"]')
    page.wait_for_timeout(250)
    check('사장님 시점 금액 복원', '9,595,678' in page.inner_text('.stage-kpis'))

    page.fill('#simPrice', '5000')
    page.fill('#simCost', '1500')
    page.wait_for_timeout(200)
    check('시뮬레이터 원가율 30.0%', page.inner_text('#simRate') == '30.0%', page.inner_text('#simRate'))
    check('시뮬레이터 잔당 마진 3,500원', page.inner_text('#simMargin') == '3,500원', page.inner_text('#simMargin'))
    check('시뮬레이터 월 마진', page.inner_text('#simMonth') == '6,300,000원', page.inner_text('#simMonth'))

    page.click('[data-scroll="#pricing"]')
    page.wait_for_timeout(700)
    check('요금제 섹션 이동', page.evaluate("document.getElementById('siteRoot').scrollTop") > 400)
    page.evaluate("document.getElementById('siteRoot').scrollTo(0,0)")
    page.wait_for_timeout(300)
    shot(page, '/workspace/downloads/test-client-cafe-settlement/site-landing.png')

    # 로그인 화면
    page.click('.ld-navlogin')
    page.wait_for_timeout(400)
    check('로그인 화면 표시', page.is_visible('#authPage'))
    check('체험 계정 버튼 2개', page.is_visible('#demoOwnerBtn') and page.is_visible('#demoManagerBtn'))
    check('로그인 화면 가로 넘침 0', overflow(page) <= 0, overflow(page))
    shot(page, '/workspace/downloads/test-client-cafe-settlement/site-login.png')

    # 사장님 체험 로그인
    page.click('#demoOwnerBtn')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(800)
    check('사장님 로그인 후 대시보드', page.is_visible('#view-dashboard') and not page.evaluate("document.body.classList.contains('site-locked')"))
    check('헤더 계정 표시', page.inner_text('#userName') == '김대표' and page.inner_text('#userRole') == '사장님')
    check('사이드바 매장명', '달빛 카페' in page.inner_text('#sideRole'))
    check('매출 KPI 노출', '34,598,000원' in page.inner_text('#kpiGrid'))
    check('순수익 마스킹 없음', '•••' not in page.inner_text('#kpiGrid'))
    check('대시보드 가로 넘침 0', overflow(page) <= 0, overflow(page))

    # 사장님 급여 화면: 금액 보임
    page.click('.nav [data-nav="payroll"]')
    page.wait_for_timeout(500)
    check('사장님 급여 금액 노출', '•••' not in page.inner_text('#payrollSummary'))

    # ── 단가 자동 계산 (품목 수정) ──
    page.click('.nav [data-nav="inventory"]')
    page.wait_for_timeout(400)
    check('재고 화면 단가 CSV 버튼', page.is_visible('[data-act="price-csv"]'))
    page.click('[data-act="edit-item"][data-id="iv-milk"]')
    page.wait_for_selector('#iCostMode', timeout=5000)
    page.click('#iCostMode [data-cmode="calc"]')
    page.fill('#iTotal', '2600')
    page.fill('#iSpecQty', '1000')
    page.select_option('#iSpecUnit', 'ml')
    page.wait_for_timeout(150)
    calc_val = page.input_value('#iCost')
    check('구매가 2600/1000ml → 단가 2.6', calc_val == '2.6', calc_val)
    check('계산 안내 문구', '1ml당' in page.inner_text('#iCalcOut'))
    shot(page, '/workspace/downloads/test-client-cafe-settlement/preview-unit-price-auto.png')
    page.click('#modalActions .btn.primary')
    page.wait_for_timeout(400)
    check('우유 단가 저장(2.6원/ml)', '2.6원' in page.inner_text('[data-item="iv-milk"]'))

    # ── 식자재 단가 CSV ──
    page.click('[data-act="price-csv"]')
    page.wait_for_selector('#csvDrop', timeout=5000)
    page.click('#csvDemoBtn')
    page.wait_for_selector('.csv-preview tbody tr', timeout=5000)
    rows = page.eval_on_selector_all('.csv-preview tbody tr', 'e=>e.length')
    check('CSV 미리보기 5행', rows == 5, rows)
    check('CSV 신규 1건 표시', '신규' in page.inner_text('.csv-summary'))
    check('적용 버튼 활성', page.is_enabled('#csvApply'))
    shot(page, '/workspace/downloads/test-client-cafe-settlement/preview-unit-price-csv.png')
    page.click('#csvApply')
    page.wait_for_timeout(600)
    inv_text = page.inner_text('#view-inventory')
    check('CSV 적용 · 우유 2.6원', '2.6원' in page.inner_text('[data-item="iv-milk"]'))
    check('CSV 적용 · 원두 48원', '48원' in inv_text)
    check('CSV 신규 · 오트밀크 추가', '오트밀크' in inv_text)
    page.click('#toastAction')
    page.wait_for_timeout(600)
    check('되돌리기 · 우유 2.6원 유지', '2.6원' in page.inner_text('[data-item="iv-milk"]'))
    check('되돌리기 · 원두 45원 복원', '45원' in page.inner_text('[data-item="iv-bean-house"]'))
    check('되돌리기 · 오트밀크 제거', '오트밀크' not in page.inner_text('#view-inventory'))

    # 로그아웃
    page.click('#userBtn')
    page.wait_for_timeout(200)
    check('계정 메뉴 열림', page.is_visible('#userPop'))
    page.click('[data-act="site-logout"]')
    page.wait_for_timeout(200)
    page.click('#smActions .btn.danger')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(500)
    check('로그아웃 후 랜딩', page.is_visible('#landingPage') and page.evaluate("document.body.classList.contains('site-locked')"))

    # ── 매니저 체험 ──
    page.goto(BASE + '/site/#/login', wait_until='networkidle')
    page.click('#demoManagerBtn')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(800)
    check('매니저 로그인', page.inner_text('#userName') == '박매니저' and page.inner_text('#userRole') == '매니저')
    check('매니저 권한 배너', page.is_visible('#roleBanner'))
    kpi = page.inner_text('#kpiGrid')
    check('매니저 순수익 마스킹', '•••원' in kpi and '34,598,000원' in kpi)
    check('매니저 마진 마스킹', '•••%' in kpi)
    check('매니저 PDF 버튼 숨김', not page.is_visible('.topbar [data-act="print-report"]'))
    check('매니저 경영진단 잠금', page.eval_on_selector_all('.card-lock', 'e=>e.length') >= 2)

    page.click('.nav [data-nav="daily"]')
    page.wait_for_timeout(500)
    check('매니저 일일 순수익 마스킹', '•••원' in page.inner_text('#sumNet') and '•••원' in page.inner_text('#sumNet2'))

    page.click('.nav [data-nav="payroll"]')
    page.wait_for_timeout(500)
    check('매니저 급여 금액 마스킹', '•••' in page.inner_text('#payrollSummary'))
    check('매니저 급여 읽기전용 안내', page.is_visible('#lockbar-view-payroll'))
    check('매니저 직원 추가 숨김', not page.is_visible('#view-payroll [data-act="add-staff"]'))

    page.click('.nav [data-nav="costs"]')
    page.wait_for_timeout(500)
    check('매니저 고정비 마스킹', '•••원' in page.inner_text('#fixedList'))
    check('매니저 고정비 입력 폼 숨김', not page.is_visible('#fixedForm'))

    page.click('.nav [data-nav="settings"]')
    page.wait_for_timeout(300)
    check('매니저 설정 접근 차단', page.is_visible('#siteModal.show') and '사장님만' in page.inner_text('#smTitle'))
    check('설정 화면 전환 안 됨', page.inner_text('#pageTitle') != '설정 · 백업')
    page.click('#smActions .btn')
    page.wait_for_timeout(200)

    check('매니저 대시보드 가로 넘침 0', overflow(page) <= 0, overflow(page))

    # 새로고침 후 세션 유지
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    check('새로고침 후 매니저 세션 유지', page.inner_text('#userRole') == '매니저' and not page.evaluate("document.body.classList.contains('site-locked')"))

    # ── 기본 데모(/) ──
    ctx2 = browser.new_context(viewport={'width': 1440, 'height': 900})
    p2 = ctx2.new_page()
    attach(p2)
    p2.goto(BASE + '/', wait_until='networkidle')
    p2.wait_for_timeout(500)
    check('기본 데모 로드', p2.is_visible('#view-dashboard'))
    p2.click('.nav [data-nav="inventory"]')
    p2.wait_for_timeout(400)
    check('기본 데모 단가 CSV 버튼', p2.is_visible('[data-act="price-csv"]'))
    p2.click('[data-act="add-item"]')
    p2.wait_for_selector('#iCostMode', timeout=5000)
    p2.fill('#iTotal', '30000')
    p2.fill('#iSpecQty', '1')
    p2.select_option('#iSpecUnit', 'kg')
    p2.fill('#iName', '테스트 원두')
    p2.wait_for_timeout(120)
    check('기본 데모 신규 품목 1kg→g 단가 30', p2.input_value('#iCost') == '30', p2.input_value('#iCost'))
    p2.click('#modalActions .btn.primary')
    p2.wait_for_timeout(400)
    check('기본 데모 품목 저장', '테스트 원두' in p2.inner_text('#view-inventory'))
    p2.click('[data-act="price-csv"]')
    p2.wait_for_selector('#csvDrop', timeout=5000)
    p2.click('#csvDemoBtn')
    p2.wait_for_selector('.csv-preview tbody tr', timeout=5000)
    p2.click('#csvApply')
    p2.wait_for_timeout(500)
    check('기본 데모 CSV 적용', '2.6원' in p2.inner_text('[data-item="iv-milk"]'))
    p2.click('#toastAction')
    p2.wait_for_timeout(500)
    check('기본 데모 CSV 되돌리기', '2.05원' in p2.inner_text('[data-item="iv-milk"]'))
    check('기본 데모 가로 넘침 0', overflow(p2) <= 0, overflow(p2))
    ctx2.close()

    # ───────────────────────── 모바일 390 ─────────────────────────
    ctx3 = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    m = ctx3.new_page()
    attach(m)
    m.goto(BASE + '/site/', wait_until='networkidle')
    m.wait_for_timeout(300)
    check('모바일 랜딩 가로 넘침 0', overflow(m) <= 0, overflow(m))
    check('모바일 메뉴 버튼', m.is_visible('#ldMenuBtn'))
    m.click('#ldMenuBtn')
    m.wait_for_timeout(200)
    check('모바일 메뉴 열림', m.is_visible('#ldMobile'))
    m.click('#ldMobile [data-go="login"]')
    m.wait_for_timeout(400)
    check('모바일 로그인 화면', m.is_visible('#authPage'))
    check('모바일 로그인 가로 넘침 0', overflow(m) <= 0, overflow(m))
    m.click('#demoOwnerBtn')
    m.wait_for_load_state('networkidle')
    m.wait_for_timeout(800)
    check('모바일 대시보드', m.is_visible('#view-dashboard'))
    check('모바일 하단 메뉴', m.is_visible('.bottom-nav'))
    check('모바일 앱 가로 넘침 0', overflow(m) <= 0, overflow(m))
    check('모바일 아바타 표시', m.is_visible('#userAva'))
    m.click('.bottom-nav [data-act="open-drawer"]')
    m.wait_for_timeout(400)
    check('모바일 드로어 계정 카드', m.is_visible('#sideUser'))
    shot(m, '/workspace/downloads/test-client-cafe-settlement/site-mobile-drawer.png')
    m.mouse.click(360, 420)
    m.wait_for_timeout(500)
    m.click('.bottom-nav [data-nav="inventory"]')
    m.wait_for_timeout(400)
    check('모바일 재고 화면 넘침 0', overflow(m) <= 0, overflow(m))
    ctx3.close()

    browser.close()

print('\n=== 결과 ===')
failed = [r for r in results if not r[1]]
print('통과 %d / %d' % (len(results) - len(failed), len(results)))
if failed:
    for name, _, detail in failed:
        print('FAIL:', name, detail)
print('콘솔/페이지 에러:', len(errors))
for e in errors[:20]:
    print(' -', e)
sys.exit(0 if not failed and not errors else 1)
