// ============================================================================
// js/adventure/maze-defs.js
// Ver 13.4.0: 『🗺️ めいろクエスト』コース定義・シード迷路生成・BFS到達保証
// ============================================================================

export const MAZE_TILE = Object.freeze({
    FLOOR: 0,
    WALL: 1
});

export const MAZE_DIRS = Object.freeze([
    { dx: 0, dy: -1, name: 'up' },
    { dx: 1, dy: 0, name: 'right' },
    { dx: 0, dy: 1, name: 'down' },
    { dx: -1, dy: 0, name: 'left' }
]);

// Ver 13.4.0: 学習問題量を大幅拡充（カギ2問突破・ゴール最終試練・学びの石碑・増量ギミック）
export const MAZE_COURSES = Object.freeze({
    easy: {
        id: 'easy',
        label: '🌱 かんたん迷宮',
        subLabel: '9×9 / 霧なし / カギ2',
        size: 9,
        fog: false,
        vision: 99,
        keys: 2,
        keyQuizCount: 2,
        gates: 3,
        chests: 4,
        monuments: 3,
        warps: 0,
        torches: 0,
        enemies: 1,
        enemyQuizCount: 1,
        goalQuizCount: 2,
        baseXp: 1500,
        targetSec: 120
    },
    normal: {
        id: 'normal',
        label: '🔥 ふつう迷宮',
        subLabel: '13×13 / 霧あり / カギ3',
        size: 13,
        fog: true,
        vision: 3,
        keys: 3,
        keyQuizCount: 2,
        gates: 5,
        chests: 6,
        monuments: 5,
        warps: 1,
        torches: 2,
        enemies: 3,
        enemyQuizCount: 2,
        goalQuizCount: 3,
        baseXp: 2600,
        targetSec: 210
    },
    hard: {
        id: 'hard',
        label: '⚡ くらやみ大迷宮',
        subLabel: '17×17 / 強霧 / カギ4',
        size: 17,
        fog: true,
        vision: 2,
        keys: 4,
        keyQuizCount: 2,
        gates: 7,
        chests: 8,
        monuments: 7,
        warps: 2,
        torches: 3,
        enemies: 5,
        enemyQuizCount: 2,
        goalQuizCount: 3,
        baseXp: 4000,
        targetSec: 320
    },
    daily: {
        id: 'daily',
        label: '📅 今日のデイリー',
        subLabel: '13×13 / 日付固定シード',
        size: 13,
        fog: true,
        vision: 3,
        keys: 3,
        keyQuizCount: 2,
        gates: 5,
        chests: 6,
        monuments: 5,
        warps: 1,
        torches: 2,
        enemies: 3,
        enemyQuizCount: 2,
        goalQuizCount: 3,
        baseXp: 3000,
        targetSec: 220
    }
});

/**
 * Mulberry32 シード付き疑似乱数
 */
export function createMazeRng(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return function nextRand() {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * 日本時間基準の日付キーおよびデイリー固定シードを返す
 */
export function getDailyMazeKey(nowDate = new Date()) {
    const y = nowDate.getFullYear();
    const m = String(nowDate.getMonth() + 1).padStart(2, '0');
    const d = String(nowDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getDailyMazeSeed(nowDate = new Date()) {
    const num = nowDate.getFullYear() * 10000 + (nowDate.getMonth() + 1) * 100 + nowDate.getDate();
    return ((num * 2654435761) >>> 0) % 899999 + 100000;
}

/**
 * BFSによる最短距離・親ポインタ計算
 */
export function bfsMazeDistances(grid, sx, sy, blockedSet = null) {
    const n = grid.length;
    const dist = Array.from({ length: n }, () => Array(n).fill(-1));
    const parent = Array.from({ length: n }, () => Array(n).fill(null));
    if (sy < 0 || sy >= n || sx < 0 || sx >= n || grid[sy][sx] === MAZE_TILE.WALL) {
        return { dist, parent };
    }
    const queue = [[sx, sy]];
    dist[sy][sx] = 0;
    let head = 0;
    while (head < queue.length) {
        const [x, y] = queue[head++];
        for (const d of MAZE_DIRS) {
            const nx = x + d.dx;
            const ny = y + d.dy;
            if (nx <= 0 || ny <= 0 || nx >= n - 1 || ny >= n - 1) continue;
            if (grid[ny][nx] === MAZE_TILE.WALL || dist[ny][nx] !== -1) continue;
            if (blockedSet && blockedSet.has(`${nx},${ny}`)) continue;
            dist[ny][nx] = dist[y][x] + 1;
            parent[ny][nx] = [x, y];
            queue.push([nx, ny]);
        }
    }
    return { dist, parent };
}

/**
 * BFS親配列から最短経路配列 [[x,y], ...] を復元
 */
export function reconstructMazePath(parent, tx, ty) {
    const path = [];
    let cur = [tx, ty];
    let guard = 0;
    while (cur && guard < 1024) {
        guard++;
        path.push(cur);
        cur = parent[cur[1]]?.[cur[0]] || null;
    }
    return path.reverse();
}

/**
 * シード固定の迷路ワールドを生成（スタート → 全カギ → ゴール到達100%保証）
 */
export function generateMazeWorld(courseId = 'normal', seed = 123456) {
    const cfg = MAZE_COURSES[courseId] || MAZE_COURSES.normal;
    const n = cfg.size;
    const safeSeed = (Math.abs(Math.floor(Number(seed) || 123456)) % 899999) + 100000;
    const rng = createMazeRng(safeSeed);
    const grid = Array.from({ length: n }, () => Array(n).fill(MAZE_TILE.WALL));

    // 1. 穴掘り法（Recursive Backtracker）
    const startX = 1;
    const startY = 1;
    grid[startY][startX] = MAZE_TILE.FLOOR;
    const stack = [[startX, startY]];
    while (stack.length > 0) {
        const [cx, cy] = stack[stack.length - 1];
        const neighbors = [];
        for (const d of MAZE_DIRS) {
            const nx = cx + d.dx * 2;
            const ny = cy + d.dy * 2;
            if (nx > 0 && ny > 0 && nx < n - 1 && ny < n - 1 && grid[ny][nx] === MAZE_TILE.WALL) {
                neighbors.push([nx, ny, cx + d.dx, cy + d.dy]);
            }
        }
        if (neighbors.length > 0) {
            const [nx, ny, wx, wy] = neighbors[Math.floor(rng() * neighbors.length)];
            grid[wy][wx] = MAZE_TILE.FLOOR;
            grid[ny][nx] = MAZE_TILE.FLOOR;
            stack.push([nx, ny]);
        } else {
            stack.pop();
        }
    }

    // 2. 追加ループ通路を開通し、近道用のクイズ扉（🔒）を配置
    const loopCandidates = [];
    for (let y = 1; y < n - 1; y++) {
        for (let x = 1; x < n - 1; x++) {
            if (grid[y][x] !== MAZE_TILE.WALL) continue;
            const horiz = grid[y][x - 1] === MAZE_TILE.FLOOR && grid[y][x + 1] === MAZE_TILE.FLOOR
                && grid[y - 1][x] === MAZE_TILE.WALL && grid[y + 1][x] === MAZE_TILE.WALL;
            const vert = grid[y - 1][x] === MAZE_TILE.FLOOR && grid[y + 1][x] === MAZE_TILE.FLOOR
                && grid[y][x - 1] === MAZE_TILE.WALL && grid[y][x + 1] === MAZE_TILE.WALL;
            if (horiz || vert) loopCandidates.push([x, y]);
        }
    }
    for (let i = loopCandidates.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [loopCandidates[i], loopCandidates[j]] = [loopCandidates[j], loopCandidates[i]];
    }

    const openLoopCount = Math.max(cfg.gates + 1, Math.floor(loopCandidates.length * 0.18));
    const gates = [];
    for (let i = 0; i < Math.min(openLoopCount, loopCandidates.length); i++) {
        const [wx, wy] = loopCandidates[i];
        grid[wy][wx] = MAZE_TILE.FLOOR;
        if (gates.length < cfg.gates) {
            gates.push({ id: gates.length, x: wx, y: wy, opened: false });
        }
    }

    // 3. BFSで最遠地点をゴールに設定（未開錠クイズ扉を通らなくても到達可能であることを保証）
    const gateBlocked = new Set(gates.map(g => `${g.x},${g.y}`));
    const { dist } = bfsMazeDistances(grid, startX, startY, gateBlocked);

    let goalX = n - 2;
    let goalY = n - 2;
    let maxD = -1;
    const allFloors = [];
    const deadEnds = [];
    for (let y = 1; y < n - 1; y++) {
        for (let x = 1; x < n - 1; x++) {
            if (grid[y][x] !== MAZE_TILE.FLOOR || dist[y][x] < 0) continue;
            if (dist[y][x] > maxD) {
                maxD = dist[y][x];
                goalX = x;
                goalY = y;
            }
            if (!(x === startX && y === startY)) {
                allFloors.push({ x, y, d: dist[y][x] });
                let deg = 0;
                for (const dd of MAZE_DIRS) {
                    if (grid[y + dd.dy][x + dd.dx] === MAZE_TILE.FLOOR) deg++;
                }
                if (deg === 1) deadEnds.push({ x, y, d: dist[y][x] });
            }
        }
    }

    const used = new Set([`${startX},${startY}`, `${goalX},${goalY}`]);
    gates.forEach(g => used.add(`${g.x},${g.y}`));

    function pickSpot(candidates, minDist = 2) {
        const valid = candidates.filter(c => !used.has(`${c.x},${c.y}`) && c.d >= minDist);
        if (valid.length === 0) return null;
        const chosen = valid[Math.floor(rng() * valid.length)];
        used.add(`${chosen.x},${chosen.y}`);
        return chosen;
    }

    // 4. ギミック配置（カギ・学びの石碑・お宝・ともしび・ワープ・巡回番人）
    const deadPool = [...deadEnds].sort((a, b) => b.d - a.d);
    const floorPool = [...allFloors].sort((a, b) => b.d - a.d);

    const keys = [];
    for (let i = 0; i < cfg.keys; i++) {
        const spot = pickSpot(deadPool, 3) || pickSpot(floorPool, 3) || pickSpot(floorPool, 1);
        if (spot) {
            keys.push({
                id: i,
                x: spot.x,
                y: spot.y,
                collected: false,
                solvedCount: 0,
                requiredCount: cfg.keyQuizCount
            });
        }
    }

    // 📘 学びの石碑（通路途中のボーナスクイズマス）
    const monuments = [];
    for (let i = 0; i < cfg.monuments; i++) {
        const spot = pickSpot(floorPool, 2);
        if (spot) {
            monuments.push({ id: i, x: spot.x, y: spot.y, cleared: false });
        }
    }

    // 🎁 お宝チェスト
    const chests = [];
    for (let i = 0; i < cfg.chests; i++) {
        const spot = pickSpot(deadPool, 2) || pickSpot(floorPool, 2);
        if (spot) {
            chests.push({ id: i, x: spot.x, y: spot.y, opened: false });
        }
    }

    // 🔦 ともしび台座
    const torches = [];
    for (let i = 0; i < cfg.torches; i++) {
        const spot = pickSpot(floorPool, 3);
        if (spot) {
            torches.push({ id: i, x: spot.x, y: spot.y, lit: false });
        }
    }

    // 🌀 ワープペア
    const warps = [];
    const warpColors = ['#38bdf8', '#c084fc'];
    for (let i = 0; i < cfg.warps; i++) {
        const a = pickSpot(floorPool, 3);
        const b = pickSpot(floorPool, Math.max(4, Math.floor(maxD * 0.55)));
        if (a && b) {
            warps.push({ pairId: i, color: warpColors[i % warpColors.length], x: a.x, y: a.y, tx: b.x, ty: b.y });
            warps.push({ pairId: i, color: warpColors[i % warpColors.length], x: b.x, y: b.y, tx: a.x, ty: a.y });
        }
    }

    // 👾 巡回番人モンスター
    const enemies = [];
    for (let i = 0; i < cfg.enemies; i++) {
        const spot = pickSpot(floorPool, 4) || pickSpot(floorPool, 2);
        if (spot) {
            enemies.push({
                id: i,
                x: spot.x,
                y: spot.y,
                rx: spot.x,
                ry: spot.y,
                dir: Math.floor(rng() * 4),
                moveAcc: 0,
                defeated: false,
                solvedCount: 0
            });
        }
    }

    const totalPotentialQuizzes =
        keys.reduce((s, k) => s + k.requiredCount, 0)
        + gates.length
        + monuments.length
        + chests.length
        + enemies.length * cfg.enemyQuizCount
        + cfg.goalQuizCount;

    return {
        courseId: cfg.id,
        cfg,
        seed: safeSeed,
        size: n,
        grid,
        start: { x: startX, y: startY },
        goal: { x: goalX, y: goalY, solvedCount: 0, requiredCount: cfg.goalQuizCount },
        shortestGoalDist: Math.max(1, maxD),
        keys,
        gates,
        monuments,
        chests,
        torches,
        warps,
        enemies,
        totalPotentialQuizzes
    };
}
