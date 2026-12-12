//! CEL Ninefold. Board-major moves (9 * local board + cell, both row-major).
//! A claimed board REMAINS PLAYABLE until full. The winning masks are part
//! of the position: the 81 squares alone cannot tell which line came first.
use std::sync::{
    atomic::{AtomicBool, Ordering},
    OnceLock,
};
use std::time::{Duration, Instant};

const LINES: [u16; 8] = [7, 56, 448, 73, 146, 292, 273, 84];
const WEIGHT: [i32; 9] = [3, 2, 3, 2, 4, 2, 3, 2, 3];
const ALL: u16 = 511;
const MATE: i32 = 100_000;
const INF: i32 = 120_000;
const ANY: u8 = 9;
const NO_MOVE: u8 = 255;

fn bit(i: u8) -> u16 {
    1 << i
}
fn won(mask: u16) -> bool {
    LINES.iter().any(|l| mask & l == *l)
}
fn take(bits: &mut u16) -> u8 {
    let i = bits.trailing_zeros() as u8;
    *bits &= *bits - 1;
    i
}

#[derive(Clone, Copy, Default, Debug)]
struct Local {
    value: i32,
    threats: [u16; 2],
}
fn potential(a: u16, b: u16) -> (i32, u16) {
    let mut score = 0;
    let mut threats = 0;
    for line in LINES {
        if line & b != 0 {
            continue;
        }
        match (line & a).count_ones() {
            1 => score += 6,
            2 => {
                score += 33;
                threats |= line & !a;
            }
            _ => {}
        }
    }
    if threats.count_ones() > 1 {
        score += 20;
    }
    (score, threats)
}
fn local_table() -> &'static [Local] {
    static TABLE: OnceLock<Box<[Local]>> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut data = vec![Local::default(); 1 << 18];
        for x in 0..=ALL {
            let mut o = ALL ^ x;
            loop {
                let (a, tx) = potential(x, o);
                let (b, to) = potential(o, x);
                data[((x as usize) << 9) | o as usize] = Local {
                    value: a - b,
                    threats: [tx, to],
                };
                if o == 0 {
                    break;
                }
                o = (o - 1) & !x;
            }
        }
        data.into_boxed_slice()
    })
}

#[derive(Clone, Copy, Debug)]
struct Position {
    marks: [[u16; 9]; 2],
    claims: [u16; 2],
    full: u16,
    forced: u8,
    ply: u8,
    hash: u64,
}
fn mix(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e3779b97f4a7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
    x ^ (x >> 31)
}
impl Position {
    fn initial() -> Self {
        Self {
            marks: [[0; 9]; 2],
            claims: [0; 2],
            full: 0,
            forced: ANY,
            ply: 0,
            hash: 0,
        }
    }
    fn replay(moves: &[u8]) -> Result<Self, String> {
        if moves.len() > 81 {
            return Err("棋谱超过 81 手".into());
        }
        let mut p = Self::initial();
        for &m in moves {
            if !p.legal(m) {
                return Err(format!("第 {} 步不合法", p.ply + 1));
            }
            p = p.next(m);
        }
        Ok(p)
    }
    fn turn(&self) -> usize {
        (self.ply & 1) as usize
    }
    fn open(&self) -> u16 {
        if self.forced == ANY {
            ALL ^ self.full
        } else {
            bit(self.forced)
        }
    }
    fn empty(&self, b: usize) -> u16 {
        ALL ^ (self.marks[0][b] | self.marks[1][b])
    }
    fn decided(&self) -> bool {
        won(self.claims[1 - self.turn()])
    }
    fn finished(&self) -> bool {
        self.decided() || self.full == ALL
    }
    fn legal(&self, m: u8) -> bool {
        m < 81
            && !self.finished()
            && self.open() & bit(m / 9) != 0
            && self.empty((m / 9) as usize) & bit(m % 9) != 0
    }
    fn key(&self) -> u64 {
        self.hash ^ mix(200 + self.forced as u64)
    }
    fn next(&self, m: u8) -> Self {
        let mut p = *self;
        let i = p.turn();
        let b = (m / 9) as usize;
        let c = m % 9;
        let square = bit(m / 9);
        p.marks[i][b] |= bit(c);
        p.hash ^= mix(i as u64 * 81 + m as u64);
        if (p.claims[0] | p.claims[1]) & square == 0 && won(p.marks[i][b]) {
            p.claims[i] |= square;
            p.hash ^= mix(162 + i as u64 * 9 + b as u64);
        }
        if p.empty(b) == 0 {
            p.full |= square
        }
        p.forced = if p.full & bit(c) != 0 { ANY } else { c };
        p.ply += 1;
        p
    }
    fn local(&self, b: usize, t: &[Local]) -> Local {
        t[((self.marks[0][b] as usize) << 9) | self.marks[1][b] as usize]
    }
    fn evaluation(&self, t: &[Local]) -> i32 {
        let [x, o] = self.claims;
        let dead = self.full & !(x | o);
        let mut weight = [0; 9];
        let mut score = 0;
        for l in LINES {
            if l & dead != 0 || (l & x != 0 && l & o != 0) {
                continue;
            }
            let count = (l & (x | o)).count_ones() as usize;
            let value = [0, 190, 1420, 0][count];
            score += if l & o != 0 { -value } else { value };
            let mut open = l & !(x | o);
            while open != 0 {
                weight[take(&mut open) as usize] += [1, 2, 8, 0][count]
            }
        }
        let me = self.turn();
        let mut bonus = 0;
        for (b, &w) in weight.iter().enumerate() {
            if w == 0 {
                continue;
            }
            let v = self.local(b, t);
            score += w * v.value;
            if self.open() & bit(b as u8) != 0 && v.threats[me] != 0 {
                if won(self.claims[me] | bit(b as u8)) {
                    return MATE - 1 - self.ply as i32;
                }
                bonus = bonus.max(w * 74);
            }
        }
        (if me == 0 { score } else { -score }) + bonus + if self.forced == ANY { 70 } else { 0 }
    }
    fn ordered(&self, t: &[Local], preferred: u8) -> Moves {
        let mut moves = Moves::default();
        let me = self.turn();
        let claimed = self.claims[0] | self.claims[1];
        let mut boards = self.open();
        while boards != 0 {
            let board = take(&mut boards);
            let b = board as usize;
            let mut cells = self.empty(b);
            let threats = if claimed & bit(board) == 0 {
                self.local(b, t).threats
            } else {
                [0; 2]
            };
            let finish = won(self.claims[me] | bit(board));
            let defend = won(self.claims[1 - me] | bit(board));
            while cells != 0 {
                let cell = take(&mut cells);
                let m = 9 * board + cell;
                let mut priority = WEIGHT[cell as usize] + WEIGHT[b];
                if threats[me] & bit(cell) != 0 {
                    priority += if finish { 90000 } else { 2900 }
                }
                if threats[1 - me] & bit(cell) != 0 {
                    priority += if defend { 2600 } else { 1600 }
                }
                if self.full & bit(cell) != 0 {
                    priority -= 280
                } else if cell != board
                    && claimed & bit(cell) == 0
                    && self.local(cell as usize, t).threats[1 - me] != 0
                {
                    priority -= if won(self.claims[1 - me] | bit(cell)) {
                        50000
                    } else {
                        1900
                    };
                }
                if m == preferred {
                    priority += 200000
                }
                moves.add(m, priority)
            }
        }
        moves
    }
}
struct Moves {
    items: [(u8, i32); 81],
    len: usize,
}
impl Default for Moves {
    fn default() -> Self {
        Self {
            items: [(0, 0); 81],
            len: 0,
        }
    }
}
impl Moves {
    fn add(&mut self, m: u8, priority: i32) {
        let mut i = self.len;
        while i > 0 && self.items[i - 1].1 < priority {
            self.items[i] = self.items[i - 1];
            i -= 1;
        }
        self.items[i] = (m, priority);
        self.len += 1
    }
    fn iter(&self) -> impl Iterator<Item = u8> + '_ {
        self.items[..self.len].iter().map(|p| p.0)
    }
}

#[derive(Clone, Copy, Default)]
struct Entry {
    key: u64,
    score: i32,
    depth: u8,
    best: u8,
    bound: i8,
}
struct Search<'a> {
    cancelled: &'a AtomicBool,
    deadline: Instant,
    tt: Box<[Entry]>,
    nodes: u64,
    local: &'static [Local],
}
impl Search<'_> {
    fn stopped(&self) -> bool {
        self.cancelled.load(Ordering::Relaxed) || Instant::now() >= self.deadline
    }
    fn negamax(&mut self, p: Position, d: u8, mut alpha: i32, mut beta: i32) -> Option<i32> {
        self.nodes += 1;
        if self.nodes & 511 == 0 && self.stopped() {
            return None;
        }
        if p.decided() {
            return Some(p.ply as i32 - MATE);
        }
        if p.full == ALL {
            return Some(0);
        }
        if d == 0 {
            return Some(p.evaluation(self.local));
        }
        let key = p.key();
        let idx = (key as usize) & (self.tt.len() - 1);
        let prev = self.tt[idx];
        let mut preferred = NO_MOVE;
        if prev.key == key && prev.depth > 0 {
            preferred = prev.best;
            if prev.depth >= d {
                match prev.bound {
                    -1 => beta = beta.min(prev.score),
                    1 => alpha = alpha.max(prev.score),
                    _ => return Some(prev.score),
                }
                if alpha >= beta {
                    return Some(prev.score);
                }
            }
        }
        let (start, end) = (alpha, beta);
        let mut score = -INF;
        let mut best = NO_MOVE;
        let moves = p.ordered(self.local, preferred);
        for m in moves.iter() {
            let next = p.next(m);
            let mut v = if best == NO_MOVE {
                -self.negamax(next, d - 1, -beta, -alpha)?
            } else {
                -self.negamax(next, d - 1, -alpha - 1, -alpha)?
            };
            if best != NO_MOVE && v > alpha && v < beta {
                v = -self.negamax(next, d - 1, -beta, -alpha)?
            }
            if v > score {
                score = v;
                best = m
            }
            alpha = alpha.max(v);
            if alpha >= beta {
                break;
            }
        }
        self.tt[idx] = Entry {
            key,
            depth: d,
            best,
            score,
            bound: if score <= start {
                -1
            } else if score >= end {
                1
            } else {
                0
            },
        };
        Some(score)
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Candidate {
    pub square: u8,
    pub score: i32,
}
#[derive(Debug)]
pub struct Analysis {
    pub candidates: Vec<Candidate>,
    pub nodes: u64,
    pub depth: u8,
    pub elapsed_ms: u64,
}
pub fn analyze(
    moves: &[u8],
    budget_ms: u64,
    count: usize,
    max_depth: u8,
    cancel: &AtomicBool,
) -> Result<Analysis, String> {
    let p = Position::replay(moves)?;
    if p.finished() {
        return Err("棋局已结束".into());
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("搜索已取消".into());
    }
    let start = Instant::now();
    let k = count.clamp(1, 4);
    let mut search = Search {
        cancelled: cancel,
        deadline: start + Duration::from_millis(budget_ms.clamp(25, 15000)),
        tt: vec![Entry::default(); 1 << 18].into_boxed_slice(),
        nodes: 0,
        local: local_table(),
    };
    let initial = p.ordered(search.local, NO_MOVE);
    let mut order = initial.iter().collect::<Vec<_>>();
    let mut candidates = vec![];
    let mut depth = 0;
    // Keep ONLY fully searched iterations. Fail-lows outside the best k are
    // discarded. Each displayed variation therefore has an exact root score
    // at the reported depth rather than a lower or upper bound.
    'deepening: for d in 1..=max_depth.clamp(1, 81 - p.ply) {
        let mut best = Vec::<Candidate>::with_capacity(k + 1);
        for &m in &order {
            if d > 1 && search.stopped() {
                break 'deepening;
            }
            let floor = if best.len() < k {
                -INF
            } else {
                best[k - 1].score
            };
            let Some(value) = search.negamax(p.next(m), d - 1, -INF, -floor) else {
                break 'deepening;
            };
            let score = -value;
            if score > floor {
                let rank = best.partition_point(|prev| prev.score >= score);
                best.insert(rank, Candidate { square: m, score });
                best.truncate(k)
            }
        }
        depth = d;
        candidates = best;
        if candidates[0].score >= MATE - 1 - p.ply as i32 {
            break;
        }
        order.sort_by_key(|m| candidates.iter().position(|v| v.square == *m).unwrap_or(k));
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("搜索已取消".into());
    }
    Ok(Analysis {
        candidates,
        depth,
        nodes: search.nodes,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    fn sample(id: &str) -> Vec<u8> {
        let data: std::collections::HashMap<String, Vec<u8>> =
            serde_json::from_str(include_str!("../../tests/ultimate-fixtures.json")).unwrap();
        data[id].clone()
    }
    #[test]
    fn owner_survives_second_line() {
        let game = sample("doubled");
        let p = Position::replay(&game).unwrap();
        assert!(won(p.marks[0][5]) && won(p.marks[1][5]));
        assert_eq!(p.claims[0] & bit(5), 0);
        assert_ne!(p.claims[1] & bit(5), 0);
        assert_eq!(p.forced, 3);
    }
    #[test]
    fn claimed_does_not_mean_closed() {
        let game = sample("replayed");
        let p = Position::replay(&game[..9]).unwrap();
        assert_eq!(p.forced, 3);
        assert!(p.legal(game[9]));
        assert!(!p.legal(1));
        assert!(!p.legal(28));
        assert_eq!(p.claims, p.next(game[9]).claims);
        let released = Position::replay(&sample("free")).unwrap();
        assert_eq!(released.forced, ANY);
        assert_eq!(released.ordered(local_table(), NO_MOVE).len, 42);
    }
    #[test]
    fn accepts_only_replayable_histories() {
        for moves in [&[81u8][..], &[40, 40], &[40, 1], &[0; 82]] {
            assert!(Position::replay(moves).is_err())
        }
        let mut played = sample("O");
        assert!(Position::replay(&played).unwrap().decided());
        played.push(15);
        assert!(Position::replay(&played).is_err());
        let draw = Position::replay(&sample("draw")).unwrap();
        assert!(draw.finished() && !draw.decided());
        assert!(Position::replay(&sample("X")).unwrap().decided());
    }
    #[test]
    fn converts_wins_and_reports_distinct_legal_candidates() {
        for id in ["X", "O"] {
            let mut game = sample(id);
            game.pop();
            let pos = Position::replay(&game).unwrap();
            let r = analyze(&game, 100, 4, 12, &AtomicBool::new(false)).unwrap();
            assert!(pos.next(r.candidates[0].square).decided());
            assert_eq!(r.candidates[0].score, MATE - pos.ply as i32 - 1);
        }
        let p = Position::initial();
        let r = analyze(&[], 50, 4, 81, &AtomicBool::new(false)).unwrap();
        assert_eq!(r.candidates.len(), 4);
        assert!(r.candidates.iter().all(|v| p.legal(v.square)));
        assert!(r.candidates.windows(2).all(|a| a[0].score >= a[1].score));
        assert_eq!(
            r.candidates
                .iter()
                .map(|v| v.square)
                .collect::<std::collections::HashSet<_>>()
                .len(),
            4
        );
        assert!(analyze(&[], 100, 1, 4, &AtomicBool::new(true)).is_err());
    }
    fn exact(p: Position) -> i32 {
        if p.decided() {
            return p.ply as i32 - MATE;
        }
        if p.full == ALL {
            return 0;
        }
        (0..81)
            .filter(|&m| p.legal(m))
            .map(|m| -exact(p.next(m)))
            .max()
            .unwrap()
    }
    #[test]
    fn compare_against_exhaustive_minimax() {
        for id in ["draw", "X", "O"] {
            let game = sample(id);
            for i in game.len() - 6..game.len() {
                let p = Position::replay(&game[..i]).unwrap();
                let mut all = (0..81)
                    .filter(|&m| p.legal(m))
                    .map(|m| -exact(p.next(m)))
                    .collect::<Vec<_>>();
                all.sort_unstable_by(|a, b| b.cmp(a));
                let r = analyze(&game[..i], 1500, 4, 81, &AtomicBool::new(false)).unwrap();
                if r.candidates[0].score >= MATE - p.ply as i32 - 1 {
                    assert_eq!(r.candidates[0].score, all[0]);
                } else {
                    for (v, &score) in r.candidates.iter().zip(&all) {
                        assert_eq!(v.score, score);
                        assert_eq!(v.score, -exact(p.next(v.square)));
                    }
                }
            }
        }
    }
}
