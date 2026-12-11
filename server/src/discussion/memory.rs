use super::{Message, Role};

pub(super) const MAX_MESSAGES: usize = 40;
pub(super) const MAX_RECEIVED: usize = 100_000;
const BUDGET: usize = 24_000;
const RECENT: usize = 2;
const RECENT_CHARS: usize = 8_000;
const OLDER_CHARS: usize = 1_000;
const RECALLED_QUESTIONS: usize = 10;
const RECALLED_CHARS: usize = 120;

fn shorten(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((end, _)) => format!("{} […]", &text[..end]),
        None => text.to_string(),
    }
}

pub(super) fn fit(history: &[Message]) -> Vec<Message> {
    let mut exchanges: Vec<&[Message]> = Vec::new();
    let mut start = 0;
    for (index, message) in history.iter().enumerate().skip(1) {
        if matches!(message.role, Role::User) {
            exchanges.push(&history[start..index]);
            start = index;
        }
    }
    if start < history.len() {
        exchanges.push(&history[start..]);
    }

    let mut kept: Vec<Vec<Message>> = Vec::new();
    let mut spent = 0;
    for (age, exchange) in exchanges.iter().rev().enumerate() {
        let max = if age < RECENT {
            RECENT_CHARS
        } else {
            OLDER_CHARS
        };
        let messages: Vec<Message> = exchange
            .iter()
            .map(|message| Message {
                role: message.role.clone(),
                content: shorten(&message.content, max),
            })
            .collect();
        let size: usize = messages.iter().map(|m| m.content.chars().count()).sum();
        if age > 0 && spent + size > BUDGET {
            break;
        }
        spent += size;
        kept.push(messages);
    }

    let dropped = &exchanges[..exchanges.len() - kept.len()];
    kept.reverse();
    let mut fitted: Vec<Message> = kept.into_iter().flatten().collect();
    let earlier: Vec<String> = dropped
        .iter()
        .rev()
        .filter_map(|exchange| exchange.first())
        .filter(|message| matches!(message.role, Role::User))
        .take(RECALLED_QUESTIONS)
        .map(|message| format!("- {}", shorten(&message.content, RECALLED_CHARS)))
        .collect();
    if let Some(first) = fitted.first_mut()
        && matches!(first.role, Role::User)
        && !earlier.is_empty()
    {
        let list = earlier.into_iter().rev().collect::<Vec<_>>().join("\n");
        first.content = format!(
            "(Earlier in this conversation, no longer shown, I asked:\n{list})\n\n{}",
            first.content
        );
    }
    fitted
}

#[cfg(test)]
mod tests {
    use super::*;

    fn talk(sizes: &[usize]) -> Vec<Message> {
        sizes
            .iter()
            .enumerate()
            .flat_map(|(n, size)| {
                [
                    Message {
                        role: Role::User,
                        content: format!("question {n}"),
                    },
                    Message {
                        role: Role::Assistant,
                        content: "a".repeat(*size),
                    },
                ]
            })
            .collect()
    }

    fn size(messages: &[Message]) -> usize {
        messages.iter().map(|m| m.content.chars().count()).sum()
    }

    #[test]
    fn a_long_last_answer_is_shortened_not_forgotten() {
        let fitted = fit(&talk(&[40_000]));
        assert_eq!(fitted.len(), 2);
        assert_eq!(fitted[0].content, "question 0");
        assert!(fitted[1].content.starts_with("aaaa") && fitted[1].content.ends_with("[…]"));
    }

    #[test]
    fn older_turns_shrink_then_leave_a_list_of_questions() {
        let short = fit(&talk(&[3_000, 10, 10, 10]));
        assert_eq!(short.len(), 8);
        assert!(size(&short) < 1_200);

        let long = fit(&talk(&[900; 40]));
        assert!(long.len() < 80);
        assert!(size(&long) < BUDGET + 2_000);
        assert!(long[0].content.contains("no longer shown"));
        assert!(long[0].content.contains("- question"));
        assert_eq!(long.last().unwrap().content.len(), 900);
        assert!(matches!(long[0].role, Role::User));
    }

    #[test]
    fn nothing_in_means_nothing_out() {
        assert!(fit(&[]).is_empty());
    }
}
