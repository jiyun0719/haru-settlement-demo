"""인증·랜딩 모달·회원가입 흐름 검증"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765'
results, errors = [], []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + ' · ' + name + ((' · ' + str(detail)) if detail and not cond else ''))


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))

    page.goto(BASE + '/site/', wait_until='networkidle')

    # 약관 · 개인정보 · 도입 문의 모달 (랜딩 위에서)
    page.click('.ld-foot [data-doc="terms"]')
    page.wait_for_selector('#siteModal.show')
    check('이용약관 모달', '제1조' in page.inner_text('#smBody'))
    page.click('#smActions .btn')
    page.wait_for_timeout(200)

    page.click('.ld-foot [data-doc="privacy"]')
    page.wait_for_selector('#siteModal.show')
    check('개인정보처리방침 모달', '수집하는 정보' in page.inner_text('#smBody'))
    page.keyboard.press('Escape')
    page.wait_for_timeout(200)
    check('ESC로 모달 닫힘', not page.is_visible('#siteModal.show'))

    page.click('.ld-navlinks [data-contact]')
    page.wait_for_selector('#contactForm')
    page.fill('#contactForm [name="store"]', '달빛 카페 2호점')
    page.fill('#contactForm [name="name"]', '김지윤')
    page.fill('#contactForm [name="contact"]', '010-0000-0000')
    page.click('#contactForm button[type="submit"]')
    page.wait_for_timeout(300)
    check('도입 문의 접수 화면', '확인했어요' in page.inner_text('#smBody'))
    page.click('#smActions .btn')
    page.wait_for_timeout(200)

    # 로그인 오류
    page.goto(BASE + '/site/#/login', wait_until='networkidle')
    page.fill('#loginEmail', 'nobody@haru.demo')
    page.fill('#loginPw', 'whatever')
    page.click('#loginSubmit')
    page.wait_for_timeout(400)
    check('없는 계정 안내', '가입된 계정이 없어요' in page.inner_text('#loginErr'))

    page.fill('#loginEmail', 'owner@haru.demo')
    page.fill('#loginPw', 'wrong-pass')
    page.click('#loginSubmit')
    page.wait_for_timeout(600)
    check('비밀번호 불일치 안내', '비밀번호가 맞지 않아요' in page.inner_text('#loginErr'))

    # 비밀번호 찾기 안내
    page.click('[data-forgot]')
    page.wait_for_selector('#siteModal.show')
    check('비밀번호 찾기 안내', 'demo1234' in page.inner_text('#smBody'))
    page.click('#smActions .btn')
    page.wait_for_timeout(200)

    # 비밀번호 보기 토글
    page.click('[data-eye="loginPw"]')
    check('비밀번호 보기 토글', page.get_attribute('#loginPw', 'type') == 'text')
    page.click('[data-eye="loginPw"]')

    # 회원가입 유효성
    page.click('#tabSignup')
    page.wait_for_timeout(300)
    page.fill('#signupStore', '지윤 카페')
    page.fill('#signupName', '김지윤')
    page.fill('#signupEmail', 'jiyun@mycafe.kr')
    page.fill('#signupPw', '1234')
    page.click('#signupSubmit')
    page.wait_for_timeout(300)
    check('짧은 비밀번호 안내', '8자 이상' in page.inner_text('#signupPwErr'))

    page.fill('#signupPw', 'mycafe2026')
    page.click('#signupSubmit')
    page.wait_for_timeout(300)
    check('약관 동의 안내', '동의해 주세요' in page.inner_text('#signupErr'))

    page.check('#signupTerms')
    page.click('#signupSubmit')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(900)
    check('회원가입 후 대시보드', page.is_visible('#view-dashboard'))
    check('가입 매장명 반영', page.inner_text('#sideStoreName') == '지윤 카페', page.inner_text('#sideStoreName'))
    check('가입자 이름·직책', page.inner_text('#userName') == '김지윤' and page.inner_text('#userRole') == '사장님')
    check('예시 데이터 배너 매장명', '지윤 카페' in page.inner_text('#sampleBannerName'))
    check('신규 매장 데이터 시드', '34,598,000원' in page.inner_text('#kpiGrid'))
    check('상단 매장명', page.inner_text('#sideStoreName') == '지윤 카페')

    # 빈 장부로 시작해도 매장명 유지
    page.click('[data-act="start-own"]')
    page.wait_for_timeout(300)
    page.click('#modalActions .btn.primary')
    page.wait_for_timeout(600)
    check('빈 장부 시작 후 매장명 유지', page.inner_text('#sideStoreName') == '지윤 카페', page.inner_text('#sideStoreName'))
    page.click('#toastAction')
    page.wait_for_timeout(500)

    # 세션 있는 상태에서 로그인 화면 → 안내 + 대시보드 복귀
    page.goto(BASE + '/site/#/login', wait_until='networkidle')
    page.wait_for_timeout(400)
    check('로그인 상태 안내', page.is_visible('#authSessionNote'))
    page.click('#authSessionNote [data-go="app"]')
    page.wait_for_timeout(400)
    check('대시보드로 복귀', page.is_visible('#view-dashboard'))

    # 계정 전환(사장님 → 매니저) 후 원래 매장 유지
    page.click('#userBtn')
    page.click('[data-act="switch-account"]')
    page.wait_for_timeout(400)
    check('계정 전환 = 로그인 화면', page.is_visible('#authPage'))
    page.click('#demoManagerBtn')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(800)
    check('전환 후 매니저', page.inner_text('#userRole') == '매니저')
    check('전환 후 매장', page.inner_text('#sideStoreName') == '달빛 카페 강남점')

    # 중복 이메일
    page.goto(BASE + '/site/#/signup', wait_until='networkidle')
    page.fill('#signupStore', '테스트 카페')
    page.fill('#signupName', '테스트')
    page.fill('#signupEmail', 'owner@haru.demo')
    page.fill('#signupPw', 'test12345')
    page.check('#signupTerms')
    page.click('#signupSubmit')
    page.wait_for_timeout(400)
    check('중복 이메일 안내', '이미 가입된 이메일' in page.inner_text('#signupEmailErr'))

    ctx.close()
    b.close()

print('\n=== 결과 ===')
failed = [r for r in results if not r[1]]
print('통과 %d / %d' % (len(results) - len(failed), len(results)))
for name, _, detail in failed:
    print('FAIL:', name, detail)
print('콘솔/페이지 에러:', len(errors))
for e in errors[:10]:
    print(' -', e)
sys.exit(0 if not failed and not errors else 1)
