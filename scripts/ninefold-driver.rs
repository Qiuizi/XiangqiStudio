#[path = "../src-tauri/src/ultimate.rs"]
mod ultimate;
use std::io::{self, BufRead};
use std::sync::atomic::AtomicBool;
fn main() {
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let mut fields = line.split_whitespace();
        let ms = fields.next().unwrap().parse().unwrap();
        let moves: Vec<u8> = fields.map(|s| s.parse().unwrap()).collect();
        let a = ultimate::analyze(&moves, ms, 1, 81, &AtomicBool::new(false)).unwrap();
        println!("{} {} {} {}", a.candidates[0].square, a.depth, a.nodes, a.elapsed_ms);
    }
}
