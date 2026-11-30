"""Real Firefox integration test in a disposable profile. Requires Selenium.
Run from the OUTROS workspace: python hanbridge/tests/firefox_smoke.py
Only synthetic test phrases are sent to the translation provider.
"""
import functools
import http.server
import json
import os
from pathlib import Path
import sys
import threading
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = ROOT.parent
sys.path.insert(0, str(WORKSPACE / '.deps' / 'hanbridge-test'))
os.environ['SE_CACHE_PATH'] = str(WORKSPACE / '.deps' / 'selenium-cache')
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.support.ui import WebDriverWait

sys.stdout.reconfigure(encoding='utf-8')
ARTIFACTS = ROOT / 'test-results'
ARTIFACTS.mkdir(exist_ok=True)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT / 'tests')))
threading.Thread(target=server.serve_forever, daemon=True).start()
options = Options()
options.binary_location = r'C:\Program Files\Mozilla Firefox\firefox.exe'
options.add_argument('-headless')
options.set_preference('browser.shell.checkDefaultBrowser', False)
options.set_preference('browser.startup.homepage_override.mstone', 'ignore')
service = Service(log_output=str(ARTIFACTS / 'geckodriver.log'), service_args=['--allow-system-access'])
driver = None
checks = []
def check(name, condition):
    if not condition:
        raise AssertionError(name)
    checks.append(name)
    print('PASS:', name, flush=True)

try:
    driver = webdriver.Firefox(options=options, service=service)
    driver.set_script_timeout(80)
    driver.set_window_size(1100, 860)
    addon_id = driver.install_addon(str(ROOT / 'extension'), temporary=True)
    check('Firefox accepts the production manifest', addon_id == 'hanbridge@local.extension')
    driver.set_context('chrome')
    uuid = driver.execute_script("return JSON.parse(Services.prefs.getStringPref('extensions.webextensions.uuids'))[arguments[0]]", addon_id)
    driver.set_context('content')
    driver.get(f'http://127.0.0.1:{server.server_port}/fixture.html')
    content_handle = driver.current_window_handle
    # Grant activeTab in this disposable test profile, equivalent to invoking the action.
    driver.set_context('chrome')
    driver.execute_script("WebExtensionPolicy.getByID(arguments[0]).extension.tabManager.addActiveTabPermission(gBrowser.selectedTab)", addon_id)
    driver.set_context('content')
    driver.switch_to.new_window('tab')
    driver.get(f'moz-extension://{uuid}/popup.html')
    extension_handle = driver.current_window_handle
    target_id = driver.execute_async_script("const done=arguments[0]; browser.tabs.query({}).then(t=>done(t.find(x=>x.url?.startsWith('http://127.0.0.1:')).id));")
    def send(message):
        driver.switch_to.window(extension_handle)
        return driver.execute_async_script("const [msg,done]=arguments; browser.runtime.sendMessage(msg).then(done,e=>done({ok:false,error:e.message}));", message)
    reply = send({'type': 'hanbridge:diagnostic'})
    check('Live Google translation returns English', reply.get('ok') and 'Chinese' in reply.get('text', ''))
    driver.find_element(By.ID, 'text').send_keys('学习')
    driver.find_element(By.ID, 'translate').click()
    WebDriverWait(driver, 30).until(lambda d: d.find_element(By.ID, 'result').is_displayed())
    check('Popup translates a typed Chinese word', bool(driver.find_element(By.ID, 'result').text))
    driver.save_screenshot(str(ARTIFACTS / 'popup.png'))
    reply = send({'type': 'hanbridge:action', 'command': 'page', 'tabId': target_id})
    check('Page translation starts through the extension background', reply.get('ok'))
    driver.switch_to.window(content_handle)
    panel_script = "return document.getElementById('hanbridge-panel')?.shadowRoot.querySelector('.status')?.textContent || ''"
    WebDriverWait(driver, 10).until(lambda d: d.execute_script("return !!document.getElementById('hanbridge-panel')"))
    driver.execute_script("document.getElementById('hanbridge-panel').shadowRoot.querySelector('.close').click()")
    check('Close button actually hides the panel while translation runs', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
    WebDriverWait(driver, 60).until(lambda d: 'Concluído:' in d.execute_script(panel_script) or 'preservado' in d.execute_script(panel_script))
    status = driver.execute_script(panel_script)
    check('Page translation completes without provider errors', 'Concluído:' in status)
    check('Completion does not reopen a dismissed panel', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
    texts = driver.execute_script("return Object.fromEntries([...document.querySelectorAll('[id]')].filter(e=>e.id!=='hanbridge-panel').map(e=>[e.id,e.textContent]))")
    check('Simplified Chinese translates to English', 'Chinese' in texts['simplified'])
    check('Traditional Chinese translates to English', 'test' in texts['traditional'].lower())
    check('English remains untouched', texts['english'] == 'This text must remain unchanged.')
    check('Form and editable content stays private', texts['input'] == '私人消息' and texts['editable'] == '私人编辑')
    check('Code and hidden content stays untouched', texts['code'] == '中文代码' and texts['hidden'] == '隐藏文字' and texts['hidden-child'] == '隐藏的子节点')
    check('Surrounding whitespace is preserved', texts['spacing'].startswith('  ') and texts['spacing'].endswith('  '))
    check('Links remain functional DOM elements', driver.find_element(By.ID, 'link').get_attribute('href').endswith('#example'))
    driver.save_screenshot(str(ARTIFACTS / 'page-translated.png'))
    reply = send({'type': 'hanbridge:action', 'command': 'panel', 'tabId': target_id})
    driver.switch_to.window(content_handle)
    check('Panel can be reopened explicitly without restarting translation', reply.get('ok') and driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") != 'none')
    # Enable dynamic translation after the first pass has completed.
    driver.execute_script("document.getElementById('hanbridge-panel').shadowRoot.querySelector('input').click(); const p=document.createElement('p'); p.id='added'; p.textContent='我喜欢阅读。'; document.body.append(p);")
    WebDriverWait(driver, 40).until(lambda d: d.find_element(By.ID, 'added').text != '我喜欢阅读。')
    check('New text translates when the dynamic option is enabled', True)
    # Restoration must not overwrite updates made by the website itself.
    driver.execute_script("document.getElementById('simplified').textContent='Updated by the website';")
    reply = send({'type': 'hanbridge:action', 'command': 'restore', 'tabId': target_id})
    check('Restore action succeeds', reply.get('ok'))
    driver.switch_to.window(content_handle)
    check('Original traditional text is restored', driver.find_element(By.ID, 'traditional').text == '這是一個測試。')
    check('Website updates are preserved on restore', driver.find_element(By.ID, 'simplified').text == 'Updated by the website')
    check('Dynamically translated text is restored', driver.find_element(By.ID, 'added').text == '我喜欢阅读。')
    # Selection is shown as text in the panel, without modifying the page.
    driver.switch_to.window(extension_handle)
    reply = driver.execute_async_script("const [id,done]=arguments; browser.tabs.sendMessage(id,{type:'hanbridge:command',command:'selection',text:'你好，世界！'},{frameId:0}).then(done);", target_id)
    driver.switch_to.window(content_handle)
    WebDriverWait(driver, 30).until(lambda d: 'Tradução da seleção' in d.execute_script(panel_script))
    output = driver.execute_script("return document.getElementById('hanbridge-panel').shadowRoot.querySelector('.result').textContent")
    check('Selected text is translated in an overlay', 'world' in output.lower())
    check('Selection does not replace original page text', driver.find_element(By.ID, 'heading').text == '你好，世界！')
    driver.save_screenshot(str(ARTIFACTS / 'selection.png'))
    # Exercise the real context menu in a fresh tab with no activeTab grant from the test.
    driver.switch_to.new_window('tab')
    driver.get(f'http://127.0.0.1:{server.server_port}/fixture.html?context-menu')
    ActionChains(driver).context_click(driver.find_element(By.ID, 'heading')).perform()
    driver.set_context('chrome')
    WebDriverWait(driver, 10).until(lambda d: d.execute_script("return [...document.querySelectorAll('menuitem')].some(x=>x.getAttribute('label')==='Traduzir página: chinês → inglês')"))
    check('Right-click menu contains the translation action', True)
    driver.execute_script("[...document.querySelectorAll('menuitem')].find(x=>x.getAttribute('label')==='Traduzir página: chinês → inglês').doCommand(); document.getElementById('contentAreaContextMenu').hidePopup();")
    driver.set_context('content')
    WebDriverWait(driver, 40).until(lambda d: 'Concluído:' in d.execute_script(panel_script))
    check('Right-click action grants access and translates the page', 'Chinese' in driver.find_element(By.ID, 'simplified').text)
    # Internal pages must produce a visible, actionable refusal.
    driver.switch_to.new_window('tab')
    driver.get('about:config')
    driver.set_context('chrome')
    driver.execute_script("WebExtensionPolicy.getByID(arguments[0]).extension.tabManager.addActiveTabPermission(gBrowser.selectedTab)", addon_id)
    driver.set_context('content')
    driver.switch_to.window(extension_handle)
    restricted_id = driver.execute_async_script("const done=arguments[0]; browser.tabs.query({}).then(t=>done(t.find(x=>x.url==='about:config').id));")
    reply = send({'type': 'hanbridge:action', 'command': 'page', 'tabId': restricted_id})
    print('Restricted-page response:', json.dumps(reply, ensure_ascii=True), flush=True)
    check('Restricted pages return a clear error', not reply.get('ok') and 'não permite' in reply.get('error', ''))
    # Deterministic DOM regressions in real Firefox, with synthetic provider responses.
    # Evaluate the unchanged production content script in a separate fixture tab.
    driver.switch_to.new_window('tab')
    driver.get(f'http://127.0.0.1:{server.server_port}/fixture.html?regression')
    driver.execute_script("""
      document.body.replaceChildren();
      for (let i=0;i<30;i++) {
        const comment=document.createElement('ytd-comment-thread-renderer');
        const p=document.createElement('p'); p.id='comment-'+i;
        p.textContent=i===0?'龘':i===1?'过长':`评论${i}`;
        comment.append(p); document.body.append(comment);
      }
      window.providerCalls=[];
      window.browser={runtime:{
        onMessage:{addListener(fn){window.command=fn;}},
        async sendMessage(msg){
          window.providerCalls.push(msg.text);
          await new Promise(r=>setTimeout(r,150));
          if(msg.text==='过长') return {ok:false,code:'TOO_LONG',error:'Trecho longo'};
          return {ok:true,text:msg.text.replace('评论','Comment ')};
        }
      }};
    """)
    driver.execute_script((ROOT / 'extension' / 'content.js').read_text(encoding='utf-8'))
    driver.execute_script("window.command({type:'hanbridge:command',command:'page'})")
    driver.execute_script("document.getElementById('hanbridge-panel').shadowRoot.querySelector('.close').click()")
    WebDriverWait(driver, 15).until(lambda d: 'Concluído:' in d.execute_script(panel_script))
    check('Unchanged username and one invalid fragment do not halt subsequent comments', driver.find_element(By.ID,'comment-29').text == 'Comment 29' and driver.find_element(By.ID,'comment-0').text == '龘')
    summary = driver.execute_script(panel_script)
    check('Unchanged and skipped fragments are counted accurately', '28 trechos em inglês' in summary and '1 mantido(s)' in summary and '1 trecho(s) não puderam' in summary)
    check('Dismissed panel stays hidden through all comment updates', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
    driver.execute_script("window.command({type:'hanbridge:command',command:'panel'}); document.getElementById('hanbridge-panel').shadowRoot.querySelector('input').click(); document.getElementById('hanbridge-panel').shadowRoot.querySelector('.close').click(); const p=document.createElement('p'); p.id='late-comment'; p.textContent='评论30'; document.body.append(p);")
    WebDriverWait(driver, 10).until(lambda d: d.find_element(By.ID,'late-comment').text == 'Comment 30')
    check('Dynamic comments translate with the panel hidden', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
    check('Unchanged usernames are not repeatedly requested by dynamic scans', driver.execute_script("return window.providerCalls.filter(x=>x==='龘').length") == 1)
    # Repeated non-Chinese mutations must not starve or continually rescan comments.
    driver.execute_script("window.noise=setInterval(()=>{const p=document.getElementById('late-comment'); p.dataset.tick=String(Date.now());},50)")
    driver.execute_script("const p=document.createElement('p'); p.id='busy-comment'; p.textContent='评论31'; document.body.append(p)")
    WebDriverWait(driver, 10).until(lambda d: d.find_element(By.ID,'busy-comment').text == 'Comment 31')
    driver.execute_script("clearInterval(window.noise); window.command({type:'hanbridge:command',command:'restore'})")
    check('Restoration works with the panel hidden', driver.find_element(By.ID,'comment-29').text == '评论29')
    check('Restore does not force the panel open', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
    # Dismiss an error panel too; a genuine service outage must still stop requests.
    driver.execute_script("browser.runtime.sendMessage=async()=>({ok:false,code:'HTTP_429',error:'Limite de consultas'}); window.command({type:'hanbridge:command',command:'page'})")
    WebDriverWait(driver, 10).until(lambda d: 'Limite de consultas' in d.execute_script(panel_script))
    driver.execute_script("document.getElementById('hanbridge-panel').shadowRoot.querySelector('.close').click()")
    check('The error panel closes too', driver.execute_script("return getComputedStyle(document.getElementById('hanbridge-panel')).display") == 'none')
finally:
    (ARTIFACTS / 'firefox-results.json').write_text(json.dumps({'checks': checks}, ensure_ascii=False, indent=2), encoding='utf-8')
    if driver:
        driver.quit()
    server.shutdown()
