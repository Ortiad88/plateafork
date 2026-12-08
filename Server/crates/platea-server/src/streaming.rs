//! Servizi streaming: film e serie della libreria raggruppati per servizio (Netflix, Prime Video, RaiPlay…),
//! secondo le disponibilità di TMDB (dati JustWatch). Tabelle in `migrations/0029_streaming.sql`.

#[cfg(test)]
mod tests {
    use crate::db::Db;

    pub async fn test_db() -> (tempfile::TempDir, Db) {
        let d = tempfile::tempdir().unwrap();
        let boot = crate::boot::BootConfig {
            bind: String::new(),
            data_dir: d.path().join("data"),
            cache_dir: d.path().join("cache"),
            transcode_dir: d.path().join("tc"),
            log: String::new(),
            web_dir: None,
        };
        std::fs::create_dir_all(&boot.data_dir).unwrap();
        let db = Db::open(&boot).await.unwrap();
        (d, db)
    }

    #[tokio::test]
    async fn seed_has_the_approved_services() {
        let (_d, db) = test_db().await;
        let names: Vec<String> =
            sqlx::query_scalar("SELECT name FROM streaming_services WHERE enabled = 1 ORDER BY position").fetch_all(&db.read).await.unwrap();
        assert_eq!(
            names,
            [
                "Netflix",
                "Prime Video",
                "Disney+",
                "Discovery+",
                "RaiPlay",
                "Mediaset Infinity",
                "Infinity+",
                "HBO Max",
                "NOW",
                "Sky Go",
                "Paramount+",
                "Apple TV",
                "TIMVISION",
                "Crunchyroll",
                "MUBI",
                "Pluto TV",
                "JustWatch TV"
            ]
        );
        let providers = |name: &'static str| {
            let db = db.read.clone();
            async move {
                sqlx::query_scalar::<_, i64>(
                    "SELECT p.provider_id FROM streaming_service_providers p JOIN streaming_services s ON s.id = p.service_id
                     WHERE s.name = ? ORDER BY p.provider_id",
                )
                .bind(name)
                .fetch_all(&db)
                .await
                .unwrap()
            }
        };
        assert_eq!(providers("Prime Video").await.len(), 31);
        assert_eq!(providers("Discovery+").await, [524, 584]);
        assert_eq!(providers("Disney+").await, [337]);
        assert!(providers("Pluto TV").await.is_empty());
        let link: Option<String> =
            sqlx::query_scalar("SELECT link_by_name FROM streaming_services WHERE name = 'JustWatch TV'").fetch_one(&db.read).await.unwrap();
        assert_eq!(link.as_deref(), Some("JustWatch TV"));
        let rakuten: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM streaming_service_providers WHERE provider_id = 35").fetch_one(&db.read).await.unwrap();
        assert_eq!(rakuten, 0);
    }
}
