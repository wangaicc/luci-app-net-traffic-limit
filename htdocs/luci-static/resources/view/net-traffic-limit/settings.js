'use strict';
'require view';
'require form';
'require fs';
'require poll';
'require ui';

var STATUS_BODY = null;
var STATUS_META = null;
var HOSTS = [];
var CFG = { enabled: 0, mode: 'full', onSec: 5400, offSec: 7200, wan: '', threshold: 512 };
var TIMER = null;

function pad(n) {
	return (n < 10 ? '0' : '') + n;
}

function fmt(sec) {
	sec = Math.max(0, Math.floor(sec));
	var h = Math.floor(sec / 3600),
	    m = Math.floor((sec % 3600) / 60),
	    s = sec % 60;

	return h > 0 ? (h + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
}

function badge(text, color) {
	return E('span', {
		'style': 'display:inline-block;padding:2px 10px;border-radius:11px;' +
			'background:%s;color:#fff;font-size:12px;line-height:18px'.format(color)
	}, text);
}

function parseStatus(text) {
	var lines = (text || '').split(/\n/);
	var now = 0;
	var hosts = [];

	lines.forEach(function(line) {
		var kv = line.split('=');

		if (kv.length === 2) {
			switch (kv[0]) {
			case 'enabled':    CFG.enabled = kv[1]; break;
			case 'mode':       CFG.mode = kv[1]; break;
			case 'wan':        CFG.wan = kv[1]; break;
			case 'threshold_kb': CFG.threshold = parseInt(kv[1]) || 0; break;
			case 'on_seconds': CFG.onSec = parseInt(kv[1]) || 5400; break;
			case 'off_seconds': CFG.offSec = parseInt(kv[1]) || 7200; break;
			case 'night_end':  CFG.nightEnd = kv[1]; break;
			case 'now':        now = parseInt(kv[1]) || 0; break;
			}
		}

		var p = line.split('|');

		if (p.length === 6 && p[0] === 'host') {
			hosts.push({
				ip: p[1],
				state: p[2],
				activeSec: parseInt(p[3]) || 0,
				blockStart: parseInt(p[4]) || 0,
				forced: p[5] === '1',
				blockRemain: 0
			});
		}
	});

	hosts.forEach(function(h) {
		if (h.state === 'block' && h.blockStart > 0)
			h.blockRemain = Math.max(0, CFG.offSec - (now - h.blockStart));
	});

	HOSTS = hosts;
}

function stateCell(h) {
	if (!CFG.enabled || CFG.enabled === '0')
		return badge(_('已停用'), '#999');

	if (h.forced && h.state === 'block')
		return CFG.mode === 'video' ? badge(_('手动拦截视频'), '#c0392b') : badge(_('手动断网'), '#c0392b');

	switch (h.state) {
	case 'block':
		return CFG.mode === 'video' ? badge(_('视频拦截'), '#e67e22') : badge(_('断网中'), '#d9534f');
	case 'allow':
		return badge(_('可上网'), '#2e9d4a');
	case 'skip':
		return badge(_('不处理'), '#999');
	default:
		return badge(_('待生效'), '#999');
	}
}

function countdownCell(h) {
	if (!CFG.enabled || CFG.enabled === '0')
		return E('td', { 'class': 'td', 'style': 'color:#999' }, '-');

	if (h.forced)
		return E('td', { 'class': 'td', 'style': 'color:#c0392b' }, _('手动生效中'));

	if (h.state === 'block')
		return E('td', {
			'class': 'td',
			'style': 'font-weight:600;font-variant-numeric:tabular-nums;color:#d9534f',
			'data-kind': 'block',
			'data-ip': h.ip
		}, fmt(h.blockRemain) + '  ' + _('后恢复'));

	if (h.state === 'allow')
		return E('td', {
			'class': 'td',
			'style': 'font-variant-numeric:tabular-nums'
		}, _('剩余') + ' ' + fmt(CFG.onSec - h.activeSec));

	return E('td', { 'class': 'td', 'style': 'color:#999' }, '-');
}

function actionCell(h) {
	return E('td', { 'class': 'td', 'style': 'white-space:nowrap;text-align:center' }, [
		E('button', {
			'class': 'btn cbi-button cbi-button-negative',
			'style': 'padding:1px 10px;font-size:12px;line-height:18px;margin-right:6px',
			'click': function(ev) {
				ev.preventDefault();
				return doAction('force-block', h.ip, _('已断网：') + h.ip);
			}
		}, _('断网')),
		E('button', {
			'class': 'btn cbi-button cbi-button-positive',
			'style': 'padding:1px 10px;font-size:12px;line-height:18px',
			'click': function(ev) {
				ev.preventDefault();
				return doAction('reset', h.ip, _('已恢复并清零：') + h.ip);
			}
		}, _('恢复'))
	]);
}

function renderStatus() {
	if (!STATUS_BODY)
		return;

	var rows = [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('设备')),
			E('th', { 'class': 'th' }, _('状态')),
			E('th', { 'class': 'th' }, _('已用 / 上限')),
			E('th', { 'class': 'th' }, _('倒计时')),
			E('th', { 'class': 'th', 'style': 'width:150px' }, _('操作'))
		])
	];

	HOSTS.forEach(function(h) {
		rows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td' }, [ E('strong', {}, h.ip) ]),
			E('td', { 'class': 'td' }, stateCell(h)),
			E('td', { 'class': 'td', 'style': 'font-variant-numeric:tabular-nums' },
				fmt(h.activeSec) + ' / ' + fmt(CFG.onSec)),
			countdownCell(h),
			actionCell(h)
		]));
	});

	if (!HOSTS.length)
		rows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td', 'colspan': 5, 'style': 'color:#999;text-align:center' },
				_('尚未添加受控设备'))
		]));

	while (STATUS_BODY.firstChild)
		STATUS_BODY.removeChild(STATUS_BODY.firstChild);

	STATUS_BODY.appendChild(E('table', { 'class': 'table' }, rows));

	if (STATUS_META) {
		var items = [
			_('限制方式') + ': ' + (CFG.mode === 'video' ? _('仅拦抖音视频') : _('整机断网')),
			_('出口接口') + ': ' + (CFG.wan || '-'),
			_('活跃阈值') + ': ' + CFG.threshold + ' KB/min'
		];

		STATUS_META.textContent = items.join('    |    ');
	}
}

function tick() {
	if (!STATUS_BODY || !document.body.contains(STATUS_BODY)) {
		if (TIMER) { clearInterval(TIMER); TIMER = null; }
		return;
	}

	var changed = false;

	HOSTS.forEach(function(h) {
		if (h.state === 'block' && h.blockRemain > 0) {
			h.blockRemain--;
			changed = true;
		}
	});

	if (changed) {
		var cells = STATUS_BODY.querySelectorAll('td[data-kind=block]');

		for (var i = 0; i < cells.length; i++) {
			var ip = cells[i].getAttribute('data-ip');

			for (var j = 0; j < HOSTS.length; j++) {
				if (HOSTS[j].ip === ip) {
					cells[i].textContent = fmt(HOSTS[j].blockRemain) + '  ' + _('后恢复');
					break;
				}
			}
		}
	}
}

function refresh() {
	return fs.exec('/usr/sbin/net-traffic-limit', [ 'status' ]).then(function(res) {
		parseStatus(res.stdout || '');
		renderStatus();
	}).catch(function() {});
}

function doAction(action, arg, okText) {
	var argv = [ action ];

	if (arg)
		argv.push(arg);

	return fs.exec('/usr/sbin/net-traffic-limit', argv).then(function(res) {
		if (res.code !== 0)
			ui.addNotification(null, E('p', {}, _('操作失败：') + (res.stderr || res.code)), 'error');
		else
			ui.addNotification(null, E('p', {}, okText), 'info');

		return refresh();
	}).catch(function(e) {
		ui.addNotification(null, E('p', {}, _('操作失败：') + e), 'error');
	});
}

return view.extend({
	load: function() {
		return fs.exec('/usr/sbin/net-traffic-limit', [ 'status' ]).then(function(res) {
			return res.stdout || '';
		}).catch(function() { return ''; });
	},

	render: function(initial) {
		var m, s, o;

		parseStatus(initial);

		STATUS_BODY = E('div', {});
		STATUS_META = E('div', { 'class': 'cbi-section-descr', 'style': 'font-size:12px;color:#666;margin-top:6px' }, '');

		var panel = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('运行状态')),
			STATUS_BODY,
			STATUS_META
		]);

		m = new form.Map('net-traffic-limit', _('网络时间管控'),
			_('按星期与流量阈值控制指定设备的联网时长。封网时可选整机断网，或只拦抖音视频（图片、文字正常）。'));

		s = m.section(form.NamedSection, 'global', 'global', _('全局设置'));
		s.anonymous = true;

		o = s.option(form.Flag, 'enabled', _('启用管控'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'mode', _('限制方式'));
		o.value('full', _('整机断网'));
		o.value('video', _('仅拦抖音视频（可看图片）'));
		o.default = 'full';
		o.description = _('“仅拦抖音视频”需要路由器已安装 dnsmasq-full，否则会退化为无效。');

		o = s.option(form.ListValue, 'weekday_mode', _('工作日策略'),
			_('周一到周五的处理方式，周末始终按流量规则执行'));
		o.value('allow', _('全天放行'));
		o.value('block', _('全天限制'));
		o.value('off', _('不处理'));
		o.default = 'allow';

		o = s.option(form.Value, 'threshold_kb', _('活跃流量阈值 (KB/分钟)'),
			_('该设备每分钟外网流量达到此值才算“在用”，才累计时长'));
		o.datatype = 'uinteger';
		o.default = '512';
		o.placeholder = '512';

		o = s.option(form.Value, 'on_minutes', _('累计可用时长 (分钟)'),
			_('累计“在用”达到该时长后进入限制'));
		o.datatype = 'uinteger';
		o.default = '90';

		o = s.option(form.Value, 'off_minutes', _('限制持续时长 (分钟)'),
			_('限制持续该时长后自动恢复'));
		o.datatype = 'uinteger';
		o.default = '120';

		o = s.option(form.Value, 'night_start', _('晚间限制开始'),
			_('格式 HH:MM，仅周末生效，留空关闭'));
		o.placeholder = '21:00';
		o.rmempty = true;

		o = s.option(form.Value, 'night_end', _('晚间限制结束'));
		o.placeholder = '08:00';
		o.rmempty = true;

		o = s.option(form.Value, 'wan_if', _('出口接口'),
			_('留空自动探测默认路由出口，旁路由通常是 br-lan'));
		o.placeholder = _('自动');
		o.rmempty = true;

		o = s.option(form.DynamicList, 'video_domain', _('抖音视频域名'),
			_('仅“仅拦抖音视频”模式生效，匹配该域名及其子域名'));
		o.datatype = 'hostname';
		o.placeholder = 'douyinvod.com';
		o.rmempty = true;

		s = m.section(form.GridSection, 'host', _('受控设备'),
			_('列表内设备受上述规则约束，其他设备不受影响'));
		s.anonymous = true;
		s.addremove = true;
		s.sortable = true;

		o = s.option(form.Value, 'ip', _('IP 地址'));
		o.datatype = 'ip4addr';
		o.rmempty = false;

		o = s.option(form.Flag, 'enabled', _('启用'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Value, 'comment', _('备注'));
		o.rmempty = true;

		return m.render().then(function(node) {
			renderStatus();

			poll.add(refresh, 5);

			if (TIMER)
				clearInterval(TIMER);

			TIMER = setInterval(tick, 1000);

			return E('div', {}, [ panel, node ]);
		});
	}
});