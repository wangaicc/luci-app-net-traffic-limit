# luci-app-net-traffic-limit

English | [中文](README.zh-CN.md)

![version](https://img.shields.io/badge/version-1.0.2-green)
![platform](https://img.shields.io/badge/platform-OpenWrt%20%7C%20ImmortalWrt-00a3e0)
![LuCI](https://img.shields.io/badge/LuCI-JavaScript-f7a41d)
![requires](https://img.shields.io/badge/requires-nftables%20%2B%20dnsmasq--full-orange)
![license](https://img.shields.io/badge/license-MIT-blue)
![author](https://img.shields.io/badge/author-wangaicc-blue)
![stars](https://img.shields.io/github/stars/wangaicc/luci-app-net-traffic-limit?style=flat)
![downloads](https://img.shields.io/github/downloads/wangaicc/luci-app-net-traffic-limit/total)

A parental-control plugin for OpenWrt / ImmortalWrt. It accumulates screen-time-like usage from the traffic a device actually uses, applies a restriction when the limit is reached, and lifts the restriction automatically once its duration has passed. Everything happens on the network side, so the controlled device neither sees it nor can switch it off locally.

## Features

- Controlled device IPs are added and removed in the LuCI UI, not hard-coded in the script
- Two restriction modes
  - **Full block**: nftables drops every forwarded packet to and from that IP
  - **Douyin video only**: dnsmasq nftset collects the IPs behind the video CDN domains into an nft set, and only traffic from that IP to the set is rejected; thumbnails, comments and text still load
- Live countdown panel: used time vs. limit and time left before the restriction lifts for each device, ticked locally every second and re-synced from the router every 5 seconds
- Per-device manual buttons: **Block** cuts that one device off immediately, **Restore** removes the manual block and resets its timer
- Weekday policy: always allow / always restrict / ignore
- Night window: configurable start and end time, applied on weekends only
- State files live in `/var/run/net-traffic-limit/` (tmpfs), so nothing is written to flash and everything resets on reboot

## How timing works

Every minute the script measures how many bytes the IP sent through the WAN interface since the previous check:

- If the delta is at or above the threshold (512 KB/min by default), the device counts as active and real seconds are added
- If the delta is below the threshold, the timer freezes and nothing is counted
- Reaching the allowance (90 minutes by default) applies the restriction
- The restriction lifts automatically after its duration (120 minutes by default)

The practical effect is that background heartbeats and push notifications never start the clock; only actual browsing and video watching do.

## Restriction modes

### Full block

The nft table `inet net_tl_active` drops forwarded traffic to and from the controlled IP. This is the most thorough option, and it means the device has no network at all.

### Douyin video only

How it works: the plugin creates a `config ipset` section in `/etc/config/dhcp`, and the OpenWrt dnsmasq init script turns it into `nftset=/domain/4#inet#net_tl_video#vset4`. When dnsmasq resolves those domains, the answer IPs are written into the nft set `inet net_tl_video vset4` with a 30-minute timeout, and nft rejects traffic from the controlled IP to that set.

- Requires `dnsmasq-full` (the full build with `nftset` support). Check `dnsmasq --version` for `nftset` in the compile-time options
- Verified on this setup (dnsmasq 2.90): resolving `v3-web.douyinvod.com` put 8 CDN IPs into the set
- Editing the domain list causes the section to be rebuilt and dnsmasq reloaded automatically
- Default domains: `douyinvod.com`, `idouyinvod.com`, `ixigua.com`, `ixiguavideo.com`, all editable in the UI
- Limitations: apps that connect by raw IP or use DoH bypass it; already-cached videos are not blocked; IPv4 only, so if IPv6 is routed on the LAN, disable RA there to keep the filter effective

## Install

```sh
opkg install luci-app-net-traffic-limit_1.0.2-1_all.ipk
```

After installation the page is at **Services → Network Time Control**, with its config in `/etc/config/net-traffic-limit`. The postinst script enables and starts the service and reloads rpcd, so no reboot is needed.

> On ImmortalWrt 24.10 with the 2024 opkg, an ipk is a **tar.gz wrapper** (containing `debian-binary`, `data.tar.gz` and `control.tar.gz`), no longer an ar archive. An old-style ar package fails with `Malformed package file`. Rebuild with `python3 build-ipk.py` after changing the code.

Manual install without opkg:

```sh
tar -xzf luci-app-net-traffic-limit.tar.gz -C /
chmod 755 /usr/sbin/net-traffic-limit /etc/init.d/net-traffic-limit
/etc/init.d/net-traffic-limit enable
/etc/init.d/net-traffic-limit restart
/etc/init.d/rpcd reload
```

## Configuration example

```
config global 'global'
	option enabled '1'
	option mode 'video'
	option weekday_mode 'allow'
	option threshold_kb '512'
	option on_minutes '90'
	option off_minutes '120'
	option night_start '21:00'
	option night_end '08:00'
	list video_domain 'douyinvod.com'

config host 'host1'
	option ip '192.168.8.34'
	option enabled '1'
```

Apply changes with `/etc/init.d/net-traffic-limit restart`.

## Command line

```sh
/usr/sbin/net-traffic-limit run            # one pass, suitable for cron
/usr/sbin/net-traffic-limit daemon         # resident loop, supervised by procd
/usr/sbin/net-traffic-limit status         # machine-readable state
/usr/sbin/net-traffic-limit stop           # flush tables and stop
/usr/sbin/net-traffic-limit force-block IP # block one device immediately
/usr/sbin/net-traffic-limit reset IP       # lift the manual block and reset that device's timer
```

`force-block` and `reset` without an IP argument apply to every controlled device.

## Uninstall

```sh
opkg remove luci-app-net-traffic-limit
```

Before removing, turn off "Enable control" in the UI and save, which makes the script clean up its nft tables and the dnsmasq `config ipset` section. Delete `/etc/config/net-traffic-limit` afterwards for a full cleanup.

## License

Released under the [MIT License](LICENSE). You may use, modify, redistribute and sell it freely, including in closed-source projects. The one requirement is attribution: keep the copyright notice and the license text, and credit the original author and this repository wherever the work is cited, forked or republished.

Original author: [@wangaicc](https://github.com/wangaicc) · Repository: [wangaicc/luci-app-net-traffic-limit](https://github.com/wangaicc/luci-app-net-traffic-limit)