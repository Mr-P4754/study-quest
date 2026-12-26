// ==========================================
// js/qr-share-core.js
// 全アドベンチャーモード共通：統一QRコード＆招待URLシェア基盤
// URLプロトコル: ?sq_share=<mode>:<version>:<base64url>
// ==========================================

import { gameState } from './state.js?v=13.4.4';
import { playSE } from './utils.js?v=13.4.4';
import { showAlert } from './ui-manager.js?v=13.4.4';
import { AVATAR_PARTS_DEF, AVATAR_MESSAGES } from './avatar-engine.js?v=13.4.4';
import { generateQrSvgDataUri } from './lib/qr-encoder.js?v=13.4.4';

const _shareHandlers = new Map();
let _activeScanCallback = null;
let _activeExpectedMode = null;
let _qrStream = null;
let _qrAnimId = null;
let _camSessionId = 0;
let _currentShareUrl = '';
let _currentShareCode = '';

/**
 * プレイヤーアバターをコンパクトな10要素数値配列へ変換（旧9要素QRとも完全後方互換）
 */
export function packAvatarCode(avatarObj = null) {
    const av = avatarObj || gameState.avatar || {};
    const skinIdx = Math.max(0, AVATAR_PARTS_DEF.skinColors.indexOf(av.skinColor || '#fcd34d'));
    const hairColIdx = Math.max(0, AVATAR_PARTS_DEF.hairColors.indexOf(av.hairColor || '#1e293b'));
    return [
        Number(av.base) || 0,
        skinIdx,
        Number(av.eyes) || 0,
        Number(av.mouth) || 0,
        Number(av.hair) || 0,
        hairColIdx,
        Number(av.outfit) || 0,
        Number(av.accessory) || 0,
        Number(av.msgId) || 0,
        Math.max(0, Number(av.shoes) || 0)
    ];
}

/**
 * 9〜10要素数値配列からアバターオブジェクト＋メッセージを復元
 */
export function unpackAvatarCode(avCode) {
    if (!Array.isArray(avCode)) {
        return {
            avatar: { base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0, shoes: 0, msgId: 0 },
            msg: AVATAR_MESSAGES[0]
        };
    }
    const avatar = {
        base: Number(avCode[0]) || 0,
        skinColor: AVATAR_PARTS_DEF.skinColors[avCode[1]] || '#fcd34d',
        eyes: Number(avCode[2]) || 0,
        mouth: Number(avCode[3]) || 0,
        hair: Number(avCode[4]) || 0,
        hairColor: AVATAR_PARTS_DEF.hairColors[avCode[5]] || '#1e293b',
        outfit: Number(avCode[6]) || 0,
        accessory: Number(avCode[7]) || 0,
        msgId: Number(avCode[8]) || 0,
        shoes: Math.max(0, Number(avCode[9]) || 0)
    };
    return {
        avatar,
        msg: AVATAR_MESSAGES[avatar.msgId] || AVATAR_MESSAGES[0]
    };
}

/**
 * UTF-8安全な Base64URL エンコード / デコード
 */
function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url) {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
}

/**
 * モード別の共有コードおよび招待URLを生成
 */
export function encodeSharePayload(mode, dataObj, version = 1) {
    const jsonStr = JSON.stringify(dataObj);
    const b64 = toBase64Url(jsonStr);
    const code = `${mode}:${version}:${b64}`;
    const baseUrl = (typeof window !== 'undefined' && window.location && window.location.origin !== 'null')
        ? window.location.href.split('?')[0]
        : 'https://example.com/';
    const url = `${baseUrl}?sq_share=${encodeURIComponent(code)}`;
    if (url.length > 450) {
        console.warn(`[QRShare] 生成URLが長めです (${url.length} chars)`);
    }
    return { code, url, length: url.length };
}

/**
 * 入力文字列（URL / 生コード / 旧tb_pass）からデコード結果を復元
 */
export function decodeShareInput(rawStr, expectedMode = null) {
    if (!rawStr || typeof rawStr !== 'string') return null;
    let text = rawStr.trim();

    // 1. URLクエリから sq_share または tb_pass を抽出
    if (text.includes('sq_share=')) {
        try {
            const u = new URL(text, window.location.origin);
            text = u.searchParams.get('sq_share') || text;
        } catch (e) {
            const m = text.match(/[?&]sq_share=([^&#]+)/);
            if (m) text = decodeURIComponent(m[1]);
        }
    } else if (text.includes('tb_pass=')) {
        try {
            const u = new URL(text, window.location.origin);
            const tb = u.searchParams.get('tb_pass');
            if (tb) return decodeLegacyTbPass(tb, expectedMode || 'paint');
        } catch (e) {
            const m = text.match(/[?&]tb_pass=([^&#]+)/);
            if (m) return decodeLegacyTbPass(m[1], expectedMode || 'paint');
        }
    }

    // 2. 新統一フォーマット <mode>:<version>:<base64url>
    const parts = text.split(':');
    if (parts.length === 3) {
        const [mode, verStr, b64] = parts;
        if (expectedMode && mode !== expectedMode) return null;
        try {
            const data = JSON.parse(fromBase64Url(b64));
            return { mode, version: parseInt(verStr, 10) || 1, data };
        } catch (e) {
            return null;
        }
    }

    // 3. 旧チームバトル生パスワードフォールバック（ペイント等で互換利用）
    if (expectedMode === 'paint') {
        return decodeLegacyTbPass(text, 'paint');
    }
    return null;
}

function decodeLegacyTbPass(pass, targetMode) {
    try {
        const pad = pass.length % 4 === 0 ? '' : '='.repeat(4 - (pass.length % 4));
        const jsonStr = decodeURIComponent(atob(pass + pad));
        const parsed = JSON.parse(jsonStr);
        const party = Array.isArray(parsed) ? parsed : (parsed.party || null);
        if (!Array.isArray(party) || party.length === 0) return null;
        return {
            mode: targetMode,
            version: 1,
            data: {
                v: 1,
                p: party.map(x => [String(x[0]), x[1] || 'N', x[2] || 'ATK', Number(x[3]) || 1.0]),
                a: Array.isArray(parsed.avatar) ? parsed.avatar : packAvatarCode()
            }
        };
    } catch (e) {
        return null;
    }
}

/**
 * 起動時URLディスパッチ用ハンドラ登録
 */
export function registerShareHandler(mode, handlerFn) {
    if (mode && typeof handlerFn === 'function') {
        _shareHandlers.set(mode, handlerFn);
    }
}

/**
 * URLパラメータ ?sq_share= を検知して対象モードへ自動ディスパッチ
 */
export function dispatchIncomingShareUrl() {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('sq_share');
    if (!raw) return false;
    const decoded = decodeShareInput(raw);
    if (!decoded) return false;
    const handler = _shareHandlers.get(decoded.mode);
    if (typeof handler === 'function') {
        setTimeout(() => handler(decoded), 350);
        try {
            window.history.replaceState(null, '', window.location.pathname);
        } catch (e) {}
        return true;
    }
    return false;
}

// ==========================================
// 統一QRコード共有モーダルUI（表示・コピー・カメラ読取・手動貼付）
// ==========================================

function ensureQrModalMounted() {
    if (document.getElementById('sq-share-modal-overlay')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;
    const wrap = document.createElement('div');
    wrap.id = 'sq-share-modal-overlay';
    wrap.className = 'overlay overlay-z350 hidden';
    wrap.innerHTML = `
        <div class="modal modal-w450 sq-share-modal">
            <div class="modal-header-row-sm">
                <h3 id="sq-share-title" class="m-0">📷 フレンド共有（QR）</h3>
                <button type="button" class="modal-close-icon" onclick="closeQrShareModal()">✕</button>
            </div>
            <p id="sq-share-subtitle" class="text-xs text-gray mt-5 mb-10"></p>

            <div class="special-tab-bar mb-10">
                <button type="button" id="sq-share-tab-send" class="special-tab-btn active" onclick="switchQrShareTab('send')">📤 自分のQR</button>
                <button type="button" id="sq-share-tab-scan" class="special-tab-btn" onclick="switchQrShareTab('scan')">📷 友達を読む</button>
            </div>

            <div id="sq-share-pane-send">
                <div class="sq-qr-box">
                    <img id="sq-share-qr-img" src="" alt="QRコード" width="190" height="190" />
                </div>
                <div class="text-xs text-gray mt-5 mb-10">友達のカメラで読み取るか、リンクをコピーして送ろう！</div>
                <div class="sq-share-btn-row">
                    <button type="button" class="menu-btn btn-blue" onclick="copyQrShareUrl()">📋 リンクをコピー</button>
                    <button type="button" class="menu-btn btn-orange" onclick="copyQrShareCode()">🔑 コードをコピー</button>
                </div>
            </div>

            <div id="sq-share-pane-scan" class="hidden">
                <div class="sq-camera-box">
                    <video id="sq-share-video" class="sq-camera-video" playsinline muted></video>
                    <canvas id="sq-share-canvas" class="hidden"></canvas>
                    <div id="sq-share-cam-status" class="sq-camera-status">カメラボタンを押すか、下にコードを貼り付けてね</div>
                </div>
                <div class="sq-share-btn-row mt-10">
                    <button type="button" id="sq-share-cam-btn" class="menu-btn btn-green" onclick="startQrShareCamera()">📸 カメラを起動</button>
                </div>
                <div class="sq-manual-paste-box mt-10">
                    <input type="text" id="sq-share-manual-input" class="sq-text-input" placeholder="招待URLまたはコードを貼り付け..." />
                    <button type="button" class="menu-btn btn-blue mt-5" onclick="submitManualShareCode()">✅ 読み込む</button>
                </div>
            </div>

            <button type="button" class="menu-btn btn-gray mt-15" onclick="closeQrShareModal()">閉じる</button>
        </div>
    `;
    root.appendChild(wrap);
}

export function openQrShareModal({ mode, title = '📷 フレンド共有（QR）', subtitle = '', payloadData = null, onScanned = null, initialTab = 'send' } = {}) {
    ensureQrModalMounted();
    _activeExpectedMode = mode;
    _activeScanCallback = onScanned;

    const titleEl = document.getElementById('sq-share-title');
    const subEl = document.getElementById('sq-share-subtitle');
    const qrImg = document.getElementById('sq-share-qr-img');
    const inputEl = document.getElementById('sq-share-manual-input');
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = subtitle;
    if (inputEl) inputEl.value = '';

    if (payloadData) {
        const encoded = encodeSharePayload(mode, payloadData, 1);
        _currentShareUrl = encoded.url;
        _currentShareCode = encoded.code;
        if (qrImg) {
            const qrUri = generateQrSvgDataUri(encoded.url);
            if (qrUri) {
                qrImg.src = qrUri;
                qrImg.classList.remove('hidden');
            } else {
                qrImg.removeAttribute('src');
                qrImg.classList.add('hidden');
            }
        }
    }

    document.getElementById('sq-share-modal-overlay')?.classList.remove('hidden');
    switchQrShareTab(initialTab);
    playSE('select');
}

export function switchQrShareTab(tab) {
    stopQrShareCamera();
    const isSend = tab !== 'scan';
    document.getElementById('sq-share-tab-send')?.classList.toggle('active', isSend);
    document.getElementById('sq-share-tab-scan')?.classList.toggle('active', !isSend);
    document.getElementById('sq-share-pane-send')?.classList.toggle('hidden', !isSend);
    document.getElementById('sq-share-pane-scan')?.classList.toggle('hidden', isSend);
}

export async function copyQrShareUrl() {
    if (!_currentShareUrl) return;
    try {
        await navigator.clipboard.writeText(_currentShareUrl);
        playSE('hit');
        showAlert('📋 招待リンクをコピーしました！');
    } catch (e) {
        showAlert(`招待リンク:\n${_currentShareUrl}`);
    }
}

export async function copyQrShareCode() {
    if (!_currentShareCode) return;
    try {
        await navigator.clipboard.writeText(_currentShareCode);
        playSE('hit');
        showAlert('🔑 共有コードをコピーしました！');
    } catch (e) {
        showAlert(`共有コード:\n${_currentShareCode}`);
    }
}

export async function startQrShareCamera() {
    const video = document.getElementById('sq-share-video');
    const status = document.getElementById('sq-share-cam-status');
    if (!video || !status) return;
    stopQrShareCamera();
    const mySessionId = ++_camSessionId;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        status.textContent = 'この端末ではカメラを使えません。下の入力欄にコードを貼ってね！';
        return;
    }
    if (typeof window.jsQR !== 'function') {
        status.textContent = 'QR読み取りライブラリを読み込めませんでした。下の入力欄から読み込めます。';
        return;
    }
    status.textContent = 'カメラを起動しています...';
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
        const overlay = document.getElementById('sq-share-modal-overlay');
        const scanPane = document.getElementById('sq-share-pane-scan');
        const isClosedOrSwitched = (
            mySessionId !== _camSessionId ||
            !overlay || overlay.classList.contains('hidden') ||
            !scanPane || scanPane.classList.contains('hidden')
        );
        if (isClosedOrSwitched) {
            stream.getTracks().forEach(t => t.stop());
            return;
        }
        _qrStream = stream;
        video.srcObject = stream;
        await video.play();
        if (mySessionId !== _camSessionId) {
            stopQrShareCamera();
            return;
        }
        status.textContent = 'QRコードを映してください';
        _qrAnimId = requestAnimationFrame(tickQrShareScan);
    } catch (err) {
        if (mySessionId === _camSessionId) {
            status.textContent = 'カメラを起動できませんでした。下の入力欄から読み込めます。';
        }
    }
}

function tickQrShareScan() {
    const overlay = document.getElementById('sq-share-modal-overlay');
    const scanPane = document.getElementById('sq-share-pane-scan');
    const video = document.getElementById('sq-share-video');
    const canvas = document.getElementById('sq-share-canvas');
    if (
        !overlay || overlay.classList.contains('hidden') ||
        !scanPane || scanPane.classList.contains('hidden') ||
        !video || !canvas
    ) {
        stopQrShareCamera();
        return;
    }
    if (typeof window.jsQR !== 'function') {
        const status = document.getElementById('sq-share-cam-status');
        if (status) status.textContent = 'QR読み取りライブラリが利用できません。下の入力欄から読み込めます。';
        stopQrShareCamera();
        return;
    }
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
            if (code && code.data) {
                handleDecodedShareString(code.data);
                return;
            }
        }
    }
    _qrAnimId = requestAnimationFrame(tickQrShareScan);
}

export function stopQrShareCamera() {
    _camSessionId++;
    if (_qrAnimId) {
        cancelAnimationFrame(_qrAnimId);
        _qrAnimId = null;
    }
    if (_qrStream) {
        _qrStream.getTracks().forEach(t => t.stop());
        _qrStream = null;
    }
    const video = document.getElementById('sq-share-video');
    if (video && video.srcObject) {
        video.srcObject = null;
    }
}

export function submitManualShareCode() {
    const val = document.getElementById('sq-share-manual-input')?.value || '';
    handleDecodedShareString(val);
}

function handleDecodedShareString(rawStr) {
    const decoded = decodeShareInput(rawStr, _activeExpectedMode);
    if (!decoded) {
        playSE('miss');
        showAlert('⚠️ 正しい共有コード／QRではありません。\n同じゲームモードのコードか確認してね！');
        return;
    }
    playSE('win');
    const cb = _activeScanCallback;
    closeQrShareModal();
    if (typeof cb === 'function') cb(decoded);
}

export function closeQrShareModal() {
    stopQrShareCamera();
    document.getElementById('sq-share-modal-overlay')?.classList.add('hidden');
}
