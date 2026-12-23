"""Real Chromium desktop/mobile workflow; no provider or production calls."""
import os
import subprocess
import time
from pathlib import Path
import requests
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=root/'qa_artifacts';out.mkdir(exist_ok=True)
env={**os.environ,'HOST_PASSWORD':'test-host-password','PUBLIC_URL':'http://127.0.0.1:8765','PORT':'8765','DATA_DIR':'','STORE_ROUNDS':'0'}
proc=subprocess.Popen(['python','server.py'],cwd=root,env=env)
try:
    for _ in range(60):
        try:
            if requests.get('http://127.0.0.1:8765/healthz',timeout=1).ok:break
        except requests.RequestException:pass
        time.sleep(.25)
    with sync_playwright() as p:
        browser=p.chromium.launch()
        faculty=browser.new_context(viewport={'width':1440,'height':1000})
        host=faculty.new_page();errors=[]
        host.on('pageerror',lambda e:errors.append(str(e)))
        host.goto('http://127.0.0.1:8765/host')
        host.locator('#password').fill('test-host-password')
        host.locator('#loginForm button').click()
        expect(host.locator('#faculty')).to_be_visible(timeout=10000)
        expect(host.locator('#character option')).to_have_count(6)
        host.locator('#character').select_option('5')
        host.locator('#prepareForm button').click()
        expect(host.locator('#title')).to_have_text('RRT RN')
        host.locator('[data-op=start]').click()
        expect(host.locator('#phase')).to_have_text('live')
        phone=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        a=phone.new_page();a.on('pageerror',lambda e:errors.append(str(e)))
        a.goto('http://127.0.0.1:8765/')
        expect(a.locator('#audience')).to_be_visible()
        expect(a.locator('#dialNumber')).to_have_text('Not rated')
        a.locator('#dial').focus();a.keyboard.press('End')
        expect(a.locator('#ratingStatus')).to_contain_text('Saved: 100',timeout=10000)
        rect=a.locator('#dial').bounding_box()
        a.touchscreen.tap(rect['x']+rect['width']/2,rect['y']+rect['width']*30/340)
        expect(a.locator('#ratingStatus')).to_contain_text('Saved: 50',timeout=10000)
        a.locator('#dial').focus();a.keyboard.press('End')
        expect(a.locator('#ratingStatus')).to_contain_text('Saved: 100',timeout=10000)
        a.screenshot(path=str(out/'mobile-dial.png'),full_page=True)
        assert a.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Phone horizontal overflow'
        screen=browser.new_context(viewport={'width':1920,'height':1080}).new_page()
        screen.goto('http://127.0.0.1:8765/screen')
        expect(screen.locator('#average')).to_contain_text('100.0',timeout=10000)
        expect(screen.locator('#graphPanel')).to_be_hidden()
        expect(screen.locator('#tt-characters button')).to_have_count(6)
        expect(screen.locator('#tt-tab-bot')).to_have_attribute('aria-selected','true')
        screen.locator('#tt-tab-qr').click()
        expect(screen.locator('#tt-join')).to_be_visible()
        screen.locator('#tt-tab-bot').click()
        expect(screen.locator('#transcriptPanel')).to_be_visible()
        screen.screenshot(path=str(out/'approved-layout-projector.png'),full_page=True)
        def assert_projector_fits(width,height):
            assert screen.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Projector horizontal overflow'
            footer=screen.locator('#tt-footer').bounding_box()
            assert footer['y']+footer['height'] <= height, f'Dashboard requires vertical scrolling at {width}x{height}'
            assert screen.evaluate('document.documentElement.scrollHeight <= innerHeight'), 'Projector page overflow'
        for width,height in [(1280,720),(1366,768),(1920,1080)]:
            screen.set_viewport_size({'width':width,'height':height})
            for tab in ['bot','qr']:
                screen.locator('#tt-tab-'+tab).click()
                assert_projector_fits(width,height)
            screen.locator('#tt-tab-bot').click()
            # Stress only the DOM fixture; never submit synthetic workshop data.
            screen.evaluate("""() => {
                const pane=document.getElementById('transcript');
                for(let i=0;i<60;i++){
                    const row=document.createElement('p');
                    row.dataset.layoutFixture='true';
                    row.textContent='Long conversation layout regression fixture '.repeat(8);
                    pane.append(row);
                }
            }""")
            assert_projector_fits(width,height)
            assert screen.locator('#transcript').evaluate('(el) => el.scrollHeight > el.clientHeight'), 'Long transcript must scroll inside Bot Window'
            screen.screenshot(path=str(out/f'projector-long-chat-{width}x{height}.png'))
            screen.evaluate("document.querySelectorAll('[data-layout-fixture]').forEach(el => el.remove())")
        screen.set_viewport_size({'width':1920,'height':1080})
        a.locator('#tt-audience-gallery').click()
        a.locator('#comment').fill('Specific perspective invitation.')
        a.locator('#commentForm button').click()
        a.locator('#tt-audience-meter').click()
        expect(host.locator('#queue')).to_contain_text('Specific perspective invitation.',timeout=10000)
        host.get_by_text('Faculty notes, moderation, and history',exact=True).click()
        host.locator('[data-status=approved]').click()
        expect(screen.locator('#comments')).to_contain_text('Specific perspective invitation.',timeout=10000)
        host.locator('#chatText').fill('What were you noticing?')
        host.locator('#chatForm button').click()
        expect(host.locator('.transcriptEntry')).to_have_count(3,timeout=10000)
        host.locator('[data-op=pause]').click()
        expect(a.locator('#dial')).to_have_attribute('aria-disabled','true',timeout=10000)
        host.locator('[data-op=resume]').click()
        expect(a.locator('#dial')).to_have_attribute('aria-disabled','false',timeout=10000)
        host.locator('[data-op=end]').click()
        host.locator('[data-op=reveal_graph]').click()
        expect(screen.locator('#graphPanel')).to_be_visible(timeout=10000)
        expect(screen.locator('#graph svg')).to_be_visible()
        screen.screenshot(path=str(out/'projector-timeline.png'),full_page=True)
        host.screenshot(path=str(out/'faculty-controls.png'),full_page=True)
        host.locator('[data-op=complete]').click()
        host.locator('#character').select_option('0')
        host.locator('#prepareForm button').click()
        expect(a.locator('#title')).to_have_text('Nephrologist',timeout=10000)
        expect(a.locator('#dialNumber')).to_have_text('Not rated')
        expect(a.locator('#graphPanel')).to_be_hidden()
        assert not errors,errors
        browser.close()
    print('PASS: real desktop/mobile sign-in, six characters, start, keyboard dial, persistence acknowledgement, projector aggregate, graph gating, moderation, chat, pause/resume, graph reveal, completion and reset.')
finally:
    proc.terminate();proc.wait(timeout=10)
