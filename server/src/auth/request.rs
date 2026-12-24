use std::net::{IpAddr, SocketAddr};

use axum::extract::ConnectInfo;
use axum::http::HeaderMap;
use axum::http::request::Parts;
use axum::http::uri::Authority;
use ipnet::IpNet;

const PRIVATE_SUFFIXES: [&str; 7] = [
    ".localhost",
    ".local",
    ".lan",
    ".home",
    ".home.arpa",
    ".internal",
    ".ts.net",
];

#[derive(Clone, Debug)]
pub struct RequestMeta {
    pub peer: Option<String>,
    pub client: Option<String>,
    pub scheme: String,
    pub private: bool,
}

fn parse_ip(host: &str) -> Option<IpAddr> {
    host.trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .parse()
        .ok()
}

pub fn is_trusted(host: Option<&str>, entries: &[String]) -> bool {
    let Some(host) = host else { return false };
    if entries.iter().any(|e| e == "*") {
        return true;
    }
    let Some(address) = parse_ip(host) else {
        return false;
    };
    entries.iter().any(|entry| {
        if let Ok(net) = entry.parse::<IpNet>() {
            return net.contains(&address);
        }
        match parse_ip(entry) {
            Some(ip) => ip == address,
            None => {
                tracing::warn!(
                    "Ignoring TRUSTED_PROXIES entry that isn't an IP or network: {entry}"
                );
                false
            }
        }
    })
}

pub fn header<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name).and_then(|v| v.to_str().ok())
}

fn is_private_ip(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(ip) => {
            let [a, b, ..] = ip.octets();
            ip.is_loopback()
                || ip.is_private()
                || ip.is_link_local()
                || (a == 100 && (64..128).contains(&b))
        }
        IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local() || ip.is_unicast_link_local(),
    }
}

fn is_private_host(host: &str) -> bool {
    let Ok(authority) = host.parse::<Authority>() else {
        return false;
    };
    let name = authority.host().trim_end_matches('.').to_lowercase();
    match parse_ip(&name) {
        Some(ip) => is_private_ip(ip),
        None => !name.contains('.') || PRIVATE_SUFFIXES.iter().any(|s| name.ends_with(s)),
    }
}

fn from_private_network(parts: &Parts, peer: Option<IpAddr>) -> bool {
    let all = |name: &str, check: &dyn Fn(&str) -> bool| {
        parts.headers.get_all(name).iter().all(|value| {
            value
                .to_str()
                .is_ok_and(|text| text.split(',').all(|item| check(item.trim())))
        })
    };
    let private_ip = |text: &str| parse_ip(text).is_some_and(is_private_ip);
    peer.is_none_or(is_private_ip)
        && parts.uri.host().is_none_or(is_private_host)
        && ["x-forwarded-for", "x-real-ip", "cf-connecting-ip"]
            .iter()
            .all(|name| all(name, &private_ip))
        && ["host", "x-forwarded-host"]
            .iter()
            .all(|name| all(name, &is_private_host))
}

impl RequestMeta {
    pub fn from_parts(parts: &Parts, trusted: &[String]) -> RequestMeta {
        let address = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|info| info.0.ip());
        let peer = address.map(|ip| ip.to_string());
        let mut client = peer.clone();
        let mut scheme = "http".to_string();
        if is_trusted(peer.as_deref(), trusted) {
            if let Some(proto) = header(&parts.headers, "x-forwarded-proto") {
                let proto = proto.split(',').next().unwrap_or("").trim().to_lowercase();
                if matches!(proto.as_str(), "http" | "https" | "ws" | "wss") {
                    scheme = proto;
                }
            }
            if let Some(forwarded) = header(&parts.headers, "x-forwarded-for") {
                let hosts: Vec<&str> = forwarded
                    .split(',')
                    .map(str::trim)
                    .filter(|h| !h.is_empty())
                    .collect();
                let chosen = hosts
                    .iter()
                    .rev()
                    .find(|host| !is_trusted(Some(host), trusted))
                    .or_else(|| hosts.first());
                if let Some(host) = chosen {
                    client = Some(host.to_string());
                }
            }
        }
        RequestMeta {
            peer,
            client,
            scheme,
            private: from_private_network(parts, address),
        }
    }
}

pub fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    for value in headers.get_all("cookie") {
        let Ok(text) = value.to_str() else { continue };
        for pair in text.split(';') {
            let Some((key, val)) = pair.trim().split_once('=') else {
                continue;
            };
            if key.trim() == name {
                let val = val.trim().trim_matches('"');
                return Some(
                    percent_encoding::percent_decode_str(val)
                        .decode_utf8_lossy()
                        .into_owned(),
                );
            }
        }
    }
    None
}

pub fn set_cookie(
    name: &str,
    value: &str,
    max_age: Option<i64>,
    same_site: &str,
    secure: bool,
) -> String {
    let mut parts = vec![format!("{name}={value}"), "HttpOnly".to_string()];
    if let Some(age) = max_age {
        parts.push(format!("Max-Age={age}"));
    }
    parts.push("Path=/".into());
    parts.push(format!("SameSite={same_site}"));
    if secure {
        parts.push("Secure".into());
    }
    parts.join("; ")
}

pub fn delete_cookie(name: &str) -> String {
    format!("{name}=\"\"; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path=/; SameSite=lax")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trusts_networks_and_addresses() {
        let entries = vec!["127.0.0.1".to_string(), "10.0.0.0/8".to_string()];
        assert!(is_trusted(Some("127.0.0.1"), &entries));
        assert!(is_trusted(Some("10.2.3.4"), &entries));
        assert!(!is_trusted(Some("192.168.1.2"), &entries));
        assert!(!is_trusted(None, &entries));
        assert!(is_trusted(Some("8.8.8.8"), &["*".to_string()]));
        let defaults = vec!["127.0.0.1".to_string(), "::1".to_string()];
        assert!(is_trusted(Some("::1"), &defaults));
        assert!(!is_trusted(Some("10.0.0.5"), &defaults));
        assert!(!is_trusted(Some("testclient"), &defaults));
        let mixed = vec!["10.0.0.0/8".to_string(), "192.168.1.2".to_string()];
        assert!(is_trusted(Some("192.168.1.2"), &mixed));
        assert!(!is_trusted(Some("172.17.0.1"), &mixed));
    }

    #[test]
    fn only_private_addresses_and_names_count_as_private() {
        let private = |peer: &str, headers: &[(&str, &str)]| {
            let mut request = axum::http::Request::builder().uri("/");
            for (name, value) in headers {
                request = request.header(*name, *value);
            }
            let (parts, _) = request.body(()).unwrap().into_parts();
            from_private_network(&parts, peer.parse().ok())
        };
        for peer in [
            "127.0.0.1",
            "::1",
            "::ffff:10.0.0.2",
            "192.168.1.4",
            "100.101.1.1",
            "fd7a::1",
        ] {
            assert!(private(peer, &[]), "{peer}");
        }
        for peer in ["8.8.8.8", "::ffff:8.8.8.8", "100.128.0.1", "2001:db8::1"] {
            assert!(!private(peer, &[]), "{peer}");
        }
        for host in [
            "localhost:8000",
            "[::1]:8000",
            "192.168.1.4:8000",
            "nas",
            "mac.local",
            "box.tail1.ts.net",
        ] {
            assert!(private("127.0.0.1", &[("host", host)]), "{host}");
        }
        for (name, value) in [
            ("host", "notes.example.com"),
            ("host", "8.8.8.8:8000"),
            ("host", "local.example.com"),
            ("x-forwarded-host", "notes.example.com"),
            ("x-forwarded-for", "8.8.8.8"),
            ("x-forwarded-for", "10.0.0.1, 8.8.8.8"),
            ("x-forwarded-for", "unknown"),
            ("x-real-ip", "8.8.8.8"),
            ("cf-connecting-ip", "8.8.8.8"),
        ] {
            assert!(!private("127.0.0.1", &[(name, value)]), "{name}: {value}");
        }
    }
}
