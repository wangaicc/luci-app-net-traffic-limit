# luci-app-net-traffic-limit

[English](README.md) | 中文

![version](https://img.shields.io/badge/version-1.0.2-green)
![platform](https://img.shields.io/badge/platform-OpenWrt%20%7C%20ImmortalWrt-00a3e0)
![LuCI](https://img.shields.io/badge/LuCI-JavaScript-f7a41d)
![requires](https://img.shields.io/badge/requires-nftables%20%2B%20dnsmasq--full-orange)
![license](https://img.shields.io/badge/license-MIT-blue)
![author](https://img.shields.io/badge/author-wangaicc-blue)
![stars](https://img.shields.io/github/stars/wangaicc/luci-app-net-traffic-limit?style=flat)
![downloads](https://img.shields.io/github/downloads/wangaicc/luci-app-net-traffic-limit/total)

OpenWrt / ImmortalWrt 家长管控插件。按「设备实际在用网络的流量」累计时长，达到上限后限制，限制时长到了自动恢复。纯网络侧生效，被控设备无感知。

## 功能

- 受控设备 IP 在 LuCI 界面里增删，不写死在脚本里
- 限制方式两种可选
  - **整机断网**：nftables 直接 drop 该 IP 的所有转发流量
  - **仅拦抖音视频**：dnsmasq nftset 把视频 CDN 域名解析到的 IP 塞进 nft 集合，只对该 IP 到集合的流量 reject；封面图、评论、文字正常
- 实时倒计时面板：每台设备的「已用 / 上限」和「还剩多久恢复」，每秒本地递减、每 5 秒回读校准
- 每台设备独立按钮：**断网**立即切断这一台设备，**恢复**解除手动断网并把该设备计时清零
- 工作日策略：全天放行 / 全天限制 / 不处理
- 晚间限制：可设开始与结束时刻（仅周末生效）
- 状态文件放在 `/var/run/net-traffic-limit/`（tmpfs，重启清零，不会写坏 flash）

## 计时逻辑

每分钟算一次该 IP 经出口接口的字节增量：

- 增量 ≥ 阈值（默认 512 KB/分钟）才算「在用」，累加现实秒数
- 增量低于阈值则冻结计时，不计入
- 累计达到「可用时长」（默认 90 分钟）→ 进入限制
- 限制持续「限制时长」（默认 120 分钟）后自动恢复

也就是说，后台零散的心跳、推送流量不会触发计时，只有真正在刷视频、看网页时才走表。

## 限制方式说明

### 整机断网

nft 表 `inet net_tl_active`，对受控 IP 的出入向转发做 `drop`。最彻底，但对设备是「完全没网」。

### 仅拦抖音视频

链路：插件在 `/etc/config/dhcp` 里创建一个 `config ipset` 段，OpenWrt 的 dnsmasq 启动脚本据此生成 `nftset=/域名/4#inet#net_tl_video#vset4`。dnsmasq 解析这些域名时，把应答 IP 写进 nft 集合 `inet net_tl_video vset4`（带 30 分钟 timeout 自动过期），nft 再对该源 IP 到集合的流量 `reject`。

- 需要 `dnsmasq-full`（完整版，支持 `nftset`）。用 `dnsmasq --version` 看 Compile time options 里有没有 `nftset`
- 这个版本（2.90）已实测可用：解析 `v3-web.douyinvod.com` 后，8 个 CDN 的 IP 自动进了集合
- 域名列表改动后，脚本会自动重建该段并 reload dnsmasq
- 域名默认：`douyinvod.com`、`idouyinvod.com`、`ixigua.com`、`ixiguavideo.com`，界面可增删
- 局限：App 若走 IP 直连或 DoH 会绕过；已缓存到本地的视频拦不住；只处理 IPv4，若局域网跑通 IPv6，建议在 LAN 上关掉 RA 以保证拦截有效

## 安装

```sh
opkg install luci-app-net-traffic-limit_1.0.2-1_all.ipk
```

装完在 **服务 → 网络时间管控**，配置存于 `/etc/config/net-traffic-limit`。postinst 会自动 `enable` 并启动服务、reload rpcd，不用重启路由器。

> ImmortalWrt 24.10 / opkg 2024 版的 ipk 是 **tar.gz 外壳**（内含 `debian-binary`、`data.tar.gz`、`control.tar.gz`），不再是 ar 归档。用旧格式的 ar 包会报 `Malformed package file`。改代码后用 `python3 build-ipk.py` 重新打包。

手工安装（没有 opkg 时）：

```sh
tar -xzf luci-app-net-traffic-limit.tar.gz -C /
chmod 755 /usr/sbin/net-traffic-limit /etc/init.d/net-traffic-limit
/etc/init.d/net-traffic-limit enable
/etc/init.d/net-traffic-limit restart
/etc/init.d/rpcd reload
```

## 配置示例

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

改完执行 `/etc/init.d/net-traffic-limit restart`。

## 命令行

```sh
/usr/sbin/net-traffic-limit run            # 跑一轮，适合放 cron
/usr/sbin/net-traffic-limit daemon         # 常驻循环，由 procd 托管
/usr/sbin/net-traffic-limit status         # 机器可读状态
/usr/sbin/net-traffic-limit stop           # 清表并停止
/usr/sbin/net-traffic-limit force-block IP # 单台设备立即断网
/usr/sbin/net-traffic-limit reset IP       # 解除手动断网并清零该设备计时
```

不带 IP 参数时，`force-block` 和 `reset` 对全部受控设备生效。

## 卸载

```sh
opkg remove luci-app-net-traffic-limit
```

卸载前先在界面里把「启用管控」关掉并保存，脚本会把 nft 表、dnsmasq 的 `config ipset` 段一并清掉。之后如需彻底清理，再删 `/etc/config/net-traffic-limit`。

## 许可证

以 [MIT 许可证](LICENSE) 完全开源，可自由使用、修改、分发和商业使用，包括闭源项目。唯一要求是署名：保留版权声明与许可证文本，在转载、引用、二次开发或再发布时注明原作者与本仓库链接。

原作者：[@wangaicc](https://github.com/wangaicc) · 仓库：[wangaicc/luci-app-net-traffic-limit](https://github.com/wangaicc/luci-app-net-traffic-limit)