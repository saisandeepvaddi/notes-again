use std::collections::{HashMap, HashSet};
use std::ops::Deref;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::Instant;

use crate::auth::external::JwksCache;
use crate::config::Config;
use crate::db::Pool;

pub struct Inner {
    pub db: Pool,
    pub config: Config,
    pub login_failures: Mutex<HashMap<String, Vec<Instant>>>,
    pub password_checks: Arc<tokio::sync::Semaphore>,
    pub jwks: JwksCache,
    pub http: reqwest::Client,
    pub sync_lock: tokio::sync::Mutex<()>,
    pub sync_running: AtomicBool,
    pub snapshot_lock: tokio::sync::Mutex<()>,
    pub backup_dir_override: RwLock<Option<PathBuf>>,
    pub restart: Arc<tokio::sync::Notify>,
    pub desktop_port: OnceLock<u16>,
    pub lan: tokio::sync::Mutex<Option<crate::lan::LanListener>>,
    pub discussion_slots: Arc<tokio::sync::Semaphore>,
    pub signins: crate::discussion::SignIns,
    pub opened_files: Mutex<HashSet<PathBuf>>,
}

#[derive(Clone)]
pub struct AppState(Arc<Inner>);

impl Deref for AppState {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl AppState {
    pub fn new(db: Pool, config: Config) -> AppState {
        AppState(Arc::new(Inner {
            db,
            config,
            login_failures: Mutex::new(HashMap::new()),
            password_checks: Arc::new(tokio::sync::Semaphore::new(2)),
            jwks: JwksCache::default(),
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(10))
                .build()
                .expect("an HTTP client"),
            sync_lock: tokio::sync::Mutex::new(()),
            sync_running: AtomicBool::new(false),
            snapshot_lock: tokio::sync::Mutex::new(()),
            backup_dir_override: RwLock::new(None),
            restart: Arc::new(tokio::sync::Notify::new()),
            desktop_port: OnceLock::new(),
            lan: tokio::sync::Mutex::new(None),
            discussion_slots: Arc::new(tokio::sync::Semaphore::new(2)),
            signins: Default::default(),
            opened_files: Mutex::new(HashSet::new()),
        }))
    }

    pub fn backup_dir(&self) -> PathBuf {
        self.backup_dir_override
            .read()
            .unwrap()
            .clone()
            .unwrap_or_else(|| self.config.backup_dir())
    }

    pub fn syncing(&self) -> bool {
        self.sync_running.load(Ordering::SeqCst)
    }
}
