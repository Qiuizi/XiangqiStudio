// Keep units and viewpoint attached to reported values at the native IPC edge.
// In particular, raw engine scores aren't probabilities, and missing WDL is not a draw.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Side {
    Black,
    White,
    ToMove,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Metric {
    Centipawns(i32),
    Mate(i32),
    EngineScore(i32),
    Points(f64),
    Discs(i16),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Probability(f64);
impl Probability {
    pub fn new(value: f64) -> Option<Self> {
        (0.0..=1.0).contains(&value).then_some(Self(value))
    }
    pub fn get(self) -> f64 {
        self.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Evaluation {
    pub perspective: Side,
    pub metric: Option<Metric>,
    pub win: Option<Probability>,
}
impl Evaluation {
    pub fn new(perspective: Side, metric: Option<Metric>, win: Option<Probability>) -> Self {
        Self {
            perspective,
            metric,
            win,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Candidate<M> {
    pub action: M,
    pub evaluation: Evaluation,
    pub depth_or_visits: Option<u32>,
    pub line: Vec<M>,
}

pub(crate) fn uci_score(kind: &str, value: i32) -> Option<Metric> {
    match kind {
        "cp" => Some(Metric::Centipawns(value)),
        "mate" => Some(Metric::Mate(value)),
        _ => None,
    }
}

// Parsed score semantics for the two UCI clients; keep opaque fields/raw spelling for IPC.
pub(crate) struct UciFrame<'a> {
    text: &'a str,
    pub evaluation: Evaluation,
}
impl<'a> UciFrame<'a> {
    pub fn parse(text: &'a str) -> Option<Self> {
        let mut tokens = text.strip_prefix("info depth ")?.split_ascii_whitespace();
        tokens.next()?.parse::<u32>().ok()?;
        let mut metric = None;
        let mut win = None;
        let mut bound = false;
        while let Some(word) = tokens.next() {
            match word {
                "score" => {
                    let kind = tokens.next()?;
                    metric = tokens
                        .next()?
                        .parse()
                        .ok()
                        .and_then(|value| uci_score(kind, value));
                }
                "wdl" => {
                    let counts = [tokens.next()?, tokens.next()?, tokens.next()?]
                        .map(|v| v.parse::<u16>().ok());
                    if let [Some(w), Some(d), Some(l)] = counts {
                        if u32::from(w) + u32::from(d) + u32::from(l) == 1000 {
                            win = Probability::new(f64::from(w) / 1000.0);
                        }
                    }
                }
                "lowerbound" | "upperbound" => bound = true,
                "pv" | "string" => break,
                _ => {}
            }
        }
        Some(Self {
            text,
            evaluation: Evaluation::new(Side::ToMove, metric, if bound { None } else { win }),
        })
    }
    pub fn text(&self) -> &'a str {
        debug_assert_eq!(self.evaluation.perspective, Side::ToMove);
        self.text
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_missing_or_corrupt_probabilities_without_estimation() {
        for invalid in [f64::NAN, f64::INFINITY, -0.01, 1.01] {
            assert!(Probability::new(invalid).is_none());
        }
        assert_eq!(Probability::new(1.0).map(Probability::get), Some(1.0));
        assert_eq!(uci_score("mate", -3), Some(Metric::Mate(-3)));
        assert!(uci_score("unknown", 1000).is_none());
    }

    #[test]
    fn uci_keeps_side_to_move_bounds_and_exact_odds_distinct() {
        let report = UciFrame::parse("info depth 10 score cp -30 wdl 124 546 330 pv e7e5").unwrap();
        assert_eq!(report.evaluation.perspective, Side::ToMove);
        assert_eq!(report.evaluation.metric, Some(Metric::Centipawns(-30)));
        assert_eq!(report.evaluation.win.map(Probability::get), Some(0.124));
        let bound = UciFrame::parse("info depth 10 score cp 30 lowerbound wdl 124 546 330 pv f7f6")
            .unwrap();
        assert!(bound.evaluation.win.is_none());
    }
}
