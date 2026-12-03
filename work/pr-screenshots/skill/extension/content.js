// GitHub の PR 画面に「スクショを貼る」ボタンを出す。
// 押すと、ローカルの画像を PR 下部のコメント欄に添付して GitHub にアップロードさせ、
// 得た user-attachments の URL を pr_shots.py に返す。コメント欄は元の内容に戻す (投稿はしない)。
;(() => {
  // 宣言による注入と background からの注入が重なっても 1 回だけ動かす
  if (window.__prScreenshotsLoaded) return
  window.__prScreenshotsLoaded = true
  const BUTTON_ID = 'pr-screenshots-button'
  const PR_PATH = /^\/[^/]+\/[^/]+\/pull\/\d+/
  const ASSET_URL = /https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]+/g

  const send = (message) =>
    new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message))
        if (!res || !res.ok) return reject(new Error((res && res.error) || 'failed'))
        resolve(res.data)
      })
    })

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function setStatus(text) {
    const button = document.getElementById(BUTTON_ID)
    if (button) button.textContent = text
  }

  // PR 下部の新規コメント欄。旧 UI (#new_comment_field) と React 版の両方を候補にする
  function findCommentBox() {
    const candidates = [
      ...document.querySelectorAll('#new_comment_field, textarea[name="comment[body]"]'),
      ...document.querySelectorAll('textarea[placeholder*="comment" i], textarea[aria-label*="comment" i]'),
    ].filter((el) => el.offsetParent !== null)
    return candidates[candidates.length - 1] || null
  }

  function findFileInput(textarea) {
    let node = textarea
    for (let i = 0; i < 10 && node; i++) {
      const input = node.querySelector && node.querySelector('input[type="file"]')
      if (input) return input
      node = node.parentElement
    }
    return null
  }

  function setValue(textarea, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
    setter.call(textarea, value)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  }

  function attach(textarea, files) {
    const transfer = new DataTransfer()
    files.forEach((file) => transfer.items.add(file))
    const input = findFileInput(textarea)
    if (input) {
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return
    }
    // file input が見つからない UI ではドロップとして渡す
    for (const type of ['dragenter', 'dragover', 'drop']) {
      textarea.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }))
    }
  }

  // 添付後の本文から、ファイルごとの URL を取り出す。alt (拡張子なしのファイル名) で対応づけ、取れなければ順番で対応づける
  function extractUrls(text, names) {
    const byAlt = {}
    const pairs = [
      ...text.matchAll(/!\[([^\]]*)\]\((https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]+)\)/g),
      ...text.matchAll(/<img[^>]*alt="([^"]*)"[^>]*src="(https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]+)"/g),
    ]
    pairs.forEach(([, alt, url]) => (byAlt[alt] = url))
    const ordered = [...new Set(text.match(ASSET_URL) || [])]
    return names.map((name, i) => {
      const stem = name.replace(/\.[^.]+$/, '')
      return { name, url: byAlt[stem] || byAlt[name] || ordered[i] }
    })
  }

  async function run() {
    const manifest = await send({ type: 'manifest' })
    const target = new URL(manifest.pr_url).pathname.match(PR_PATH)[0]
    if (!location.pathname.startsWith(target)) {
      throw new Error(`別の PR です (${target})`)
    }
    const textarea = findCommentBox()
    if (!textarea) throw new Error('コメント欄が見つかりません')

    setStatus('画像を読み込み中…')
    const files = []
    for (const f of manifest.files) {
      const base64 = await send({ type: 'file', name: f.name })
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      files.push(new File([bytes], f.name, { type: f.type }))
    }

    const original = textarea.value
    setStatus('GitHub にアップロード中…')
    attach(textarea, files)

    let results = []
    for (let i = 0; i < 120; i++) {
      await sleep(500)
      const text = textarea.value
      const uploading = /Uploading/i.test(text)
      results = extractUrls(text, manifest.files.map((f) => f.name))
      if (!uploading && results.every((r) => r.url)) break
    }
    setValue(textarea, original)

    const missing = results.filter((r) => !r.url).map((r) => r.name)
    if (missing.length) throw new Error(`アップロードできませんでした: ${missing.join(', ')}`)

    await send({ type: 'result', payload: { nonce: manifest.nonce, images: results } })
  }

  function ensureButton() {
    const existing = document.getElementById(BUTTON_ID)
    if (!PR_PATH.test(location.pathname)) {
      if (existing) existing.remove()
      return
    }
    if (existing) return
    const button = document.createElement('button')
    button.id = BUTTON_ID
    button.type = 'button'
    button.textContent = 'スクショを貼る'
    Object.assign(button.style, {
      position: 'fixed',
      right: '24px',
      bottom: '24px',
      zIndex: 2147483647,
      padding: '10px 16px',
      borderRadius: '6px',
      border: '1px solid rgba(31,35,40,0.15)',
      background: '#1f883d',
      color: '#fff',
      font: '600 14px -apple-system, BlinkMacSystemFont, sans-serif',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    })
    button.addEventListener('click', async () => {
      button.disabled = true
      try {
        await run()
        setStatus('完了（本文を更新しています。数秒後に再読み込み）')
        setTimeout(() => location.reload(), 4000)
      } catch (error) {
        setStatus(`失敗: ${error.message}`)
        console.error('[pr-screenshots]', error)
        setTimeout(() => {
          button.disabled = false
          setStatus('スクショを貼る')
        }, 6000)
      }
    })
    document.body.appendChild(button)
  }

  // 自動実行: background がバックグラウンドのタブで PR を開き、ここに run を送ってくる
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type !== 'run') return
    run()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }))
    return true
  })

  // CLI (pr_shots.py) が Chrome に開かせた URL の合図を background に伝える
  //   #pr-screenshots-run    : このタブで貼り付けを始める
  //   #pr-screenshots-reload : 拡張を読み込み直す
  function handleHash() {
    const hash = location.hash
    if (hash !== '#pr-screenshots-run' && hash !== '#pr-screenshots-reload') return
    history.replaceState(null, '', location.pathname + location.search)
    chrome.runtime.sendMessage({ type: hash === '#pr-screenshots-run' ? 'kick' : 'reload' }, () => void chrome.runtime.lastError)
  }
  handleHash()
  window.addEventListener('hashchange', handleHash)

  // GitHub は画面遷移を SPA で行うため、URL の変化を見てボタンを出し入れする
  ensureButton()
  let last = location.href
  setInterval(() => {
    if (location.href !== last) {
      last = location.href
      ensureButton()
    }
  }, 1000)
})()
