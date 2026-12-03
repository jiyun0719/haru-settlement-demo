#!/usr/bin/env python3
"""하루정산 PRO 정적 빌드

입력: site-src/app-base.html   (원본 카페 ERP 앱 · 손대지 않은 기준본)
출력:
  index.html        — 기본 데모 + 단가 도구(구매가 계산 · CSV 일괄 등록)
  site/index.html   — 정식 사이트(랜딩 · 로그인 · 권한) + 단가 도구

두 출력 모두 같은 price-tools.js를 쓰므로 단가 기능이 동일하게 동작한다.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'site-src')


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def must_replace(text, old, new, count=1, label=''):
    found = text.count(old)
    if found != count:
        raise SystemExit('anchor mismatch (%s): expected %d, found %d\n%r' % (label, count, found, old[:120]))
    return text.replace(old, new, count)


FAVICON = ("<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%234B5BD7'/%3E%3Cpath d='M10 7h12v18l-3-2-3 2-3-2-3 2V7z' fill='none' stroke='white' stroke-width='2' stroke-linejoin='round'/%3E%3Cpath d='M13 12h6M13 16h4' stroke='white' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E\">")

def root_html(base):
    base = must_replace(base, '</head>', FAVICON + '\n</head>', label='favicon')
    price = read('price-tools.js')
    assert '</body>' in base
    return base.replace('</body>', '<script>\n' + price + '\n</script>\n</body>', 1)


USER_CHIP = '''        <div class="user-menu" id="userMenu">
          <button type="button" class="user-btn" id="userBtn" aria-haspopup="menu" aria-expanded="false" aria-label="계정 메뉴">
            <span class="user-ava" id="userAva">김</span>
            <span class="user-meta"><span class="user-name" id="userName">김대표</span><span class="user-role" id="userRole">사장님</span></span>
            <svg class="user-chev"><use href="#i-down"/></svg>
          </button>
          <div class="user-pop" id="userPop" hidden role="menu">
            <div class="user-pop-head"><div class="n" id="popName">김대표</div><div class="e" id="popEmail">owner@haru.demo</div></div>
            <div class="user-pop-store"><svg><use href="#i-receipt"/></svg><span id="popStore">달빛 카페 강남점</span><span class="badge brand" id="popPlan">PRO</span></div>
            <div class="user-pop-sep"></div>
            <button type="button" class="user-pop-item" data-act="switch-account" role="menuitem"><svg><use href="#i-users"/></svg>계정 전환</button>
            <button type="button" class="user-pop-item danger" data-act="site-logout" role="menuitem"><svg><use href="#i-logout"/></svg>로그아웃</button>
          </div>
        </div>
'''

SIDE_USER = '''    <div class="side-user" id="sideUser">
      <span class="user-ava" id="sideAva">김</span>
      <div class="m"><div class="n" id="sideName">김대표</div><div class="r" id="sideRole">사장님 · 달빛 카페</div></div>
      <button type="button" class="side-logout" data-act="site-logout" aria-label="로그아웃" title="로그아웃"><svg><use href="#i-logout"/></svg></button>
    </div>
'''


def site_html(base):
    landing = read('landing.html')
    pre = read('pre.js')
    css = read('site.css')
    site_js = read('site.js')
    price = read('price-tools.js')

    s = must_replace(base, '</head>', FAVICON + '\n</head>', label='favicon site')

    # 1) 인증 전에는 앱을 숨긴다
    s = must_replace(s, '<body>', '<body class="site-locked">', label='body')

    # 2) 사이트 CSS
    s = must_replace(
        s,
        FAVICON + '\n</head>',
        FAVICON + '\n<style id="haruSiteCss">\n' + css + '\n</style>\n</head>',
        label='head css',
    )

    # 3) 세션/스토리지 부트스트랩
    s = must_replace(
        s,
        '<body class="site-locked">',
        '<body class="site-locked">\n' + pre,
        label='pre script',
    )

    # 4) 랜딩·인증 마크업 (아이콘 스프라이트 뒤, 앱 앞)
    s = must_replace(s, '</defs>\n</svg>\n\n<div class="app">', '</defs>\n</svg>\n\n' + landing + '\n<div class="app">', label='landing')

    # 5) 매장별 저장 키 (데이터 어댑터)
    s = must_replace(
        s,
        "const STORAGE_KEY = 'cafeSettlement.v1';",
        "const STORAGE_KEY = (window.HaruStore && window.HaruStore.key) || 'cafeSettlement.v1';",
        label='storage key',
    )
    s = must_replace(
        s,
        '    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));',
        '    if (window.HaruStore) window.HaruStore.save(JSON.stringify(serialize())); else localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));',
        count=1,
        label='persist',
    )
    s = must_replace(
        s,
        '  try{ raw = localStorage.getItem(STORAGE_KEY); }catch(e){}',
        '  try{ raw = window.HaruStore ? window.HaruStore.load() : localStorage.getItem(STORAGE_KEY); }catch(e){}',
        label='load',
    )

    s = must_replace(
        s,
        '    try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize())); }catch(e){}',
        '    try{ if (window.HaruStore) window.HaruStore.save(JSON.stringify(serialize())); else localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize())); }catch(e){}',
        label='sync persist',
    )

    # 5-1) '내 매장으로 시작' 해도 가입한 매장명은 유지
    s = must_replace(
        s,
        '    state = defaultState();\n    ui.month = monthOf(todayISO()); ui.date = todayISO(); ui.bannerHidden = true;',
        '    const __prevStoreName = (state && state.store && state.store.name) || \'\';\n    state = defaultState();\n    if (__prevStoreName) state.store.name = __prevStoreName;\n    ui.month = monthOf(todayISO()); ui.date = todayISO(); ui.bannerHidden = true;',
        label='start-own store name',
    )

    # 6) 렌더 훅 (권한 마스킹 갱신)
    s = must_replace(
        s,
        "  else if (name === 'settings') renderSettings();\n}",
        "  else if (name === 'settings') renderSettings();\n  try{ if (window.HaruSite && HaruSite.afterRender) HaruSite.afterRender(name); }catch(e){}\n}",
        label='renderView hook',
    )
    s = must_replace(
        s,
        '  renderCalendar(m);\n  renderRecent(m);\n  renderMonthSelect();\n  updatePageSub();\n  renderAlertBadges();\n}',
        '  renderCalendar(m);\n  renderRecent(m);\n  renderMonthSelect();\n  updatePageSub();\n  renderAlertBadges();\n  try{ if (window.HaruSite && HaruSite.afterRender) HaruSite.afterRender(\'dashboard\'); }catch(e){}\n}',
        label='renderDashboard hook',
    )

    # 7) 헤더 · 사이드바 계정 UI
    s = must_replace(s, '        <div class="notif">', USER_CHIP + '        <div class="notif">', label='topbar chip')
    s = must_replace(s, '    <div class="side-foot">', SIDE_USER + '\n    <div class="side-foot">', label='sidebar user')

    # 8) 샘플 배너의 매장명을 계정 매장으로
    s = must_replace(s, '<b>달빛 카페 · 2026년 10–11월</b>', '<b id="sampleBannerName">달빛 카페 · 2026년 10–11월</b>', label='sample banner')

    # 9) 단가 도구 + 사이트 컨트롤러
    tail = '<script>\n' + price + '\n</script>\n<script>\n' + site_js + '\n</script>\n</body>'
    s = must_replace(s, '</body>', tail, label='tail scripts')

    return s


def patch_app(s):
    s = must_replace(
        s,
        "'<td class=\"r\">'+fmt(num(i.unitCost))+'원</td>'",
        "'<td class=\"r\">'+(window.fmtUnit?fmtUnit(num(i.unitCost)):fmt(num(i.unitCost)))+'원</td>'",
        label='unit cost cell',
    )
    s = must_replace(
        s,
        "fmt(i.unitCost)+'원/'+esc(i.unit)",
        "(window.fmtUnit?fmtUnit(i.unitCost):fmt(i.unitCost))+'원/'+esc(i.unit)",
        label='unit cost option',
    )
    return s


def main():
    base = patch_app(read('app-base.html'))
    root = root_html(base)
    site = site_html(base)

    with open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(root)
    os.makedirs(os.path.join(HERE, 'site'), exist_ok=True)
    with open(os.path.join(HERE, 'site', 'index.html'), 'w', encoding='utf-8') as f:
        f.write(site)

    print('index.html       %8d bytes' % len(root.encode('utf-8')))
    print('site/index.html  %8d bytes' % len(site.encode('utf-8')))


if __name__ == '__main__':
    main()
