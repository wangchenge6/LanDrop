pub mod autostart;
pub mod cli;
pub mod clipboard;
pub mod config;
pub mod network;
pub mod notify;
pub mod ops;
pub mod protocol;
pub mod state;
pub mod transfer;
pub mod update;

#[cfg(test)]
mod tests {
    use crate::clipboard::{cleanup_pasted_files, inspect_paths, save_pasted_image};
    use crate::network::{list_interfaces, send_bye_sync, spawn_discovery, DiscoveryConfig};
    use crate::notify::{build_toast_xml, escape_xml};
    use crate::ops;
    use crate::protocol::{
        sanitize_filename, sanitize_rel_path, unique_dest_dir, unique_dest_path, GroupInfo,
    };
    use crate::state::{AppState, EventSink, TransferEvent};
    use crate::transfer::{
        bind_tcp_listener, connect_peer_manual, notify_group_leave, scan_folder, send_chat,
        send_custom_group_chat, send_group_chat, spawn_tcp_server, start_send_file,
        start_send_folder_with_plan, sync_group_to_members,
    };
    use std::collections::HashMap;
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};
    use tokio::sync::broadcast;

    struct TestSink {
        tx: broadcast::Sender<(String, serde_json::Value)>,
        events: Mutex<Vec<(String, serde_json::Value)>>,
    }

    impl TestSink {
        fn new() -> Self {
            let (tx, _) = broadcast::channel(256);
            Self {
                tx,
                events: Mutex::new(Vec::new()),
            }
        }
        fn subscribe(&self) -> broadcast::Receiver<(String, serde_json::Value)> {
            self.tx.subscribe()
        }
        fn snapshot(&self) -> Vec<(String, serde_json::Value)> {
            self.events.lock().unwrap().clone()
        }
    }

    impl EventSink for TestSink {
        fn emit(&self, event: &str, payload: serde_json::Value) {
            self.events
                .lock()
                .unwrap()
                .push((event.to_string(), payload.clone()));
            let _ = self.tx.send((event.to_string(), payload));
        }
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("landrop-test-{}-{}", tag, uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    async fn spawn_node(
        name: &str,
        save_dir: PathBuf,
        auto_accept: bool,
        disc_port: u16,
    ) -> (Arc<AppState>, Arc<TestSink>, DiscoveryConfig) {
        let listener = bind_tcp_listener(0).await.unwrap();
        let tcp_port = listener.local_addr().unwrap().port();
        let sink = Arc::new(TestSink::new());
        let state = Arc::new(AppState::new(
            uuid::Uuid::new_v4().to_string(),
            name.to_string(),
            "Windows".to_string(),
            tcp_port,
            disc_port,
            save_dir,
            auto_accept,
            None,
            true,
            true,
            false,
            Vec::new(),
            false,
            None,
            None,
            sink.clone(),
        ));
        spawn_tcp_server(state.clone(), listener);
        let cfg = DiscoveryConfig {
            port: disc_port,
            enable_broadcast: false,
            announce_interval: Duration::from_millis(200),
            peer_ttl: Duration::from_secs(3),
            ..DiscoveryConfig::with_port(disc_port)
        };
        if disc_port != 0 {
            spawn_discovery(state.clone(), cfg.clone());
        }
        (state, sink, cfg)
    }

    async fn wait_for_transfer_status(
        sink: &TestSink,
        rx: &mut broadcast::Receiver<(String, serde_json::Value)>,
        id: &str,
        target: &str,
    ) -> TransferEvent {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
        loop {
            for (ev, val) in sink.snapshot() {
                if ev == "transfer-update" {
                    if let Ok(te) = serde_json::from_value::<TransferEvent>(val) {
                        if te.id == id && te.status == target {
                            return te;
                        }
                    }
                }
            }
            let rem = deadline.saturating_duration_since(tokio::time::Instant::now());
            if rem.is_zero() {
                panic!("timed out waiting for transfer {id} -> {target}");
            }
            let _ = tokio::time::timeout(Duration::from_millis(100), rx.recv()).await;
        }
    }

    #[test]
    fn test_interfaces_sanitize_and_toast_xml() {
        let ifaces = list_interfaces();
        for i in &ifaces {
            assert!(i.ip.parse::<std::net::Ipv4Addr>().is_ok());
        }

        assert_eq!(sanitize_filename("../../evil/secret.txt"), "secret.txt");
        assert_eq!(sanitize_filename(r"C:\Users\a\报:告?.pdf"), "报_告_.pdf");
        assert_eq!(sanitize_filename("CON.txt"), "_CON.txt");
        assert_eq!(sanitize_filename("   ...  "), "unnamed_file");

        assert!(sanitize_rel_path("../etc/passwd").is_err());
        assert!(sanitize_rel_path("a/../../b").is_err());
        assert!(sanitize_rel_path("").is_err());
        let ok_rel = sanitize_rel_path("子目录/sub/测试?.txt").unwrap();
        assert_eq!(ok_rel, PathBuf::from("子目录").join("sub").join("测试_.txt"));

        assert_eq!(escape_xml("A&B<C>\"'"), "A&amp;B&lt;C&gt;&quot;&apos;");
        let xml = build_toast_xml("王 <测试>", "你好 & 世界\n第二行", false);
        assert!(xml.contains("王 &lt;测试&gt;"));
        assert!(xml.contains("Notification.IM"));

        let dir = temp_dir("uniq");
        let p1 = unique_dest_path(&dir, "demo.bin");
        std::fs::write(&p1, b"1").unwrap();
        assert_eq!(unique_dest_path(&dir, "demo.bin").file_name().unwrap(), "demo (1).bin");

        let d1 = unique_dest_dir(&dir, "proj.v1");
        std::fs::create_dir(&d1).unwrap();
        assert_eq!(unique_dest_dir(&dir, "proj.v1").file_name().unwrap(), "proj.v1 (1)");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_normalize_windows_path() {
        use crate::protocol::normalize_windows_path_str;
        assert_eq!(
            normalize_windows_path_str(r"\\?\D:\QuickStart\Downloads\LanDrop\a.pdf"),
            PathBuf::from(r"D:\QuickStart\Downloads\LanDrop\a.pdf")
        );
        assert_eq!(
            normalize_windows_path_str(r"\\?\UNC\server\share\dir/file.txt"),
            PathBuf::from(r"\\server\share\dir\file.txt")
        );
        assert_eq!(
            normalize_windows_path_str(r"D:/Downloads/LanDrop/sub"),
            PathBuf::from(r"D:\Downloads\LanDrop\sub")
        );
    }

    #[test]
    fn test_nic_filtering_auto_vs_pinned() {
        use crate::network::NetInterface;
        use crate::state::PeerInfo;

        let iface_a = NetInterface {
            name: "WLAN".to_string(),
            description: String::new(),
            ip: "192.168.0.10".to_string(),
            netmask: "255.255.255.0".to_string(),
            prefix_len: 24,
            broadcast: Some("192.168.0.255".to_string()),
            is_virtual: false,
        };
        let iface_b = NetInterface {
            name: "以太网".to_string(),
            description: String::new(),
            ip: "192.168.1.20".to_string(),
            netmask: "255.255.255.0".to_string(),
            prefix_len: 24,
            broadcast: Some("192.168.1.255".to_string()),
            is_virtual: false,
        };
        let mk_peer = |id: &str, ip: &str, ips: Vec<&str>| PeerInfo {
            id: id.to_string(),
            name: id.to_string(),
            os: "Windows".to_string(),
            ip: ip.to_string(),
            ips: ips.into_iter().map(String::from).collect(),
            tcp_port: 45455,
            manual: false,
            user_manual: false,
            verified_ip: None,
            last_udp_src: None,
            last_seen: Instant::now(),
        };

        let peer_a = mk_peer("only-a", "192.168.0.55", vec!["192.168.0.55"]);
        let peer_b = mk_peer("only-b", "192.168.1.66", vec!["192.168.1.66"]);
        let peer_both = mk_peer("dual", "192.168.0.77", vec!["192.168.0.77", "192.168.1.88"]);
        let peer_local = mk_peer("local", "127.0.0.1", vec!["127.0.0.1"]);

        // Auto mode (None) keeps every peer
        assert!(AppState::filter_peer_for_nic(peer_a.clone(), None).is_some());
        assert!(AppState::filter_peer_for_nic(peer_b.clone(), None).is_some());
        assert!(AppState::filter_peer_for_nic(peer_both.clone(), None).is_some());

        // Pinned to iface_a (192.168.0.x): keeps only-a, dual (rewritten to 0.77), and local
        assert!(AppState::filter_peer_for_nic(peer_a.clone(), Some(&iface_a)).is_some());
        assert!(AppState::filter_peer_for_nic(peer_b.clone(), Some(&iface_a)).is_none());
        let dual_on_a = AppState::filter_peer_for_nic(peer_both.clone(), Some(&iface_a)).unwrap();
        assert_eq!(dual_on_a.ip, "192.168.0.77");
        assert_eq!(dual_on_a.ips, vec!["192.168.0.77"]);
        assert!(AppState::filter_peer_for_nic(peer_local.clone(), Some(&iface_a)).is_some());

        // Pinned to iface_b (192.168.1.x): keeps only-b, dual (rewritten to 1.88), and local
        assert!(AppState::filter_peer_for_nic(peer_a, Some(&iface_b)).is_none());
        assert!(AppState::filter_peer_for_nic(peer_b, Some(&iface_b)).is_some());
        let dual_on_b = AppState::filter_peer_for_nic(peer_both, Some(&iface_b)).unwrap();
        assert_eq!(dual_on_b.ip, "192.168.1.88");
        assert_eq!(dual_on_b.ips, vec!["192.168.1.88"]);
        assert!(AppState::filter_peer_for_nic(peer_local, Some(&iface_b)).is_some());
    }

    #[test]
    fn test_clipboard_image_and_inspect() {
        let item = save_pasted_image(b"\x89PNG\r\n\x1a\ntest", "image/png").unwrap();
        assert!(item.name.ends_with(".png"));
        assert_eq!(item.size, 12);
        assert!(!item.is_dir);
        let p = PathBuf::from(&item.path);
        assert!(p.exists());

        let inspected = inspect_paths(&[item.path.clone()]);
        assert_eq!(inspected.len(), 1);
        assert_eq!(inspected[0].size, 12);

        cleanup_pasted_files();
        assert!(!p.exists());
    }

    #[tokio::test]
    async fn test_discovery_rename_chat_and_bye() {
        let dir_a = temp_dir("da");
        let dir_b = temp_dir("db");
        let disc_port = 47893;
        let (a, _sink_a, cfg_a) = spawn_node("Alice-PC", dir_a.clone(), false, disc_port).await;
        let (b, sink_b, _cfg_b) = spawn_node("Bob-PC", dir_b.clone(), false, disc_port).await;

        let mut found = false;
        for _ in 0..40 {
            if a.get_peer(&b.id).is_some() && b.get_peer(&a.id).is_some() {
                found = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        assert!(found, "two local nodes should discover each other via UDP multicast");

        a.set_name("Alice-新名字").unwrap();
        let mut renamed = false;
        for _ in 0..30 {
            if b.get_peer(&a.id).map(|p| p.name).as_deref() == Some("Alice-新名字") {
                renamed = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        assert!(renamed);

        let sent = send_chat(a.clone(), b.id.clone(), "你好 Bob！".to_string()).await.unwrap();
        assert_eq!(sent.status, "sent");

        let grp = send_group_chat(a.clone(), "大家好".to_string()).await.unwrap();
        assert_eq!(grp.status, "sent");
        assert!(sink_b
            .snapshot()
            .into_iter()
            .any(|(ev, v)| ev == "chat-message" && v["text"] == "大家好" && v["is_group"] == true));

        a.stop();
        send_bye_sync(&a, &cfg_a);
        let mut gone = false;
        for _ in 0..20 {
            if b.get_peer(&a.id).is_none() {
                gone = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        assert!(gone);
        b.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }

    #[tokio::test]
    async fn test_asymmetric_tcp_reply_and_happy_eyeballs() {
        let dir_a = temp_dir("asym_a");
        let dir_b = temp_dir("asym_b");
        let (a, sink_a, _) = spawn_node("A", dir_a.clone(), false, 0).await;
        let (b, _, _) = spawn_node("B", dir_b.clone(), false, 0).await;

        a.upsert_peer(
            b.id.clone(),
            "B".to_string(),
            "Windows".to_string(),
            "192.0.2.1".to_string(),
            vec!["127.0.0.1".to_string()],
            b.tcp_port,
            true,
            true,
        );
        let start = Instant::now();
        let sent = send_chat(a.clone(), b.id.clone(), "hi".to_string()).await.unwrap();
        assert_eq!(sent.status, "sent");
        assert!(start.elapsed() < Duration::from_secs(3));
        assert_eq!(a.get_peer(&b.id).unwrap().ip, "127.0.0.1");

        // B had no entry for A and should auto-register and reply
        assert!(b.get_peer(&a.id).is_some());
        let reply = send_chat(b.clone(), a.id.clone(), "pong".to_string()).await.unwrap();
        assert_eq!(reply.status, "sent");
        assert!(sink_a
            .snapshot()
            .into_iter()
            .any(|(ev, v)| ev == "chat-message" && v["text"] == "pong"));

        a.stop();
        b.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }

    #[tokio::test]
    async fn test_file_and_folder_transfer() {
        let dir_a = temp_dir("fa");
        let dir_b = temp_dir("fb");
        let (a, sink_a, _) = spawn_node("Sender", dir_a.clone(), false, 0).await;
        let (b, sink_b, _) = spawn_node("Receiver", dir_b.clone(), false, 0).await;
        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), b.tcp_port)
            .await
            .unwrap();

        // Single 2 MiB file
        let src_file = dir_a.join("测试.bin");
        let data: Vec<u8> = (0..(2 * 1024 * 1024)).map(|i| (i * 17 + 3) as u8).collect();
        std::fs::write(&src_file, &data).unwrap();
        let mut rx_a = sink_a.subscribe();
        let mut rx_b = sink_b.subscribe();
        let init = start_send_file(a.clone(), b.id.clone(), src_file, false, None, None)
            .await
            .unwrap();
        wait_for_transfer_status(&sink_b, &mut rx_b, &init.id, "pending").await;
        b.respond_offer(&init.id, true).unwrap();
        let done_b = wait_for_transfer_status(&sink_b, &mut rx_b, &init.id, "completed").await;
        assert_eq!(std::fs::read(PathBuf::from(done_b.save_path.unwrap())).unwrap(), data);

        // Nested folder with empty subdir & Chinese filenames
        let folder = dir_a.join("项目资料.v1");
        std::fs::create_dir_all(folder.join("docs").join("空目录")).unwrap();
        std::fs::write(folder.join("readme.txt"), b"hello folder").unwrap();
        std::fs::write(folder.join("docs").join("设计.bin"), &data[..300_000]).unwrap();
        std::fs::write(folder.join("empty.txt"), b"").unwrap();

        let plan = scan_folder(folder.clone()).await.unwrap();
        assert_eq!(plan.files.len(), 3);
        assert_eq!(plan.dirs.len(), 2);

        let finit = start_send_folder_with_plan(a.clone(), b.id.clone(), plan.clone(), false, None, None)
            .await
            .unwrap();
        assert!(finit.is_dir);
        wait_for_transfer_status(&sink_b, &mut rx_b, &finit.id, "pending").await;
        b.respond_offer(&finit.id, true).unwrap();
        let fdone_b = wait_for_transfer_status(&sink_b, &mut rx_b, &finit.id, "completed").await;
        wait_for_transfer_status(&sink_a, &mut rx_a, &finit.id, "completed").await;

        let saved_dir = PathBuf::from(fdone_b.save_path.unwrap());
        assert_eq!(saved_dir.file_name().unwrap(), "项目资料.v1");
        assert!(saved_dir.join("docs").join("空目录").is_dir());
        assert_eq!(std::fs::read(saved_dir.join("readme.txt")).unwrap(), b"hello folder");
        assert_eq!(
            std::fs::read(saved_dir.join("docs").join("设计.bin")).unwrap(),
            &data[..300_000]
        );
        assert_eq!(std::fs::read(saved_dir.join("empty.txt")).unwrap(), b"");

        // Decline folder
        let finit2 = start_send_folder_with_plan(a.clone(), b.id.clone(), plan.clone(), false, None, None)
            .await
            .unwrap();
        wait_for_transfer_status(&sink_b, &mut rx_b, &finit2.id, "pending").await;
        b.respond_offer(&finit2.id, false).unwrap();
        wait_for_transfer_status(&sink_a, &mut rx_a, &finit2.id, "declined").await;

        // Auto-accept dedup folder name
        b.set_auto_accept(true);
        let finit3 = start_send_folder_with_plan(a.clone(), b.id.clone(), plan, false, None, None)
            .await
            .unwrap();
        let fdone3 = wait_for_transfer_status(&sink_b, &mut rx_b, &finit3.id, "completed").await;
        assert_eq!(
            PathBuf::from(fdone3.save_path.unwrap()).file_name().unwrap(),
            "项目资料.v1 (1)"
        );

        a.stop();
        b.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }

    #[tokio::test]
    async fn test_custom_group_sync_chat_and_leave() {
        let dir_a = temp_dir("ga");
        let dir_b = temp_dir("gb");
        let dir_c = temp_dir("gc");
        let (a, _, _) = spawn_node("A", dir_a.clone(), true, 0).await;
        let (b, sink_b, _) = spawn_node("B", dir_b.clone(), true, 0).await;
        let (c, sink_c, _) = spawn_node("C", dir_c.clone(), true, 0).await;

        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), b.tcp_port).await.unwrap();
        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), c.tcp_port).await.unwrap();

        let gid = uuid::Uuid::new_v4().to_string();
        let group = a.upsert_group(GroupInfo {
            id: gid.clone(),
            name: "研发小群".to_string(),
            members: vec![a.id.clone(), b.id.clone()],
            member_names: HashMap::new(),
            creator_id: a.id.clone(),
        });
        let synced = sync_group_to_members(a.clone(), group.clone(), Vec::new()).await;
        assert_eq!(synced, 1);
        assert_eq!(b.get_group(&gid).unwrap().name, "研发小群");
        assert!(c.get_group(&gid).is_none());

        // Send message to group (only B receives, not C)
        let res = send_custom_group_chat(a.clone(), gid.clone(), "仅限研发群".to_string())
            .await
            .unwrap();
        assert_eq!(res.status, "sent");
        assert!(sink_b.snapshot().into_iter().any(|(ev, v)| {
            ev == "chat-message" && v["group_id"] == gid && v["text"] == "仅限研发群"
        }));
        assert!(!sink_c.snapshot().into_iter().any(|(ev, v)| {
            ev == "chat-message" && v["text"] == "仅限研发群"
        }));

        // B leaves group -> A updates member list
        let removed = b.remove_group(&gid).unwrap();
        notify_group_leave(b.clone(), removed).await;
        assert_eq!(a.get_group(&gid).unwrap().members, vec![a.id.clone()]);

        a.stop();
        b.stop();
        c.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
        let _ = std::fs::remove_dir_all(&dir_c);
    }

    #[tokio::test]
    async fn test_cli_ops_send_text_files_wait_and_listen_filter() {
        let dir_a = temp_dir("cli_a");
        let dir_b = temp_dir("cli_b");
        let (a, _, _) = spawn_node("CLI-Sender", dir_a.clone(), false, 0).await;
        let (b, sink_b, _) = spawn_node("CLI-Receiver", dir_b.clone(), true, 0).await;
        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), b.tcp_port)
            .await
            .unwrap();

        // Text via shared ops helper, including response formatting used by CLI/RPC
        let evt = ops::send_text_to(a.clone(), b.id.clone(), "hello cli".to_string())
            .await
            .unwrap();
        let text_resp = ops::send_text_response(evt);
        assert_eq!(text_resp["ok"], true);
        assert!(sink_b
            .snapshot()
            .into_iter()
            .any(|(ev, v)| ev == "chat-message" && v["text"] == "hello cli" && v["outgoing"] == false));

        // File send + wait_transfers using the same subscribe-before-send pattern as CLI
        let src = dir_a.join("cli-report.txt");
        std::fs::write(&src, b"cli payload").unwrap();
        let rx = a.subscribe_events();
        let ops::SendFilesResult {
            transfers: initial,
            errors,
        } = ops::send_files_to(
            a.clone(),
            b.id.clone(),
            vec![src.to_string_lossy().to_string()],
        )
        .await
        .unwrap();
        assert!(errors.is_empty());
        assert_eq!(initial.len(), 1);
        let (final_transfers, timed_out) =
            ops::wait_transfers(rx, &initial, Duration::from_secs(10)).await;
        assert!(!timed_out);
        assert_eq!(final_transfers[0].status, "completed");
        let received = PathBuf::from(final_transfers[0].save_path.clone().unwrap());
        assert_eq!(std::fs::read(received).unwrap(), b"cli payload");

        let resp = ops::send_files_response(errors, final_transfers, timed_out, true);
        assert_eq!(resp["ok"], true);

        // listen filter: incoming chat and incoming completed transfer pass, outgoing ones do not
        let chat_payload = serde_json::json!({"outgoing": false, "text": "hi"});
        assert!(ops::listen_event_payload("chat-message", &chat_payload).is_some());
        let outgoing_transfer = serde_json::json!({"outgoing": true, "status": "completed"});
        assert!(ops::listen_event_payload("transfer-update", &outgoing_transfer).is_none());
        let incoming_done = serde_json::json!({"outgoing": false, "status": "completed"});
        assert!(ops::listen_event_payload("transfer-update", &incoming_done).is_some());
        let incoming_progress = serde_json::json!({"outgoing": false, "status": "transferring"});
        assert!(ops::listen_event_payload("transfer-update", &incoming_progress).is_none());

        a.stop();
        b.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }

    #[tokio::test]
    async fn test_batch_transfer_and_group_counts() {
        let dir_a = temp_dir("batch_a");
        let dir_b = temp_dir("batch_b");
        let dir_c = temp_dir("batch_c");
        let (a, _sink_a, _) = spawn_node("BatchA", dir_a.clone(), false, 0).await;
        let (b, sink_b, _) = spawn_node("BatchB", dir_b.clone(), false, 0).await;
        let (c, sink_c, _) = spawn_node("BatchC", dir_c.clone(), true, 0).await;

        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), b.tcp_port)
            .await
            .unwrap();
        connect_peer_manual(a.clone(), "127.0.0.1".to_string(), c.tcp_port)
            .await
            .unwrap();

        // 1) Group chat reports delivered_count and total_count
        let grp_evt = send_group_chat(a.clone(), "群发计数测试".to_string())
            .await
            .unwrap();
        assert_eq!(grp_evt.status, "sent");
        assert_eq!(grp_evt.delivered_count, Some(2));
        assert_eq!(grp_evt.total_count, Some(2));
        assert_eq!(grp_evt.offline_count, Some(0));

        let gid = uuid::Uuid::new_v4().to_string();
        let group = a.upsert_group(GroupInfo {
            id: gid.clone(),
            name: "测试群".to_string(),
            members: vec![a.id.clone(), b.id.clone(), "offline-id".to_string()],
            member_names: HashMap::new(),
            creator_id: a.id.clone(),
        });
        sync_group_to_members(a.clone(), group, Vec::new()).await;
        let cgrp_evt = send_custom_group_chat(a.clone(), gid, "自定义群计数".to_string())
            .await
            .unwrap();
        assert_eq!(cgrp_evt.delivered_count, Some(1));
        assert_eq!(cgrp_evt.total_count, Some(1));
        assert_eq!(cgrp_evt.offline_count, Some(1));

        // 2) Multi-item batch (2 files + 1 folder) to B -> accept all with respond_batch_offer
        let f1 = dir_a.join("a.txt");
        let f2 = dir_a.join("b.txt");
        let d1 = dir_a.join("folder1");
        std::fs::create_dir_all(&d1).unwrap();
        std::fs::write(&f1, b"alpha").unwrap();
        std::fs::write(&f2, b"beta").unwrap();
        std::fs::write(d1.join("inside.txt"), b"gamma").unwrap();

        let mut rx_b = sink_b.subscribe();
        let res = ops::send_files_to(
            a.clone(),
            b.id.clone(),
            vec![
                f1.to_string_lossy().to_string(),
                f2.to_string_lossy().to_string(),
                d1.to_string_lossy().to_string(),
            ],
        )
        .await
        .unwrap();
        assert!(res.errors.is_empty());
        assert_eq!(res.transfers.len(), 3);
        let batch_id = res.transfers[0].batch_id.clone().expect("batch_id must be set");
        for (i, tr) in res.transfers.iter().enumerate() {
            assert_eq!(tr.batch_id.as_deref(), Some(batch_id.as_str()));
            assert_eq!(tr.batch_index, Some(i as u32));
            assert_eq!(tr.batch_total, Some(3));
        }

        // Wait until at least one pending offer arrives on B, then accept the whole batch
        // (later arrivals must automatically follow the recorded pre-decision).
        wait_for_transfer_status(&sink_b, &mut rx_b, &res.transfers[0].id, "pending").await;
        b.respond_batch_offer(&batch_id, true);
        for tr in &res.transfers {
            let done = wait_for_transfer_status(&sink_b, &mut rx_b, &tr.id, "completed").await;
            assert_eq!(done.batch_id.as_deref(), Some(batch_id.as_str()));
            assert_eq!(done.batch_total, Some(3));
        }

        // 3) Single file sent to all online devices -> sender has local batch_id & target_count=2,
        //    receiver C does NOT receive a wire batch_id.
        let mut rx_c = sink_c.subscribe();
        let single = ops::send_files_to(
            a.clone(),
            "__all__".to_string(),
            vec![f1.to_string_lossy().to_string()],
        )
        .await
        .unwrap();
        assert_eq!(single.transfers.len(), 2);
        let local_bid = single.transfers[0]
            .batch_id
            .clone()
            .expect("group single file needs local batch_id");
        assert_eq!(single.transfers[0].target_count, Some(2));
        assert_eq!(single.transfers[0].batch_total, Some(1));
        assert_eq!(single.transfers[1].batch_id.as_deref(), Some(local_bid.as_str()));

        let c_tr = single
            .transfers
            .iter()
            .find(|t| t.peer_id == c.id)
            .unwrap();
        let c_done = wait_for_transfer_status(&sink_c, &mut rx_c, &c_tr.id, "completed").await;
        assert!(c_done.batch_id.is_none());

        a.stop();
        b.stop();
        c.stop();
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
        let _ = std::fs::remove_dir_all(&dir_c);
    }
}
