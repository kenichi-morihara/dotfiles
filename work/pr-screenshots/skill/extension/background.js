// ローカルサーバー (pr_shots.py) との通信と、自動実行を受け持つ。
// - content script から直接 http://127.0.0.1 を叩くと mixed content / CORS で止まるため、拡張の権限で取りに行く
// - 30 秒ごとにサーバーを見に行き、仕事 (manifest) があれば PR をバックグラウンドのタブで開いて添付させる。
//   これで Claude はサーバーを起動するだけでよく、ユーザーはボタンを押さなくてよい
const BASE = 'http://127.0.0.1:47321'
const ALARM = 'pr-screenshots-poll'
// 拡張のファイルを変えたら上げる。サーバーはディスク上の値を manifest で返し、
// 走っている拡張の値と違えば拡張が自分を再読み込みする (chrome://extensions で ↻ を押さなくてよい)
const BUILD = '2026-12-02.2'

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

// 拡張のログをサーバーに送る。サーバーが起動していなければ捨てる
function log(message, level = 'info') {
  fetch(`${BASE}/log`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level, message: String(message) }),
  }).catch(() => {})
}

self.addEventListener('error', (event) => log(`uncaught: ${event.message}`, 'error'))
self.addEventListener('unhandledrejection', (event) => log(`unhandled: ${event.reason}`, 'error'))

async function fetchManifest() {
  const res = await fetch(`${BASE}/manifest.json`, { cache: 'no-store' })
  return res.json()
}

async function postResult(payload) {
  const res = await fetch(`${BASE}/result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return { ok: res.ok, data: await res.json() }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  ;(async () => {
    try {
      if (message.type === 'manifest') {
        sendResponse({ ok: true, data: await fetchManifest() })
      } else if (message.type === 'file') {
        const res = await fetch(`${BASE}/files/${encodeURIComponent(message.name)}`)
        if (!res.ok) throw new Error(`${message.name}: ${res.status}`)
        sendResponse({ ok: true, data: toBase64(await res.arrayBuffer()) })
      } else if (message.type === 'result') {
        sendResponse(await postResult(message.payload))
      } else if (message.type === 'kick') {
        // CLI が Chrome に `<PR URL>#pr-screenshots-run` を開かせた: そのタブで仕事をし、終わったら閉じる
        sendResponse({ ok: true })
        poll('kick', { tabId: _sender.tab.id, close: true })
      } else if (message.type === 'reload') {
        // CLI が Chrome に `https://github.com/#pr-screenshots-reload` を開かせた: タブを閉じて自分を読み込み直す
        sendResponse({ ok: true })
        await chrome.tabs.remove(_sender.tab.id).catch(() => {})
        log(`reloading extension (requested by CLI): ${BUILD}`)
        chrome.runtime.reload()
      }
    } catch (error) {
      sendResponse({ ok: false, error: String(error) })
    }
  })()
  return true
})

function waitForComplete(tabId) {
  return new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener)
        resolve()
      }
    }
    chrome.tabs.onUpdated.addListener(listener)
  })
}

function sendToTab(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (res) => {
      if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message })
      resolve(res || { ok: false, error: 'no response' })
    })
  })
}

async function poll(trigger, given) {
  let manifest
  try {
    manifest = await fetchManifest()
  } catch {
    return // サーバーが起動していない = 仕事なし
  }
  if (manifest.extension_build && manifest.extension_build !== BUILD) {
    log(`reloading extension: ${BUILD} -> ${manifest.extension_build}`)
    chrome.runtime.reload()
    return
  }
  if (manifest.mode === 'ping' || !manifest.files || manifest.files.length === 0) {
    if (given && given.close) chrome.tabs.remove(given.tabId).catch(() => {})
    return
  }
  try {
    await handle(manifest, trigger, given)
  } catch (error) {
    log(`poll failed: ${error && error.stack ? error.stack : error}`, 'error')
    await postResult({ nonce: manifest.nonce, error: `poll failed: ${error}`, images: [] }).catch(() => {})
  }
}

async function handle(manifest, trigger, given) {
  // 同じ仕事を二重に走らせない (実行中・失敗済みの nonce を覚えておく)
  const { handled = [] } = await chrome.storage.session.get('handled')
  if (handled.includes(manifest.nonce)) {
    if (given && given.close) chrome.tabs.remove(given.tabId).catch(() => {})
    return
  }
  await chrome.storage.session.set({ handled: [...handled, manifest.nonce] })
  log(`job found (${trigger}): ${manifest.pr_url}, ${manifest.files.length} files`)

  // CLI が開かせたタブ > すでに開いている同じ PR のタブ > バックグラウンドで新しく開くタブ の順に使う
  let tab
  let created = false
  let closeAfter = false
  if (given) {
    tab = await chrome.tabs.get(given.tabId)
    closeAfter = given.close
    log(`using kicked tab ${tab.id}`)
  } else {
    const [opened] = await chrome.tabs.query({ url: `${manifest.pr_url}*` })
    created = !opened
    closeAfter = created
    tab = opened || (await chrome.tabs.create({ url: manifest.pr_url, active: false }))
    log(created ? `opened background tab ${tab.id}` : `using open tab ${tab.id}`)
    if (created) await waitForComplete(tab.id)
  }
  // React で描画されるコメント欄が出るまで少し待ち、出なければ数回やり直す
  let res
  let injectError = ''
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, created ? 3000 : 500))
    // 自動で開いたタブには宣言した content script が入らないことがあるため、明示的に入れる (二重注入は content.js 側で防ぐ)
    injectError = await chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
      .then(() => '')
      .catch((e) => String(e))
    res = await sendToTab(tab.id, { type: 'run' })
    log(`attempt ${i + 1}: ${res.ok ? 'ok' : res.error}${injectError ? ` (inject: ${injectError})` : ''}`, res.ok ? 'info' : 'warn')
    if (res.ok || !/コメント欄|Receiving end/.test(res.error || '')) break
  }
  if (!res.ok) {
    // 失敗はサーバーに伝えて終わらせる (Claude が出力で原因を読める)
    const current = await chrome.tabs.get(tab.id).catch(() => ({}))
    const detail = `${res.error} (tab: ${current.url || '?'}${injectError ? `, inject: ${injectError}` : ''})`
    await postResult({ nonce: manifest.nonce, error: detail, images: [] }).catch(() => {})
  }
  if (closeAfter) chrome.tabs.remove(tab.id).catch(() => {})
}

function ensureAlarm() {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 })
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm()
  poll('installed')
})
chrome.runtime.onStartup.addListener(ensureAlarm)
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) poll('alarm')
})
// service worker が起動するたびにも 1 回見に行く (アラームが登録されていない場合の保険も兼ねる)
ensureAlarm()
log(`started build ${BUILD}`)
poll('startup')
