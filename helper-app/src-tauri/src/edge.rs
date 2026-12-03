// What the Helper allows when it talks to the owner's own Lightpost server (an address the
// owner typed, on a name of their own). Nothing here touches the network or the window: it
// only decides what is acceptable, so it can be tested on its own (`cargo test` or
// `rustc --test src/edge.rs`).

/// The origin of a server address the owner typed: `https://host[:port]`, lower case, or None.
///
/// Only secure addresses on a public-looking name are accepted: no user name or password, no
/// numeric (IP) addresses, no `localhost` and no names that only exist on a local network.
pub fn origin_of(input: &str) -> Option<String> {
    let lowered = input.trim().to_ascii_lowercase();
    let rest = lowered.strip_prefix("https://")?;
    let (host_port, tail) = match rest.find(['/', '?', '#']) {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, ""),
    };
    // Anything after the name may only be a path; no userinfo can hide in what we keep.
    let _ = tail;
    let (host, port) = match host_port.rsplit_once(':') {
        Some((h, p)) => (h, Some(p)),
        None => (host_port, None),
    };
    if let Some(p) = port {
        if !p.bytes().all(|b| b.is_ascii_digit()) || !p.parse::<u16>().is_ok_and(|n| n > 0) {
            return None;
        }
    }
    let host = host.to_string();
    let labels: Vec<&str> = host.split('.').collect();
    let valid_label = |l: &&str| {
        !l.is_empty()
            && l.len() <= 63
            && !l.starts_with('-')
            && !l.ends_with('-')
            && l.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    };
    if labels.len() < 2 || host.len() > 253 || !labels.iter().all(valid_label) {
        return None;
    }
    // A name that ends in a number is an IP address (or close enough to one).
    if labels.last().is_some_and(|l| l.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    let local = ["localhost", "local", "internal", "lan", "home", "corp", "test", "invalid", "example"];
    if labels.last().is_some_and(|l| local.contains(l)) {
        return None;
    }
    Some(match port {
        Some("443") | None => format!("https://{host}"),
        Some(p) => format!("https://{host}:{p}"),
    })
}

/// A path on the server the Helper may ask for: it starts with one slash, and is made only of
/// letters, digits and the few marks the server's own addresses use.
pub fn safe_path(path: &str) -> bool {
    path.len() <= 200
        && path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains("..")
        && path
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/-_.?=&%".contains(&b))
}

/// The only kinds of request the Helper makes of the server.
pub fn safe_method(method: &str) -> bool {
    method == "GET" || method == "POST"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_a_workers_dev_or_own_domain_address() {
        assert_eq!(origin_of("https://lightpost-edge.rosa.workers.dev").as_deref(), Some("https://lightpost-edge.rosa.workers.dev"));
        assert_eq!(origin_of(" HTTPS://Edge.RosasBakery.com/some/path?x=1 ").as_deref(), Some("https://edge.rosasbakery.com"));
        assert_eq!(origin_of("https://edge.rosasbakery.com:443").as_deref(), Some("https://edge.rosasbakery.com"));
        assert_eq!(origin_of("https://edge.rosasbakery.com:8443/").as_deref(), Some("https://edge.rosasbakery.com:8443"));
    }

    #[test]
    fn refuses_everything_else() {
        for bad in [
            "", "http://edge.rosasbakery.com", "edge.rosasbakery.com", "ftp://x.example.com",
            "https://", "https://localhost", "https://localhost:8080", "https://printer.local",
            "https://intranet.internal", "https://127.0.0.1", "https://10.0.0.5:8443", "https://[::1]",
            "https://user:pw@edge.rosasbakery.com", "https://user@edge.rosasbakery.com",
            "https://-bad.rosasbakery.com", "https://bad-.rosasbakery.com", "https://a..b.com",
            "https://edge.rosasbakery.com:", "https://edge.rosasbakery.com:0", "https://edge.rosasbakery.com:99999",
            "https://edge.rosasbakery.com:80a", "https://nodots", "https://exa mple.com", "https://x.test",
        ] {
            assert_eq!(origin_of(bad), None, "{bad}");
        }
        assert_eq!(origin_of(&format!("https://{}.com", "a".repeat(64))), None);
        assert_eq!(origin_of(&format!("https://{}.com", "a.".repeat(130))), None);
    }

    #[test]
    fn paths_are_the_servers_own_and_nothing_else() {
        for good in ["/", "/admin/check", "/admin/tickets?status=all&limit=50", "/admin/tickets/7/reply", "/admin/subscribers/a%40b.co"] {
            assert!(safe_path(good), "{good}");
        }
        for bad in ["", "admin", "//evil.example/x", "/../etc", "/a/../b", "/a b", "/a\\b", "/a#b", "/x@y", &format!("/{}", "a".repeat(200))] {
            assert!(!safe_path(bad), "{bad}");
        }
    }

    #[test]
    fn only_reading_and_posting() {
        assert!(safe_method("GET") && safe_method("POST"));
        assert!(!safe_method("DELETE") && !safe_method("PUT") && !safe_method("get"));
    }
}
