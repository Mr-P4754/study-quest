// ============================================================================
// js/lib/qr-encoder.js
// ゼロ依存 ISO/IEC 18004 (QR Code Model 2) ローカルQRコード生成モジュール
// - Byteモード（UTF-8完全対応）、Version 1〜40 自動選択、ECC L/M/Q/H 対応
// - 外部API不要・オフラインPWA／学校コンテンツフィルタ環境で完全動作
// ============================================================================

const ECC_INDEX = { L: 0, M: 1, Q: 2, H: 3 };
const ECC_FORMAT_BITS = [1, 0, 3, 2]; // L=01, M=00, Q=11, H=10

// ISO/IEC 18004 Table 9: ECC codewords per block [eccIdx][version]
const ECC_CODEWORDS_PER_BLOCK = [
    // L
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // M
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    // Q
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // H
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
];

// ISO/IEC 18004 Table 9: Number of error correction blocks [eccIdx][version]
const NUM_ERROR_CORRECTION_BLOCKS = [
    // L
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    // M
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    // Q
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    // H
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
];

const PENALTY_N1 = 3;
const PENALTY_N2 = 3;
const PENALTY_N3 = 40;
const PENALTY_N4 = 10;

function getNumRawDataModules(ver) {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
        const numAlign = Math.floor(ver / 7) + 2;
        result -= (25 * numAlign - 10) * numAlign - 55;
        if (ver >= 7) {
            result -= 36;
        }
    }
    return result;
}

function getNumDataCodewords(ver, eccIdx) {
    return Math.floor(getNumRawDataModules(ver) / 8)
        - ECC_CODEWORDS_PER_BLOCK[eccIdx][ver] * NUM_ERROR_CORRECTION_BLOCKS[eccIdx][ver];
}

function getAlignmentPatternPositions(ver) {
    if (ver === 1) return [];
    const numAlign = Math.floor(ver / 7) + 2;
    const step = (ver === 32)
        ? 26
        : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = ver * 4 + 10; result.length < numAlign; pos -= step) {
        result.splice(1, 0, pos);
    }
    return result;
}

function reedSolomonMultiply(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11D);
        z ^= ((y >>> i) & 1) * x;
    }
    return z;
}

function reedSolomonComputeDivisor(degree) {
    const result = new Uint8Array(degree);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < degree; j++) {
            result[j] = reedSolomonMultiply(result[j], root);
            if (j + 1 < degree) {
                result[j] ^= result[j + 1];
            }
        }
        root = reedSolomonMultiply(root, 0x02);
    }
    return result;
}

function reedSolomonComputeRemainder(data, divisor) {
    const degree = divisor.length;
    const result = new Uint8Array(degree);
    for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ result[0];
        for (let j = 0; j < degree - 1; j++) {
            result[j] = result[j + 1];
        }
        result[degree - 1] = 0;
        for (let j = 0; j < degree; j++) {
            result[j] ^= reedSolomonMultiply(divisor[j], factor);
        }
    }
    return result;
}

function appendBits(val, len, bitBuf) {
    for (let i = len - 1; i >= 0; i--) {
        bitBuf.push((val >>> i) & 1);
    }
}

function addEccAndInterleave(dataBytes, ver, eccIdx) {
    const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[eccIdx][ver];
    const blockEccLen = ECC_CODEWORDS_PER_BLOCK[eccIdx][ver];
    const rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);

    const blocks = [];
    const rsDiv = reedSolomonComputeDivisor(blockEccLen);
    let offset = 0;
    for (let i = 0; i < numBlocks; i++) {
        const datLen = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
        const dat = dataBytes.subarray(offset, offset + datLen);
        offset += datLen;
        const ecc = reedSolomonComputeRemainder(dat, rsDiv);
        const block = new Uint8Array(shortBlockLen + 1);
        block.set(dat, 0);
        if (i < numShortBlocks) {
            block[datLen] = 0; // padding slot for uniform interleaving
            block.set(ecc, datLen + 1);
        } else {
            block.set(ecc, datLen);
        }
        blocks.push({ block, isShort: i < numShortBlocks, datLen });
    }

    const result = new Uint8Array(rawCodewords);
    let k = 0;
    for (let i = 0; i <= shortBlockLen; i++) {
        for (let j = 0; j < blocks.length; j++) {
            if (i === shortBlockLen - blockEccLen && blocks[j].isShort) {
                continue;
            }
            result[k++] = blocks[j].block[i];
        }
    }
    return result;
}

function encodeQrMatrixInternal(bytes, eccIdx, minVer = 1, maxVer = 40) {
    // 1. 最小バージョン選定（Byteモード: モード4bit + 文字数8/16bit + データ）
    let version = -1;
    let dataCapacityBits = 0;
    for (let v = minVer; v <= maxVer; v++) {
        const charCountBits = v <= 9 ? 8 : 16;
        const requiredBits = 4 + charCountBits + bytes.length * 8;
        const capacityBits = getNumDataCodewords(v, eccIdx) * 8;
        if (requiredBits <= capacityBits) {
            version = v;
            dataCapacityBits = capacityBits;
            break;
        }
    }
    if (version === -1) return null;

    // 2. データビット列構築
    const bb = [];
    appendBits(0b0100, 4, bb); // Byte mode indicator
    appendBits(bytes.length, version <= 9 ? 8 : 16, bb);
    for (let i = 0; i < bytes.length; i++) {
        appendBits(bytes[i], 8, bb);
    }

    // 終端パターン（最大4bit）＋バイト境界パディング
    const terminatorLen = Math.min(4, dataCapacityBits - bb.length);
    appendBits(0, terminatorLen, bb);
    appendBits(0, (8 - (bb.length % 8)) % 8, bb);

    // 残余コードワード埋め（0xEC, 0x11 交互）
    for (let padByte = 0xEC; bb.length < dataCapacityBits; padByte ^= 0xEC ^ 0x11) {
        appendBits(padByte, 8, bb);
    }

    const dataCodewords = new Uint8Array(bb.length / 8);
    for (let i = 0; i < bb.length; i++) {
        dataCodewords[i >>> 3] |= bb[i] << (7 - (i & 7));
    }

    // 3. 誤り訂正符号付加＆インターリーブ
    const allCodewords = addEccAndInterleave(dataCodewords, version, eccIdx);

    // 4. マトリクス初期化・機能パターン配置
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunctionModule = (x, y, isDark) => {
        modules[y][x] = isDark ? 1 : 0;
        isFunction[y][x] = 1;
    };

    // タイミングパターン
    for (let i = 0; i < size; i++) {
        setFunctionModule(6, i, i % 2 === 0);
        setFunctionModule(i, 6, i % 2 === 0);
    }

    // ファインダーパターン（左上・右上・左下）
    const drawFinder = (cx, cy) => {
        for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x >= 0 && x < size && y >= 0 && y < size) {
                    const dist = Math.max(Math.abs(dx), Math.abs(dy));
                    setFunctionModule(x, y, dist !== 2 && dist !== 4);
                }
            }
        }
    };
    drawFinder(3, 3);
    drawFinder(size - 4, 3);
    drawFinder(3, size - 4);

    // アライメントパターン
    const alignPos = getAlignmentPatternPositions(version);
    for (let i = 0; i < alignPos.length; i++) {
        for (let j = 0; j < alignPos.length; j++) {
            if (
                (i === 0 && j === 0) ||
                (i === 0 && j === alignPos.length - 1) ||
                (i === alignPos.length - 1 && j === 0)
            ) {
                continue;
            }
            const cx = alignPos[i];
            const cy = alignPos[j];
            for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    const dist = Math.max(Math.abs(dx), Math.abs(dy));
                    setFunctionModule(cx + dx, cy + dy, dist !== 1);
                }
            }
        }
    }

    // フォーマット情報領域の予約＆仮配置
    const drawFormatBits = (mask) => {
        const data = (ECC_FORMAT_BITS[eccIdx] << 3) | mask;
        let rem = data;
        for (let i = 0; i < 10; i++) {
            rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        }
        const bits = ((data << 10) | rem) ^ 0x5412;

        // 左上コピー
        for (let i = 0; i <= 5; i++) setFunctionModule(8, i, ((bits >>> i) & 1) !== 0);
        setFunctionModule(8, 7, ((bits >>> 6) & 1) !== 0);
        setFunctionModule(8, 8, ((bits >>> 7) & 1) !== 0);
        setFunctionModule(7, 8, ((bits >>> 8) & 1) !== 0);
        for (let i = 9; i < 15; i++) setFunctionModule(14 - i, 8, ((bits >>> i) & 1) !== 0);

        // 右上・左下コピー
        for (let i = 0; i < 8; i++) setFunctionModule(size - 1 - i, 8, ((bits >>> i) & 1) !== 0);
        for (let i = 8; i < 15; i++) setFunctionModule(8, size - 15 + i, ((bits >>> i) & 1) !== 0);
        setFunctionModule(8, size - 8, true); // 固定ダークモジュール
    };
    drawFormatBits(0);

    // バージョン情報（Version 7以上）
    if (version >= 7) {
        let rem = version;
        for (let i = 0; i < 12; i++) {
            rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
        }
        const bits = (version << 12) | rem;
        for (let i = 0; i < 18; i++) {
            const bit = ((bits >>> i) & 1) !== 0;
            const a = size - 11 + (i % 3);
            const b = Math.floor(i / 3);
            setFunctionModule(a, b, bit);
            setFunctionModule(b, a, bit);
        }
    }

    // 5. ジグザグデータビット配置
    let bitIdx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            for (let j = 0; j < 2; j++) {
                const x = right - j;
                const upward = ((right + 1) & 2) === 0;
                const y = upward ? size - 1 - vert : vert;
                if (!isFunction[y][x] && bitIdx < allCodewords.length * 8) {
                    const isDark = ((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
                    modules[y][x] = isDark ? 1 : 0;
                    bitIdx++;
                }
            }
        }
    }

    // 6. マスク適用＆最適マスク選定（ISO/IEC 18004 N1〜N4 ペナルティ評価）
    const applyMask = (mask) => {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                if (isFunction[y][x]) continue;
                let invert = false;
                switch (mask) {
                    case 0: invert = (x + y) % 2 === 0; break;
                    case 1: invert = y % 2 === 0; break;
                    case 2: invert = x % 3 === 0; break;
                    case 3: invert = (x + y) % 3 === 0; break;
                    case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
                    case 5: invert = (x * y) % 2 + (x * y) % 3 === 0; break;
                    case 6: invert = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break;
                    case 7: invert = ((x + y) % 2 + (x * y) % 3) % 2 === 0; break;
                }
                if (invert) modules[y][x] ^= 1;
            }
        }
    };

    const finderPenaltyCountPatterns = (runHistory) => {
        const n = runHistory[1];
        const core = n > 0 && runHistory[2] === n && runHistory[3] === n * 3 && runHistory[4] === n && runHistory[5] === n;
        return (core && runHistory[0] >= n * 4 && runHistory[6] >= n ? 1 : 0)
            + (core && runHistory[6] >= n * 4 && runHistory[0] >= n ? 1 : 0);
    };

    const finderPenaltyAddHistory = (currentRunLength, runHistory) => {
        if (runHistory[0] === 0) currentRunLength += size;
        runHistory.pop();
        runHistory.unshift(currentRunLength);
    };

    const finderPenaltyTerminateAndCount = (currentRunColor, currentRunLength, runHistory) => {
        if (currentRunColor) {
            finderPenaltyAddHistory(currentRunLength, runHistory);
            currentRunLength = 0;
        }
        currentRunLength += size;
        finderPenaltyAddHistory(currentRunLength, runHistory);
        return finderPenaltyCountPatterns(runHistory);
    };

    const getPenaltyScore = () => {
        let result = 0;

        // 水平方向 N1 & N3
        for (let y = 0; y < size; y++) {
            let runColor = false;
            let runX = 0;
            const runHistory = [0, 0, 0, 0, 0, 0, 0];
            for (let x = 0; x < size; x++) {
                const dark = modules[y][x] === 1;
                if (dark === runColor) {
                    runX++;
                    if (runX === 5) result += PENALTY_N1;
                    else if (runX > 5) result++;
                } else {
                    finderPenaltyAddHistory(runX, runHistory);
                    if (!runColor) result += finderPenaltyCountPatterns(runHistory) * PENALTY_N3;
                    runColor = dark;
                    runX = 1;
                }
            }
            result += finderPenaltyTerminateAndCount(runColor, runX, runHistory) * PENALTY_N3;
        }

        // 垂直方向 N1 & N3
        for (let x = 0; x < size; x++) {
            let runColor = false;
            let runY = 0;
            const runHistory = [0, 0, 0, 0, 0, 0, 0];
            for (let y = 0; y < size; y++) {
                const dark = modules[y][x] === 1;
                if (dark === runColor) {
                    runY++;
                    if (runY === 5) result += PENALTY_N1;
                    else if (runY > 5) result++;
                } else {
                    finderPenaltyAddHistory(runY, runHistory);
                    if (!runColor) result += finderPenaltyCountPatterns(runHistory) * PENALTY_N3;
                    runColor = dark;
                    runY = 1;
                }
            }
            result += finderPenaltyTerminateAndCount(runColor, runY, runHistory) * PENALTY_N3;
        }

        // 2x2 同色ブロック N2
        for (let y = 0; y < size - 1; y++) {
            for (let x = 0; x < size - 1; x++) {
                const c = modules[y][x];
                if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) {
                    result += PENALTY_N2;
                }
            }
        }

        // 黒白比率 N4
        let darkCount = 0;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                if (modules[y][x] === 1) darkCount++;
            }
        }
        const total = size * size;
        const k = Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1;
        result += Math.max(0, k) * PENALTY_N4;
        return result;
    };

    let bestMask = 0;
    let minPenalty = Infinity;
    for (let m = 0; m < 8; m++) {
        applyMask(m);
        drawFormatBits(m);
        const penalty = getPenaltyScore();
        if (penalty < minPenalty) {
            minPenalty = penalty;
            bestMask = m;
        }
        applyMask(m); // XORで元に戻す
    }
    applyMask(bestMask);
    drawFormatBits(bestMask);

    return {
        version,
        size,
        ecc: ['L', 'M', 'Q', 'H'][eccIdx],
        mask: bestMask,
        modules
    };
}

/**
 * 文字列からQRコードマトリクスを生成（長尺時は自動でECC M → L へフォールバック）
 * @param {string} text
 * @param {{ ecc?: 'L'|'M'|'Q'|'H' }} [options]
 * @returns {{ version: number, size: number, ecc: string, mask: number, modules: Uint8Array[] } | null}
 */
export function encodeQrMatrix(text, options = {}) {
    if (typeof text !== 'string' || text.length === 0) return null;
    const bytes = new TextEncoder().encode(text);

    // 明示指定がなければ420byte超の長尺URLは自動的にECC Lを選択（カメラ読取性優先）
    const preferredEcc = options.ecc || (bytes.length > 420 ? 'L' : 'M');
    const eccIdx = ECC_INDEX[preferredEcc] ?? ECC_INDEX.M;

    let res = encodeQrMatrixInternal(bytes, eccIdx);
    if (!res && eccIdx !== ECC_INDEX.L) {
        res = encodeQrMatrixInternal(bytes, ECC_INDEX.L);
    }
    return res;
}

/**
 * 文字列から高精細SVG文字列を生成
 * @param {string} text
 * @param {{ ecc?: 'L'|'M'|'Q'|'H', margin?: number, darkColor?: string, lightColor?: string }} [options]
 * @returns {string | null}
 */
export function generateQrSvg(text, options = {}) {
    const qr = encodeQrMatrix(text, options);
    if (!qr) return null;

    const margin = Number.isInteger(options.margin) && options.margin >= 0 ? options.margin : 4;
    const darkColor = options.darkColor || '#000000';
    const lightColor = options.lightColor || '#ffffff';
    const viewSize = qr.size + margin * 2;

    const parts = [];
    for (let y = 0; y < qr.size; y++) {
        const row = qr.modules[y];
        let x = 0;
        while (x < qr.size) {
            if (row[x] === 1) {
                let run = 1;
                while (x + run < qr.size && row[x + run] === 1) run++;
                parts.push(`M${x + margin},${y + margin}h${run}v1h-${run}z`);
                x += run;
            } else {
                x++;
            }
        }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${lightColor}"/><path d="${parts.join('')}" fill="${darkColor}"/></svg>`;
}

/**
 * 文字列から <img src="..."> に直接設定可能な SVG Data URI を生成
 * @param {string} text
 * @param {{ ecc?: 'L'|'M'|'Q'|'H', margin?: number, darkColor?: string, lightColor?: string }} [options]
 * @returns {string | null}
 */
export function generateQrSvgDataUri(text, options = {}) {
    const svg = generateQrSvg(text, options);
    if (!svg) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
